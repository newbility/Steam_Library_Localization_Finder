-- Preview 5: scoped community sanctions, private notices and appeals.
begin;
create table slf_internal.sanctions (
 sanction_id uuid primary key default gen_random_uuid(),
 github_id text not null check(github_id ~ '^[1-9][0-9]{0,19}$'),
 case_id uuid references slf_internal.report_cases(case_id),
 scope text not null check(scope in ('warning','report','link','registration','community')),
 reason text not null check(char_length(reason) between 1 and 1000),
 issued_by text not null,
 issued_at timestamptz not null default now(),
 ends_at timestamptz,
 lifted_at timestamptz,
 lifted_by text,
 lift_reason text,
 check(ends_at is null or ends_at>issued_at)
);
create index slf_sanction_subject on slf_internal.sanctions(github_id,scope,ends_at) where lifted_at is null;
create table slf_internal.sanction_appeals (
 appeal_id uuid primary key default gen_random_uuid(),
 sanction_id uuid not null unique references slf_internal.sanctions(sanction_id),
 github_id text not null,
 statement text not null check(char_length(statement) between 1 and 1000),
 created_at timestamptz not null default now(),
 state text not null default 'pending' check(state in ('pending','accepted','rejected')),
 decided_by text,
 decided_at timestamptz,
 decision_reason text
);
create index slf_appeal_queue on slf_internal.sanction_appeals(state,created_at);
create table slf_internal.community_notices (
 notice_id uuid primary key default gen_random_uuid(),
 github_id text not null,
 sanction_id uuid not null references slf_internal.sanctions(sanction_id),
 kind text not null check(kind in ('issued','lifted','appeal_accepted','appeal_rejected')),
 message text not null,
 created_at timestamptz not null default now(),
 read_at timestamptz
);
create index slf_notice_subject on slf_internal.community_notices(github_id,created_at desc);
alter table slf_internal.sanctions enable row level security;
alter table slf_internal.sanction_appeals enable row level security;
alter table slf_internal.community_notices enable row level security;
revoke all on slf_internal.sanctions,slf_internal.sanction_appeals,slf_internal.community_notices from public,anon,authenticated;

create function slf_internal.github_id_for(u uuid) returns text
language sql stable security invoker set search_path='' as $$
 select i.provider_id from auth.identities i where i.user_id=u and i.provider='github' limit 1
$$;
create function slf_internal.sanction_active(u uuid,k text) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from slf_internal.sanctions s where s.github_id=slf_internal.github_id_for(u)
 and s.scope in (k,'community') and s.scope<>'warning' and s.lifted_at is null and (s.ends_at is null or s.ends_at>statement_timestamp()))
$$;
create function slf_internal.sanction_state(s slf_internal.sanctions) returns text
language sql stable security invoker set search_path='' as $$
 select case when s.lifted_at is not null then 'lifted' when s.scope='warning' then 'warning' when s.ends_at is not null and s.ends_at<=statement_timestamp() then 'expired' else 'active' end
$$;
-- AFTER row triggers see the actual result of INSERT ... ON CONFLICT.
-- Revocation, hidden rows and link removal are never prohibited.
create function slf_internal.guard_sanction_project() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if not new.visibility then return new; end if;
 if slf_internal.sanction_active(new.owner_id,'community') then raise sqlstate 'PT403' using message='Community publication restricted';end if;
 if (tg_op='INSERT' or not old.visibility) and slf_internal.sanction_active(new.owner_id,'registration') then raise sqlstate 'PT403' using message='New community registration restricted';end if;
 if new.release_url is not null and slf_internal.sanction_active(new.owner_id,'link') then raise sqlstate 'PT403' using message='Community links restricted';end if;
 return new;
end;
$$;
create function slf_internal.guard_sanction_profile() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.sharing_enabled and slf_internal.sanction_active(new.user_id,'community') then raise sqlstate 'PT403' using message='Community publication restricted';end if;
 return new;
end;
$$;
create trigger slf_sanction_project after insert or update on public.slf_community_projects for each row execute function slf_internal.guard_sanction_project();
create trigger slf_sanction_profile after insert or update on public.slf_profiles for each row execute function slf_internal.guard_sanction_profile();

