-- Preview 4 additive identity labels. Authorization remains numeric GitHub provider_id.
begin;
-- Only read provider identity metadata; never community nickname or auth.users
-- user-editable metadata. Labels are informational, not authorization evidence.
create function slf_internal.admin_github_label(p_github_id text) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare d jsonb; login text; display text;
begin
 select i.identity_data into d from auth.identities i where i.provider='github' and i.provider_id=p_github_id;
 select v into login from unnest(array[d->>'user_name',d->>'preferred_username',d->>'login']) with ordinality as x(v,n)
 where v ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}$' order by n limit 1;
 select btrim(v) into display from unnest(array[d->>'full_name',d->>'name']) with ordinality as x(v,n)
 where char_length(btrim(v)) between 1 and 100 and v !~ '[[:cntrl:]]' order by n limit 1;
 return jsonb_build_object('github_username',login,'github_display_name',display);
end;
$$;
revoke all on function slf_internal.admin_github_label(text) from public,anon,authenticated;

create or replace function public.slf_admin_me() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);
begin
 return jsonb_build_object('github_id',g,'role',(select role from slf_internal.admin_roles where github_id=g))
 || slf_internal.admin_github_label(g);
end;
$$;
create or replace function public.slf_admin_roles() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin']);
begin
 return coalesce((select jsonb_agg(to_jsonb(t)||slf_internal.admin_github_label(t.github_id) order by t.github_id)
 from slf_internal.admin_roles t),'[]'::jsonb);
end;
$$;
-- Exact ID lookup to identify the intended recipient before granting a role.
-- No directory of ordinary accounts, emails, or provider tokens exposed.
create function public.slf_admin_identity_lookup(p_github_id text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin']);
begin
 if p_github_id is null or p_github_id !~ '^[1-9][0-9]{0,19}$' then raise sqlstate 'PT400' using message='Invalid GitHub ID';end if;
 if not exists(select 1 from auth.identities where provider='github' and provider_id=p_github_id) then
 raise sqlstate 'PT404' using message='GitHub account must sign in first';end if;
 return jsonb_build_object('github_id',p_github_id,'role',(select role from slf_internal.admin_roles where github_id=p_github_id))
 || slf_internal.admin_github_label(p_github_id);
end;
$$;
-- Display current stored provider names for historical audit actors/role targets.
-- Original audit records and historical numeric IDs stay untouched.
create or replace function public.slf_admin_audit(p_offset integer default 0) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin']);
begin
 if p_offset is null or p_offset not between 0 and 10000 then raise sqlstate 'PT400' using message='Invalid page';end if;
 return coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object(
 'actor_identity',slf_internal.admin_github_label(t.actor_github_id),
 'target_identity',case when t.action in ('role_set','bootstrap') then slf_internal.admin_github_label(t.target) else null end
 ) order by t.id desc) from (select * from slf_internal.admin_audit order by id desc offset p_offset limit 50)t),'[]'::jsonb);
end;
$$;
revoke all on function public.slf_admin_me(),public.slf_admin_roles(),public.slf_admin_identity_lookup(text),public.slf_admin_audit(integer) from public,anon,authenticated;
grant execute on function public.slf_admin_me(),public.slf_admin_roles(),public.slf_admin_identity_lookup(text),public.slf_admin_audit(integer) to authenticated;
notify pgrst,'reload schema';
commit;
