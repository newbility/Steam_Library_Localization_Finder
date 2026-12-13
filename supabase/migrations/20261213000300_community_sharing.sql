-- Explicit consent and optimistic concurrency; no private notes, Steam IDs or library data.
begin;
alter table public.slf_profiles
 add column sharing_revision bigint not null default 0 check(sharing_revision>=0),
 add column sharing_mode text not null default 'off' check(sharing_mode in ('off','manual','auto')),
 add column auto_statuses text[] not null default array['translating','testing','completed','published']::text[],
 add column identity_mode text not null default 'anonymous' check(identity_mode in ('anonymous','nickname','github')),
 add column nickname text check(char_length(nickname)<=60);
alter table public.slf_community_projects
 add column share_choice text not null default 'inherit' check(share_choice in ('inherit','share','never'));
-- Existing V1.0.9 has no public writes. Keep old rows private until explicit consent.
update public.slf_community_projects set visibility=false,public_name=null,release_url=null;
update public.slf_profiles set sharing_enabled=false,sharing_mode='off';

create function slf_internal.sharing_uid()
returns uuid language plpgsql stable security invoker set search_path='' as $$
declare u uuid := auth.uid();
begin
 if u is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'false'
 or not exists(select 1 from auth.identities i where i.user_id=u and i.provider='github') then
   raise exception 'GitHub authentication required' using errcode='42501';
 end if;
 return u;
end;
$$;
revoke all on function slf_internal.sharing_uid() from public,anon,authenticated;