-- Preserve the existing report implementation privately; every old public RPC call
-- now checks sanctions under the same per-user lock used by sharing writes.
alter function public.slf_report_submit(uuid,text,text) set schema slf_internal;
alter function slf_internal.slf_report_submit(uuid,text,text) rename to report_submit_base;
revoke all on function slf_internal.report_submit_base(uuid,text,text) from public,anon,authenticated;
create function public.slf_report_submit(p_ref uuid,p_reason text,p_description text default '') returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid();
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if slf_internal.sanction_active(u,'report') then raise sqlstate 'PT403' using message='Community reporting restricted';end if;
 return slf_internal.report_submit_base(p_ref,p_reason,p_description);
end;
$$;

-- Explicit role policy: reviewer case-linked warnings / report or link restrictions
-- up to 1 day, administrator up to 30 days, superadministrator up to 365 days;
-- permanent full community suspension only superadministrator.
create function slf_internal.sanction_authorize(g text,target text,k text,days integer,linked boolean) returns void
language plpgsql stable security invoker set search_path='' as $$
declare a text; t text;
begin
 select role into a from slf_internal.admin_roles where github_id=g;
 select role into t from slf_internal.admin_roles where github_id=target;
 if a is null or g=target or t='superadmin' or (a='reviewer' and t is not null) or (a='admin' and t='admin') then raise sqlstate '42501' using message='Independent higher administrator required';end if;
 if k is null or k not in ('warning','report','link','registration','community') then raise sqlstate 'PT400' using message='Invalid sanction scope';end if;
 if k='warning' then if days is not null then raise sqlstate 'PT400' using message='Warning has no duration';end if;
 elsif days is null then if a<>'superadmin' or k<>'community' then raise sqlstate '42501' using message='Permanent community suspension requires superadministrator';end if;
 elsif days<1 or days>365 then raise sqlstate 'PT400' using message='Invalid sanction duration';
 end if;
 if a='reviewer' and (not linked or k not in ('warning','report','link') or coalesce(days,1)>1) then raise sqlstate '42501' using message='Reviewer sanction limit';end if;
 if a='admin' and coalesce(days,1)>30 then raise sqlstate '42501' using message='Administrator sanction limit';end if;
end;
$$;
create function slf_internal.sanction_subject(p_id text) returns uuid
language plpgsql stable security invoker set search_path='' as $$
declare u uuid;
begin
 if p_id is null or p_id !~ '^[1-9][0-9]{0,19}$' then raise sqlstate 'PT400' using message='Invalid GitHub ID';end if;
 select user_id into u from auth.identities where provider='github' and provider_id=p_id;
 if u is null then raise sqlstate 'PT404' using message='GitHub account must sign in first';end if;
 return u;
end;
$$;
create function slf_internal.sanction_notice(g text,s uuid,k text,m text) returns void
language sql volatile security invoker set search_path='' as $$
 insert into slf_internal.community_notices(github_id,sanction_id,kind,message) values(g,s,k,m)
