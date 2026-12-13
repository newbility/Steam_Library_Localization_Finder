-- Explicit opt-in link defaults; preserve existing individual decisions.
begin;
alter table public.slf_profiles add column link_policy text not null default 'none' check(link_policy in ('none','own','manual'));
alter table public.slf_community_projects add column link_choice text not null default 'inherit' check(link_choice in ('inherit','none','custom'));
update public.slf_community_projects set link_choice=case when release_url is null then 'none' else 'custom' end;
create or replace function slf_internal.sharing_snapshot(u uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('revision',coalesce(p.sharing_revision,0),'mode',coalesce(p.sharing_mode,'off'),
 'statuses',coalesce(p.auto_statuses,array['translating','testing','completed','published']::text[]),
 'link_policy',coalesce(p.link_policy,'none'),'identity',coalesce(p.identity_mode,'anonymous'),'nickname',coalesce(p.nickname,''),
 'projects',coalesce((select jsonb_agg(jsonb_build_object('appid',q.appid,'language',q.language,
 'status',q.status,'choice',q.share_choice,'visible',q.visibility,'release_url',q.release_url,'link_choice',q.link_choice,'public_name',q.public_name)
 order by q.appid,q.language) from public.slf_community_projects q where q.owner_id=u),'[]'::jsonb))
 from (select u as id) x left join public.slf_profiles p on p.user_id=x.id;
$$;
revoke all on function slf_internal.sharing_snapshot(uuid) from public,anon,authenticated;


create or replace function public.slf_sharing_apply(p_revision bigint,p_settings jsonb default null,p_entries jsonb default '[]'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid := slf_internal.sharing_uid();
 p public.slf_profiles%rowtype; e jsonb; a bigint; lang text; st text; ch text; link text;
 m text; ident text; nick text; statuses text[]; display_name text; visible boolean; n bigint; lp text; lc text;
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
 m:=p.sharing_mode; ident:=p.identity_mode; nick:=p.nickname; statuses:=p.auto_statuses;lp:=p.link_policy;
 if p_settings is not null then
   if jsonb_typeof(p_settings)<>'object' or (p_settings-'mode'-'statuses'-'identity'-'nickname'-'link_policy')<>'{}'::jsonb
      or jsonb_typeof(p_settings->'statuses') is distinct from 'array' then raise sqlstate 'PT400' using message='Invalid sharing settings'; end if;
   lp:=coalesce(p_settings->>'link_policy',lp);if lp not in ('none','own','manual') then raise sqlstate 'PT400' using message='Invalid link policy'; end if;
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
 nickname=nick,auto_statuses=statuses,link_policy=lp,consent_version=1,sharing_revision=p_revision+1 where user_id=u;
 -- Settings changes can revoke but never implicitly make a hidden row visible.
 update public.slf_community_projects q set
   visibility=false,public_name=null,release_url=null,updated_at=now()
 where q.owner_id=u and q.visibility and (m='off' or q.share_choice='never'
   or (q.share_choice='inherit' and (m<>'auto' or not(q.status=any(statuses)))));
 update public.slf_community_projects q set public_name=display_name,updated_at=now()
 where q.owner_id=u and q.visibility and q.public_name is distinct from display_name;
 if lp<>'own' then update public.slf_community_projects set release_url=null where owner_id=u and link_choice='inherit' and release_url is not null; end if;
 for e in select value from jsonb_array_elements(p_entries) loop
   if jsonb_typeof(e)<>'object' or (e-'appid'-'language'-'status'-'choice'-'release_url'-'link_choice')<>'{}'::jsonb
      or coalesce(e->>'appid','') !~ '^[1-9][0-9]{0,9}$' then raise sqlstate 'PT400' using message='Invalid project entry'; end if;
   a:=(e->>'appid')::bigint;lang:=e->>'language';st:=e->>'status';ch:=e->>'choice';link:=nullif(e->>'release_url','');lc:=coalesce(e->>'link_choice',case when link is null then 'none' else 'custom' end);if lc not in ('inherit','none','custom') then raise sqlstate 'PT400' using message='Invalid link choice'; end if;if lc='none' or (lc='inherit' and lp<>'own') then link:=null;end if;
   if a>4294967295 or lang is null or lang not in ('zh-CN','zh-TW') or ch is null or ch not in ('inherit','share','never')
      or (st is not null and st not in ('planned','translating','testing','completed','published'))
      or (link is not null and (char_length(link)>500 or link !~ '^https://[A-Za-z0-9.-]+(:443)?([/?#][^[:space:]<>]*)?$' or link ~ '[[:cntrl:]]'))
      then raise sqlstate 'PT400' using message='Invalid project fields'; end if;
   visible:=m<>'off' and st is not null and (ch='share' or (ch='inherit' and m='auto' and st=any(statuses)));
   if not visible then link:=null; end if; if ch='never' then lc:='none'; end if;
   -- A never choice is a server-side tombstone. Keep no withdrawn name/link.
   insert into public.slf_community_projects(owner_id,appid,language,status,share_choice,visibility,consent_version,public_name,release_url,updated_at,confirmed_at,link_choice)
   values(u,a,lang,coalesce(st,'planned'),ch,visible,1,case when visible then display_name else null end,link,now(),now(),lc)
   on conflict(owner_id,appid,language) do update set
     status=excluded.status,share_choice=excluded.share_choice,visibility=excluded.visibility,link_choice=excluded.link_choice,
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

create or replace function public.slf_sharing_auto(p_revision bigint,p_entries jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid(); p public.slf_profiles%rowtype; q public.slf_community_projects%rowtype;
 e jsonb; a bigint; l text; st text; ch text; entries jsonb:='[]'::jsonb; old_link text; lc text;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if p_entries is null or jsonb_typeof(p_entries)<>'array' or jsonb_array_length(p_entries)>200
 or octet_length(p_entries::text)>60000 then raise sqlstate 'PT400' using message='Invalid automatic update'; end if;
 select * into p from public.slf_profiles where user_id=u for update;
 if not found or p_revision is null or p.sharing_revision<>p_revision then
   raise sqlstate 'PT409' using message='Sharing revision changed; review again';
 end if;
 if p.sharing_mode='off' then raise sqlstate 'PT409' using message='Sharing disabled'; end if;
 for e in select value from jsonb_array_elements(p_entries) loop
   if jsonb_typeof(e)<>'object' or (e-'appid'-'language'-'status'-'own_link')<>'{}'::jsonb
     or coalesce(e->>'appid','') !~ '^[1-9][0-9]{0,9}$' then raise sqlstate 'PT400' using message='Invalid automatic entry'; end if;
   a:=(e->>'appid')::bigint;l:=e->>'language';st:=e->>'status';
   if a>4294967295 or l is null or l not in ('zh-CN','zh-TW') or (st is not null and st not in ('planned','translating','testing','completed','published')) then
     raise sqlstate 'PT400' using message='Invalid automatic entry'; end if;
   select * into q from public.slf_community_projects where owner_id=u and appid=a and language=l;
   ch:=coalesce(q.share_choice,'inherit');old_link:=null;
   if ch='never' then continue; end if;
   if ch='share' and not coalesce(q.visibility,false) then continue; end if;
   if ch='inherit' and (p.sharing_mode<>'auto' or st is null or not(st=any(p.auto_statuses))) and not coalesce(q.visibility,false) then continue; end if;
   lc:=coalesce(q.link_choice,'inherit');
   if e ? 'own_link' then
     if p.link_policy<>'own' or lc<>'inherit' then raise sqlstate 'PT400' using message='Automatic link not authorized'; end if;
     old_link:=nullif(e->>'own_link','');
   elsif coalesce(q.visibility,false) then old_link:=q.release_url; end if;
   if lc='none' or (lc='inherit' and p.link_policy<>'own') then old_link:=null;end if;
   entries:=entries||jsonb_build_array(jsonb_build_object('appid',a,'language',l,'status',st,'choice',ch,'release_url',old_link,'link_choice',lc));
 end loop;
 if jsonb_array_length(entries)=0 then
   perform slf_internal.consume_quota('sharing-write:'||u::text,20);
   perform slf_internal.consume_quota('sharing-write:global',300);
   return slf_internal.sharing_snapshot(u);
 end if;
 return public.slf_sharing_apply(p_revision,null,entries);
end;
$$;
revoke all on function public.slf_sharing_auto(bigint,jsonb) from public,anon,authenticated;
grant execute on function public.slf_sharing_auto(bigint,jsonb) to authenticated;


notify pgrst,'reload schema';
commit;
