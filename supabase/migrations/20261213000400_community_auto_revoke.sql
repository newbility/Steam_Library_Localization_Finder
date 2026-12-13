-- Automatic updates may not change consent choices or add links.
-- Revocation is deliberately monotonic/privacy-first: it needs no stale revision.
begin;
create function public.slf_sharing_auto(p_revision bigint,p_entries jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid(); p public.slf_profiles%rowtype; q public.slf_community_projects%rowtype;
 e jsonb; a bigint; l text; st text; ch text; entries jsonb:='[]'::jsonb; old_link text;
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
   if jsonb_typeof(e)<>'object' or (e-'appid'-'language'-'status')<>'{}'::jsonb
     or coalesce(e->>'appid','') !~ '^[1-9][0-9]{0,9}$' then raise sqlstate 'PT400' using message='Invalid automatic entry'; end if;
   a:=(e->>'appid')::bigint;l:=e->>'language';st:=e->>'status';
   if a>4294967295 or l is null or l not in ('zh-CN','zh-TW') or (st is not null and st not in ('planned','translating','testing','completed','published')) then
     raise sqlstate 'PT400' using message='Invalid automatic entry'; end if;
   select * into q from public.slf_community_projects where owner_id=u and appid=a and language=l;
   ch:=coalesce(q.share_choice,'inherit');old_link:=null;
   if ch='never' then continue; end if;
   if ch='share' and not coalesce(q.visibility,false) then continue; end if;
   if ch='inherit' and (p.sharing_mode<>'auto' or st is null or not(st=any(p.auto_statuses))) and not coalesce(q.visibility,false) then continue; end if;
   if coalesce(q.visibility,false) then old_link:=q.release_url; end if;
   entries:=entries||jsonb_build_array(jsonb_build_object('appid',a,'language',l,'status',st,'choice',ch,'release_url',old_link));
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

create function public.slf_sharing_revoke(p_all boolean default false,p_entries jsonb default '[]'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid(); e jsonb;a bigint;l text; n bigint;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 perform slf_internal.consume_quota('sharing-revoke:'||u::text,20);
 perform slf_internal.consume_quota('sharing-revoke:global',300);
 if p_all is null or p_entries is null or jsonb_typeof(p_entries)<>'array' or jsonb_array_length(p_entries)>200
 or octet_length(p_entries::text)>30000 then raise sqlstate 'PT400' using message='Invalid revocation request'; end if;
 insert into public.slf_profiles(user_id) values(u) on conflict do nothing;
 perform 1 from public.slf_profiles where user_id=u for update;
 if p_all then
   update public.slf_profiles set sharing_mode='off',sharing_enabled=false where user_id=u;
   update public.slf_community_projects set visibility=false,public_name=null,release_url=null,updated_at=now() where owner_id=u and visibility;
 else
   for e in select value from jsonb_array_elements(p_entries) loop
     if jsonb_typeof(e)<>'object' or (e-'appid'-'language')<>'{}'::jsonb
       or coalesce(e->>'appid','') !~ '^[1-9][0-9]{0,9}$' then raise sqlstate 'PT400' using message='Invalid revocation entry'; end if;
     a:=(e->>'appid')::bigint;l:=e->>'language';
     if a>4294967295 or l is null or l not in ('zh-CN','zh-TW') then raise sqlstate 'PT400' using message='Invalid revocation entry'; end if;
     -- No need to store non-existing private AppIDs if capacity is exhausted.
     -- Existing registrations can always be revoked.
     update public.slf_community_projects set visibility=false,share_choice='never',public_name=null,release_url=null,updated_at=now()
       where owner_id=u and appid=a and language=l;
     if not found then
       select count(*) into n from public.slf_community_projects where owner_id=u;
       if n>=1000 then raise sqlstate 'PT400' using message='Sharing record capacity reached; use revoke all'; end if;
       insert into public.slf_community_projects(owner_id,appid,language,status,share_choice,visibility,consent_version)
       values(u,a,l,'planned','never',false,1);
     end if;
   end loop;
 end if;
 update public.slf_profiles set sharing_revision=sharing_revision+1 where user_id=u;
 return slf_internal.sharing_snapshot(u);
end;
$$;
revoke all on function public.slf_sharing_revoke(boolean,jsonb) from public,anon,authenticated;
grant execute on function public.slf_sharing_revoke(boolean,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
