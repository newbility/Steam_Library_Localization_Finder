-- Preserve authority at issuance even when the issuer is later demoted/removed.
-- Deployed migrations 1-15 remain immutable.
begin;
alter table slf_internal.sanctions add column issued_role text
 check(issued_role in ('superadmin','admin','reviewer'));
-- Reconstruct only from recorded role history or unchanged role metadata.
-- Unknown historical authority is deliberately not treated as low privilege.
with history as (
 select s.sanction_id,
   (select a.id from slf_internal.admin_audit a where a.action='sanction_issue' and a.target=s.sanction_id::text and a.actor_github_id=s.issued_by order by a.id limit 1) issue_id,
   s.issued_by,s.issued_at
 from slf_internal.sanctions s
), known as (
 select h.sanction_id,coalesce(
  (select a.after_data->>'role' from slf_internal.admin_audit a where a.action='role_set' and a.target=h.issued_by and a.id<h.issue_id order by a.id desc limit 1),
  (select a.before_data->>'role' from slf_internal.admin_audit a where a.action='role_set' and a.target=h.issued_by and a.id>h.issue_id order by a.id limit 1),
  (select r.role from slf_internal.admin_roles r where r.github_id=h.issued_by and r.updated_at<=h.issued_at
    and not exists(select 1 from slf_internal.admin_audit a where a.action='role_set' and a.target=h.issued_by and a.id>h.issue_id))
 ) as role
 from history h where h.issue_id is not null
)
update slf_internal.sanctions s set issued_role=k.role from known k
 where s.sanction_id=k.sanction_id and k.role in ('superadmin','admin','reviewer');
create function slf_internal.capture_sanction_issuer_role() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 select role into new.issued_role from slf_internal.admin_roles where github_id=new.issued_by;
 return new;
end;
$$;
create trigger slf_sanction_issuer_role before insert on slf_internal.sanctions
 for each row execute function slf_internal.capture_sanction_issuer_role();
revoke all on function slf_internal.capture_sanction_issuer_role() from public,anon,authenticated;
create or replace function slf_internal.sanction_review_permission(g text,s slf_internal.sanctions,p_reject boolean) returns void
language plpgsql stable security invoker set search_path='' as $$
declare a text; t text; issuer text;
begin
 select role into a from slf_internal.admin_roles where github_id=g;
 select role into t from slf_internal.admin_roles where github_id=s.github_id;
 select role into issuer from slf_internal.admin_roles where github_id=s.issued_by;
 if a is null or g=s.github_id or t='superadmin' or (a='admin' and t='admin') or (a='reviewer' and t is not null)
 or (s.case_id is not null and exists(select 1 from slf_internal.report_entries e where e.case_id=s.case_id and e.reporter_id=auth.uid()))
 then raise sqlstate '42501' using message='Conflict of interest or higher administrator required';end if;
 if p_reject and g=s.issued_by then raise sqlstate '42501' using message='Independent appeal reviewer required';end if;
 if a='reviewer' and (s.issued_by<>g or p_reject or s.scope not in ('warning','report','link') or s.issued_role is distinct from 'reviewer') then raise sqlstate '42501' using message='Reviewer cannot review this sanction';end if;
 if a='admin' and (issuer='superadmin' or s.issued_role is null or s.issued_role='superadmin' or (s.ends_at is null and s.scope<>'warning')) then raise sqlstate '42501' using message='Superadministrator required';end if;
end;
$$;
revoke all on function slf_internal.sanction_review_permission(text,slf_internal.sanctions,boolean) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
