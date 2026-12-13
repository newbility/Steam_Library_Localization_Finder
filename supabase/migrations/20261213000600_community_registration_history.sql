-- Preserve consent rows; distinguish new protection-only markers from known publication history.
-- Legacy hidden records cannot prove their previous visibility; NULL means unknown.
begin;
alter table public.slf_community_projects add column ever_public boolean;
update public.slf_community_projects set ever_public=true where visibility;
alter table public.slf_community_projects alter column ever_public set default false;
create function slf_internal.track_publication_history()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.visibility then new.ever_public:=true;
 elsif tg_op='INSERT' then new.ever_public:=false;
 elsif old.visibility or old.ever_public is true then new.ever_public:=true;
 else new.ever_public:=old.ever_public;
 end if;
 return new;
end;
$$;
revoke all on function slf_internal.track_publication_history() from public,anon,authenticated;
create trigger slf_publication_history before insert or update on public.slf_community_projects
for each row execute function slf_internal.track_publication_history();
create or replace function slf_internal.sharing_snapshot(u uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('revision',coalesce(p.sharing_revision,0),'mode',coalesce(p.sharing_mode,'off'),
 'statuses',coalesce(p.auto_statuses,array['translating','testing','completed','published']::text[]),
 'link_policy',coalesce(p.link_policy,'none'),'identity',coalesce(p.identity_mode,'anonymous'),'nickname',coalesce(p.nickname,''),
 'projects',coalesce((select jsonb_agg(jsonb_build_object('appid',q.appid,'language',q.language,
 'status',q.status,'choice',q.share_choice,'visible',q.visibility,'release_url',q.release_url,'link_choice',q.link_choice,'public_name',q.public_name,'ever_public',q.ever_public)
 order by q.appid,q.language) from public.slf_community_projects q where q.owner_id=u),'[]'::jsonb))
 from (select u as id) x left join public.slf_profiles p on p.user_id=x.id;
$$;
revoke all on function slf_internal.sharing_snapshot(uuid) from public,anon,authenticated;



notify pgrst,'reload schema';
commit;
