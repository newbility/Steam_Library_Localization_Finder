-- Preview 6 follow-up: completed registrations have the same long-term policy
-- as published registrations. Keep deployed migration 14 unchanged.
begin;
create or replace function slf_internal.progress_days(s text) returns integer
language sql immutable security invoker set search_path='' as $$
 select case s when 'planned' then 30 when 'translating' then 90 when 'testing' then 90 else null end
$$;
-- Preserve actual confirmation timestamps and all existing authorization,
-- sanctions, catalog/ref triggers. Only currently effective, consented completed
-- registrations are grandfathered. Already suspended or withdrawn registrations
-- are not automatically restored; explicit confirmation remains required.
lock table public.slf_community_projects in access exclusive mode;
alter table public.slf_community_projects disable trigger slf_a_progress_clock;
update public.slf_community_projects q set progress_due_at=null
where q.status='completed' and q.progress_due_at is not null
 and slf_internal.progress_live(q)
 and exists(select 1 from public.slf_profiles p where p.user_id=q.owner_id
 and p.sharing_enabled and p.consent_version=q.consent_version and q.consent_version>0)
 and not slf_internal.sanction_active(q.owner_id,'community')
 and (q.release_url is null or not slf_internal.sanction_active(q.owner_id,'link'));
alter table public.slf_community_projects enable trigger slf_a_progress_clock;
notify pgrst,'reload schema';
commit;