create function slf_internal.sharing_snapshot(u uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('revision',coalesce(p.sharing_revision,0),'mode',coalesce(p.sharing_mode,'off'),
 'statuses',coalesce(p.auto_statuses,array['translating','testing','completed','published']::text[]),
 'identity',coalesce(p.identity_mode,'anonymous'),'nickname',coalesce(p.nickname,''),
 'projects',coalesce((select jsonb_agg(jsonb_build_object('appid',q.appid,'language',q.language,
 'status',q.status,'choice',q.share_choice,'visible',q.visibility,'release_url',q.release_url)
 order by q.appid,q.language) from public.slf_community_projects q where q.owner_id=u),'[]'::jsonb))
 from (select u as id) x left join public.slf_profiles p on p.user_id=x.id;
$$;
revoke all on function slf_internal.sharing_snapshot(uuid) from public,anon,authenticated;

create function public.slf_sharing_state()
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid := slf_internal.sharing_uid();
begin
 perform slf_internal.consume_quota('sharing-read:'||u::text,30);
 perform slf_internal.consume_quota('sharing-read:global',600);
 return slf_internal.sharing_snapshot(u);
end;
$$;
revoke all on function public.slf_sharing_state() from public,anon,authenticated;
grant execute on function public.slf_sharing_state() to authenticated;

-- All mutations are atomic. Revision is a compare-and-swap token, not a client timestamp.
-- p_settings=null preserves existing settings. Entries contain only explicitly shared
-- or revoked AppIDs, never a full library or private notes. No direct table writes.
create function public.slf_sharing_apply(p_revision bigint,p_settings jsonb default null,p_entries jsonb default '[]'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid := slf_internal.sharing_uid();
 p public.slf_profiles%rowtype; e jsonb; a bigint; lang text; st text; ch text; link text;
 m text; ident text; nick text; statuses text[]; display_name text; visible boolean; n bigint;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 perform slf_internal.consume_quota('sharing-write:'||u::text,20);
 perform slf_internal.consume_quota('sharing-write:global',300);
 if p_revision is null or p_revision<0 or p_entries is null or jsonb_typeof(p_entries)<>'array'
 or jsonb_array_length(p_entries)>200 or octet_length(p_entries::text)>160000 then
   raise sqlstate 'PT400' using message='Invalid sharing request';
 end if;
 insert into public.slf_profiles(user_id) values(u) on conflict do nothing;
 select * into p from public.slf_profiles where user_id=u for update;
 if p.sharing_revision<>p_revision then raise sqlstate 'PT409' using message='Sharing revision changed; review again'; end if;
 m:=p.sharing_mode; ident:=p.identity_mode; nick:=p.nickname; statuses:=p.auto_statuses;
 if p_settings is not null then
   if jsonb_typeof(p_settings)<>'object' or (p_settings-'mode'-'statuses'-'identity'-'nickname')<>'{}'::jsonb
      or jsonb_typeof(p_settings->'statuses') is distinct from 'array' then raise sqlstate 'PT400' using message='Invalid sharing settings'; end if;
   m:=p_settings->>'mode'; ident:=p_settings->>'identity'; nick:=nullif(btrim(p_settings->>'nickname'),'');
   select coalesce(array_agg(distinct x),'{}'::text[]) into statuses from jsonb_array_elements_text(p_settings->'statuses') x;
   if m is null or m not in ('off','manual','auto') or ident is null or ident not in ('anonymous','nickname','github')
    or not statuses <@ array['planned','translating','testing','completed','published']::text[]
    or (ident='nickname' and (nick is null or char_length(nick)>60 or nick ~ '[[:cntrl:]<>]'))
    or (m='auto' and cardinality(statuses)=0) then raise sqlstate 'PT400' using message='Invalid sharing settings'; end if;
   if ident<>'nickname' then nick:=null; end if;
 end if;
 if ident='github' then
   select coalesce(i.identity_data->>'user_name',i.identity_data->>'preferred_username') into display_name
   from auth.identities i where i.user_id=u and i.provider='github' limit 1;
   if display_name is null or display_name !~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}$' then
     raise sqlstate 'PT400' using message='GitHub public username unavailable';
   end if;
 elsif ident='nickname' then display_name:=nick; else display_name:=null; end if;
 update public.slf_profiles set sharing_mode=m,sharing_enabled=(m<>'off'),identity_mode=ident,
 nickname=nick,auto_statuses=statuses,consent_version=1,sharing_revision=p_revision+1 where user_id=u;
 -- Settings changes can revoke but never implicitly make a hidden row visible.
 update public.slf_community_projects q set
   visibility=false,public_name=null,release_url=null,updated_at=now()
 where q.owner_id=u and q.visibility and (m='off' or q.share_choice='never'
   or (q.share_choice='inherit' and (m<>'auto' or not(q.status=any(statuses)))));
 update public.slf_community_projects q set public_name=display_name,updated_at=now()
 where q.owner_id=u and q.visibility and q.public_name is distinct from display_name;
 for e in select value from jsonb_array_elements(p_entries) loop
   if jsonb_typeof(e)<>'object' or (e-'appid'-'language'-'status'-'choice'-'release_url')<>'{}'::jsonb
      or coalesce(e->>'appid','') !~ '^[1-9][0-9]{0,9}$' then raise sqlstate 'PT400' using message='Invalid project entry'; end if;
   a:=(e->>'appid')::bigint;lang:=e->>'language';st:=e->>'status';ch:=e->>'choice';link:=nullif(e->>'release_url','');
   if a>4294967295 or lang is null or lang not in ('zh-CN','zh-TW') or ch is null or ch not in ('inherit','share','never')
      or (st is not null and st not in ('planned','translating','testing','completed','published'))
      or (link is not null and (char_length(link)>500 or link !~ '^https://[A-Za-z0-9.-]+(:443)?([/?#][^[:space:]<>]*)?$' or link ~ '[[:cntrl:]]'))
      then raise sqlstate 'PT400' using message='Invalid project fields'; end if;
   visible:=m<>'off' and st is not null and (ch='share' or (ch='inherit' and m='auto' and st=any(statuses)));
   if not visible then link:=null; end if;
   -- A never choice is a server-side tombstone. Keep no withdrawn name/link.
   insert into public.slf_community_projects(owner_id,appid,language,status,share_choice,visibility,consent_version,public_name,release_url,updated_at,confirmed_at)
   values(u,a,lang,coalesce(st,'planned'),ch,visible,1,case when visible then display_name else null end,link,now(),now())
   on conflict(owner_id,appid,language) do update set
     status=excluded.status,share_choice=excluded.share_choice,visibility=excluded.visibility,
     consent_version=1,public_name=excluded.public_name,release_url=excluded.release_url,updated_at=now(),confirmed_at=now();
 end loop;
 -- Temporary technical bound for response size, not an active-project policy.
 select count(*) into n from public.slf_community_projects where owner_id=u;
 if n>1000 then raise sqlstate 'PT400' using message='Sharing record capacity reached'; end if;
 return slf_internal.sharing_snapshot(u);
end;
$$;
revoke all on function public.slf_sharing_apply(bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.slf_sharing_apply(bigint,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
