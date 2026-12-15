-- Run only once, manually in the intended Supabase SQL Editor AFTER migration 11.
-- Verified repository maintainer GitHub account: newbility, stable numeric ID 4529925.
-- Abort unless that exact GitHub identity has already signed into this project.
begin;
do $$
begin
 perform pg_advisory_xact_lock(hashtextextended('slf:admin:roles',0));
 if exists(select 1 from slf_internal.admin_roles) then raise exception 'Administrator roles already initialized; do not rerun';end if;
 if not exists(select 1 from auth.identities where provider='github' and provider_id='4529925') then
 raise exception 'Sign into community with the verified GitHub account first';end if;
 insert into slf_internal.admin_roles(github_id,role) values('4529925','superadmin');
 insert into slf_internal.admin_audit(actor_github_id,action,target,reason,after_data)
 values('4529925','bootstrap','4529925','Explicit initial SQL Editor bootstrap',jsonb_build_object('role','superadmin'));
end;
$$;
commit;