$$;
create function public.slf_admin_sanction_target(p_github_id text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin']); u uuid;
begin
 u:=slf_internal.sanction_subject(p_github_id);
 perform slf_internal.sanction_authorize(g,p_github_id,'warning',null,false);
 return jsonb_build_object('github_id',p_github_id,'role',(select role from slf_internal.admin_roles where github_id=p_github_id))||slf_internal.admin_github_label(p_github_id);
end;
$$;
create function public.slf_admin_sanction_issue(p_case uuid,p_github_id text,p_scope text,p_days integer,p_reason text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);r text:=slf_internal.admin_reason(p_reason); c slf_internal.report_cases%rowtype; target text; u uuid; sid uuid; expiry timestamptz;
begin
 if (p_case is null)=(p_github_id is null) then raise sqlstate 'PT400' using message='Select one sanction target';end if;
 if p_case is not null then
  -- Read target before taking per-user lock; then lock/recheck case to avoid lock inversion.
  select target_owner_id into u from slf_internal.report_cases where case_id=p_case;
  if not found then raise sqlstate 'PT404' using message='Case not found';end if;
  target:=slf_internal.github_id_for(u);
 else target:=p_github_id;u:=slf_internal.sanction_subject(target);
 end if;
 if target is null or target !~ '^[1-9][0-9]{0,19}$' then raise sqlstate 'PT400' using message='Stable GitHub identity required';end if;
 perform slf_internal.sanction_authorize(g,target,p_scope,p_days,p_case is not null);
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if p_case is not null then
  c:=slf_internal.admin_case(p_case);
  if c.state<>'pending' then raise sqlstate 'PT409' using message='Case already closed';end if;
  if c.target_owner_id<>u or slf_internal.github_id_for(u) is distinct from target then raise sqlstate 'PT409' using message='Case identity changed';end if;
 end if;
 -- No accidental duplicate active restriction of same scope. Warnings can be repeated.
 if p_scope<>'warning' and exists(select 1 from slf_internal.sanctions s where s.github_id=target and s.scope=p_scope and s.lifted_at is null and (s.ends_at is null or s.ends_at>statement_timestamp())) then raise sqlstate 'PT409' using message='Matching active sanction already exists';end if;
 expiry:=case when p_days is null then null else now()+make_interval(days=>p_days) end;
 insert into slf_internal.sanctions(github_id,case_id,scope,reason,issued_by,ends_at) values(target,p_case,p_scope,r,g,expiry) returning sanction_id into sid;
 if p_scope='community' then
  update public.slf_profiles set sharing_enabled=false,sharing_mode='off',sharing_revision=sharing_revision+1 where user_id=u;
  update public.slf_community_projects set visibility=false,share_choice='never',release_url=null,link_choice='none',public_name=null,updated_at=now() where owner_id=u;
 elsif p_scope='link' then
  update public.slf_profiles set link_policy='none',sharing_revision=sharing_revision+1 where user_id=u;
  update public.slf_community_projects set release_url=null,link_choice='none',updated_at=now() where owner_id=u and (release_url is not null or link_choice<>'none');
 elsif p_scope='registration' then
  update public.slf_profiles set sharing_revision=sharing_revision+1 where user_id=u;
 end if;
 if p_case is not null then update slf_internal.report_cases set state='resolved',reviewed_at=now(),review_reason=r,reviewed_by=g where case_id=p_case;end if;
 perform slf_internal.sanction_notice(target,sid,'issued',r);
 insert into slf_internal.admin_audit(actor_github_id,action,target,reason,after_data) values(g,'sanction_issue',sid::text,r,jsonb_build_object('github_id',target,'scope',p_scope,'ends_at',expiry,'case_id',p_case));
 return jsonb_build_object('ok',true,'sanction_id',sid);
end;
$$;
-- User inbox: only current authenticated GitHub identity; never reporter identities.
create function public.slf_my_governance(p_offset integer default 0) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid();g text:=slf_internal.github_id_for(u);
begin
 if g is null or p_offset is null or p_offset not between 0 and 10000 then raise sqlstate 'PT400' using message='Invalid inbox request';end if;
 perform slf_internal.consume_quota('governance-read:'||u::text,30);
 perform slf_internal.consume_quota('governance-read:global',600);
 return jsonb_build_object('unread',(select count(*) from slf_internal.community_notices where github_id=g and read_at is null),
 'active',coalesce((select jsonb_agg(jsonb_build_object('scope',scope,'ends_at',ends_at)) from slf_internal.sanctions s where github_id=g and slf_internal.sanction_state(s)='active'),'[]'::jsonb),
 'sanctions',coalesce((select jsonb_agg(to_jsonb(t) order by t.issued_at desc,t.sanction_id) from (
 select s.sanction_id,s.scope,s.reason,s.issued_at,s.ends_at,s.lifted_at,s.lift_reason,slf_internal.sanction_state(s) state,
 a.appeal_id,a.state appeal_state,a.statement appeal_statement,a.decision_reason,a.decided_at
 from slf_internal.sanctions s left join slf_internal.sanction_appeals a using(sanction_id)
 where s.github_id=g order by s.issued_at desc,s.sanction_id offset p_offset limit 20)t),'[]'::jsonb),
 'notices',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc,t.notice_id) from (
 select notice_id,sanction_id,kind,message,created_at,read_at from slf_internal.community_notices where github_id=g order by created_at desc,notice_id offset p_offset limit 20)t),'[]'::jsonb));
end;
$$;
create function public.slf_my_notice_read(p_notice uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid();g text:=slf_internal.github_id_for(u);
begin
 perform slf_internal.consume_quota('governance-write:'||u::text,30);
 perform slf_internal.consume_quota('governance-write:global',300);
 update slf_internal.community_notices set read_at=coalesce(read_at,now()) where notice_id=p_notice and github_id=g;
 if not found then raise sqlstate 'PT404' using message='Notice unavailable';end if;
 return jsonb_build_object('ok',true);
end;
$$;
create function public.slf_my_appeal(p_sanction uuid,p_statement text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid();g text:=slf_internal.github_id_for(u);r text:=slf_internal.admin_reason(p_statement); s slf_internal.sanctions%rowtype; aid uuid;
begin
 perform slf_internal.consume_quota('governance-write:'||u::text,30);
 perform slf_internal.consume_quota('governance-write:global',300);
 select * into s from slf_internal.sanctions where sanction_id=p_sanction and github_id=g for update;
 if not found then raise sqlstate 'PT404' using message='Sanction unavailable';end if;
 -- One appeal per decision, including expired sanctions for record correction.
 if s.lifted_at is not null then raise sqlstate 'PT409' using message='Sanction already lifted';end if;
 insert into slf_internal.sanction_appeals(sanction_id,github_id,statement) values(p_sanction,g,r)
 on conflict(sanction_id) do nothing returning appeal_id into aid;
 if aid is null then raise sqlstate 'PT409' using message='Appeal already submitted';end if;
 return jsonb_build_object('ok',true);
end;
$$;
create function public.slf_admin_sanctions(p_offset integer default 0) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);
begin
 if p_offset is null or p_offset not between 0 and 10000 then raise sqlstate 'PT400' using message='Invalid page';end if;
 return coalesce((select jsonb_agg(to_jsonb(t)||slf_internal.admin_github_label(t.github_id) order by t.issued_at desc,t.sanction_id) from (
 select s.sanction_id,s.github_id,s.scope,s.reason,s.issued_at,s.ends_at,s.lifted_at,s.lift_reason,slf_internal.sanction_state(s) state,s.issued_by,
 a.appeal_id,a.state appeal_state,(s.lifted_at is null and slf_internal.sanction_can_review(g,s,false)) can_lift
 from slf_internal.sanctions s left join slf_internal.sanction_appeals a using(sanction_id)
 where s.github_id<>g and (not exists(select 1 from slf_internal.admin_roles where github_id=g and role='reviewer') or s.issued_by=g)
 and (s.case_id is null or not exists(select 1 from slf_internal.report_entries e where e.case_id=s.case_id and e.reporter_id=auth.uid()))
 order by s.issued_at desc,s.sanction_id offset p_offset limit 50)t),'[]'::jsonb);
end;
$$;
create function slf_internal.sanction_review_permission(g text,s slf_internal.sanctions,p_reject boolean) returns void
language plpgsql stable security invoker set search_path='' as $$
declare a text; t text; issuer text;
begin
 select role into a from slf_internal.admin_roles where github_id=g;
 select role into t from slf_internal.admin_roles where github_id=s.github_id;
 select role into issuer from slf_internal.admin_roles where github_id=s.issued_by;
 if g=s.github_id or t='superadmin' or (a='admin' and t='admin') or (a='reviewer' and t is not null)
 or (s.case_id is not null and exists(select 1 from slf_internal.report_entries e where e.case_id=s.case_id and e.reporter_id=auth.uid()))
 then raise sqlstate '42501' using message='Conflict of interest or higher administrator required';end if;
 if p_reject and g=s.issued_by then raise sqlstate '42501' using message='Independent appeal reviewer required';end if;
 if a='reviewer' and (s.issued_by<>g or p_reject or s.scope not in ('warning','report','link')) then raise sqlstate '42501' using message='Reviewer cannot review this sanction';end if;
 if a='admin' and (issuer='superadmin' or (s.ends_at is null and s.scope<>'warning')) then raise sqlstate '42501' using message='Superadministrator required';end if;
end;
$$;
create function slf_internal.sanction_can_review(g text,s slf_internal.sanctions,p_reject boolean) returns boolean
language plpgsql stable security invoker set search_path='' as $$
begin
 perform slf_internal.sanction_review_permission(g,s,p_reject);
 return true;
exception when insufficient_privilege then return false;
end;
$$;
revoke all on function slf_internal.sanction_can_review(text,slf_internal.sanctions,boolean) from public,anon,authenticated;

create function public.slf_admin_sanction_lift(p_sanction uuid,p_reason text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);r text:=slf_internal.admin_reason(p_reason);s slf_internal.sanctions%rowtype;
begin
 select * into s from slf_internal.sanctions where sanction_id=p_sanction for update;
 if not found then raise sqlstate 'PT404' using message='Sanction unavailable';end if;
 perform slf_internal.sanction_review_permission(g,s,false);
 if s.lifted_at is not null then raise sqlstate 'PT409' using message='Sanction already lifted';end if;
 update slf_internal.sanctions set lifted_at=now(),lifted_by=g,lift_reason=r where sanction_id=p_sanction;
 update slf_internal.sanction_appeals set state='accepted',decided_by=g,decided_at=now(),decision_reason=r where sanction_id=p_sanction and state='pending';
 perform slf_internal.sanction_notice(s.github_id,p_sanction,'lifted',r);
 insert into slf_internal.admin_audit(actor_github_id,action,target,reason,before_data,after_data) values(g,'sanction_lift',p_sanction::text,r,jsonb_build_object('state',slf_internal.sanction_state(s)),jsonb_build_object('state','lifted'));
 return jsonb_build_object('ok',true);
end;
$$;
create function public.slf_admin_appeals(p_offset integer default 0) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);
begin
 if p_offset is null or p_offset not between 0 and 10000 then raise sqlstate 'PT400' using message='Invalid page';end if;
 return coalesce((select jsonb_agg(to_jsonb(t)||slf_internal.admin_github_label(t.github_id) order by t.created_at,t.appeal_id) from (
 select a.appeal_id,a.sanction_id,a.github_id,a.statement,a.created_at,s.scope,s.reason,s.issued_by,
 slf_internal.sanction_can_review(g,s,false) can_accept,
 slf_internal.sanction_can_review(g,s,true) can_independent_review
 from slf_internal.sanction_appeals a join slf_internal.sanctions s using(sanction_id)
 where a.state='pending' and a.github_id<>g
 and (not exists(select 1 from slf_internal.admin_roles where github_id=g and role='reviewer') or s.issued_by=g)
 and (s.case_id is null or not exists(select 1 from slf_internal.report_entries e where e.case_id=s.case_id and e.reporter_id=auth.uid()))
 order by a.created_at,a.appeal_id offset p_offset limit 50)t),'[]'::jsonb);
end;
$$;
create function public.slf_admin_appeal_decide(p_appeal uuid,p_accept boolean,p_reason text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);r text:=slf_internal.admin_reason(p_reason); a slf_internal.sanction_appeals%rowtype;s slf_internal.sanctions%rowtype;
begin
 if p_accept is null then raise sqlstate 'PT400' using message='Invalid appeal decision';end if;
 select * into a from slf_internal.sanction_appeals where appeal_id=p_appeal;
 if not found then raise sqlstate 'PT404' using message='Appeal unavailable';end if;
 select * into s from slf_internal.sanctions where sanction_id=a.sanction_id for update;
 select * into a from slf_internal.sanction_appeals where appeal_id=p_appeal for update;
 if a.state<>'pending' then raise sqlstate 'PT409' using message='Appeal already decided';end if;
 perform slf_internal.sanction_review_permission(g,s,not p_accept);
 if p_accept then update slf_internal.sanctions set lifted_at=coalesce(lifted_at,now()),lifted_by=g,lift_reason=r where sanction_id=s.sanction_id;end if;
 update slf_internal.sanction_appeals set state=case when p_accept then 'accepted' else 'rejected' end,decided_by=g,decided_at=now(),decision_reason=r where appeal_id=p_appeal;
 perform slf_internal.sanction_notice(s.github_id,s.sanction_id,case when p_accept then 'appeal_accepted' else 'appeal_rejected' end,r);
 insert into slf_internal.admin_audit(actor_github_id,action,target,reason,before_data,after_data) values(g,'appeal_decide',p_appeal::text,r,jsonb_build_object('state','pending'),jsonb_build_object('state',case when p_accept then 'accepted' else 'rejected' end,'sanction_id',s.sanction_id));
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function slf_internal.github_id_for(uuid) from public,anon,authenticated;
revoke all on function slf_internal.sanction_active(uuid,text) from public,anon,authenticated;
revoke all on function slf_internal.sanction_state(slf_internal.sanctions) from public,anon,authenticated;
revoke all on function slf_internal.guard_sanction_project() from public,anon,authenticated;
revoke all on function slf_internal.guard_sanction_profile() from public,anon,authenticated;
revoke all on function slf_internal.sanction_authorize(text,text,text,integer,boolean) from public,anon,authenticated;
revoke all on function slf_internal.sanction_subject(text) from public,anon,authenticated;
revoke all on function slf_internal.sanction_notice(text,uuid,text,text) from public,anon,authenticated;
revoke all on function slf_internal.sanction_review_permission(text,slf_internal.sanctions,boolean) from public,anon,authenticated;
revoke all on function public.slf_report_submit(uuid,text,text) from public,anon,authenticated;
grant execute on function public.slf_report_submit(uuid,text,text) to authenticated;
revoke all on function public.slf_admin_sanction_target(text) from public,anon,authenticated;
grant execute on function public.slf_admin_sanction_target(text) to authenticated;
revoke all on function public.slf_admin_sanction_issue(uuid,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.slf_admin_sanction_issue(uuid,text,text,integer,text) to authenticated;
revoke all on function public.slf_my_governance(integer) from public,anon,authenticated;
grant execute on function public.slf_my_governance(integer) to authenticated;
revoke all on function public.slf_my_notice_read(uuid) from public,anon,authenticated;
grant execute on function public.slf_my_notice_read(uuid) to authenticated;
revoke all on function public.slf_my_appeal(uuid,text) from public,anon,authenticated;
grant execute on function public.slf_my_appeal(uuid,text) to authenticated;
revoke all on function public.slf_admin_sanctions(integer) from public,anon,authenticated;
grant execute on function public.slf_admin_sanctions(integer) to authenticated;
revoke all on function public.slf_admin_sanction_lift(uuid,text) from public,anon,authenticated;
grant execute on function public.slf_admin_sanction_lift(uuid,text) to authenticated;
revoke all on function public.slf_admin_appeals(integer) from public,anon,authenticated;
grant execute on function public.slf_admin_appeals(integer) to authenticated;
revoke all on function public.slf_admin_appeal_decide(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.slf_admin_appeal_decide(uuid,boolean,text) to authenticated;

-- Pending appeals must remain visible even when moderators are offline.
create or replace function public.slf_admin_overview() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);
begin
 return jsonb_build_object('high',(select count(*) from slf_internal.report_cases where state='pending' and priority=3),
 'normal',(select count(*) from slf_internal.report_cases where state='pending' and priority<3),
 'closed',(select count(*) from slf_internal.report_cases where state<>'pending'),
 'unknown_domains',(select count(distinct slf_internal.link_host(q.release_url)) from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id where q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url)='pending'),
 'pending_appeals',(select count(*) from slf_internal.sanction_appeals a join slf_internal.sanctions s using(sanction_id) where a.state='pending' and a.github_id<>g and (not exists(select 1 from slf_internal.admin_roles where github_id=g and role='reviewer') or s.issued_by=g)
 and (s.case_id is null or not exists(select 1 from slf_internal.report_entries e where e.case_id=s.case_id and e.reporter_id=auth.uid()))));
end;
$$;
revoke all on function public.slf_admin_overview() from public,anon,authenticated;
grant execute on function public.slf_admin_overview() to authenticated;

notify pgrst,'reload schema';
commit;
