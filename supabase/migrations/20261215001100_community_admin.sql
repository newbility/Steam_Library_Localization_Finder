-- Preview 4: private RBAC and low-maintenance moderation. No implicit admin grants.
begin;
create table slf_internal.admin_roles (
 github_id text primary key check(github_id ~ '^[1-9][0-9]{0,19}$'),
 role text not null check(role in ('superadmin','admin','reviewer')),
 updated_at timestamptz not null default now()
);
create table slf_internal.admin_audit (
 id bigint generated always as identity primary key,
 actor_github_id text not null,
 action text not null,
 target text not null,
 reason text not null check(char_length(reason) between 1 and 1000),
 before_data jsonb,
 after_data jsonb,
 created_at timestamptz not null default now()
);
alter table slf_internal.admin_roles enable row level security;
alter table slf_internal.admin_audit enable row level security;
revoke all on slf_internal.admin_roles,slf_internal.admin_audit from public,anon,authenticated;
alter table slf_internal.report_cases add column reviewed_at timestamptz,add column review_reason text,add column reviewed_by text;
create function slf_internal.admin_identity() returns text
language plpgsql stable security invoker set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid(); g text;
begin
 select provider_id into g from auth.identities where user_id=u and provider='github';
 if g is null or g !~ '^[1-9][0-9]{0,19}$' then raise sqlstate '42501' using message='Stable GitHub identity required';end if;
 return g;
end;
$$;
create function slf_internal.admin_require(p_roles text[]) returns text
language plpgsql volatile security invoker set search_path='' as $$
declare g text:=slf_internal.admin_identity(); r text;
begin
 -- Serialize role changes with authorized operations; no stale client privilege.
 perform pg_advisory_xact_lock(hashtextextended('slf:admin:roles',0));
 select role into r from slf_internal.admin_roles where github_id=g;
 if r is null or not(r=any(p_roles)) then raise sqlstate '42501' using message='Administrator permission required';end if;
 perform slf_internal.consume_quota('admin:'||g,60);
 perform slf_internal.consume_quota('admin:global',300);
 return g;
end;
$$;
create function slf_internal.admin_reason(v text) returns text
language plpgsql immutable security invoker set search_path='' as $$
begin
 if v is null or char_length(btrim(v)) not between 1 and 1000 or octet_length(v)>4000 or replace(v,chr(10),'') ~ '[[:cntrl:]]' then raise sqlstate 'PT400' using message='Management reason required';end if;
 return btrim(v);
end;
$$;
revoke all on function slf_internal.admin_identity(),slf_internal.admin_require(text[]),slf_internal.admin_reason(text) from public,anon,authenticated;

create function public.slf_admin_me() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);
begin return jsonb_build_object('github_id',g,'role',(select role from slf_internal.admin_roles where github_id=g));end;
$$;
create function public.slf_admin_overview() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);
begin
 return jsonb_build_object('high',(select count(*) from slf_internal.report_cases where state='pending' and priority=3),
 'normal',(select count(*) from slf_internal.report_cases where state='pending' and priority<3),
 'closed',(select count(*) from slf_internal.report_cases where state<>'pending'),
 'unknown_domains',(select count(distinct slf_internal.link_host(q.release_url)) from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id where q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url)='pending'));
end;
$$;
create function public.slf_admin_cases(p_state text default 'pending',p_offset integer default 0) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']); u uuid:=auth.uid();
begin
 if p_state is null or p_state not in ('pending','resolved','dismissed') or p_offset is null or p_offset not between 0 and 10000 then raise sqlstate 'PT400' using message='Invalid case query';end if;
 return coalesce((select jsonb_agg(to_jsonb(t)) from (
 select c.case_id,c.appid,c.language,c.target_status,c.target_public_name,c.priority,c.state,c.last_report_at,
 (select count(*) from slf_internal.report_entries e where e.case_id=c.case_id) report_count,
 (c.target_owner_id=u or exists(select 1 from slf_internal.report_entries e where e.case_id=c.case_id and e.reporter_id=u)) conflict
 from slf_internal.report_cases c where c.state=p_state order by c.priority desc,c.last_report_at,c.case_id offset p_offset limit 50
 ) t),'[]'::jsonb);
end;
$$;
create function slf_internal.admin_case(p_case uuid) returns slf_internal.report_cases
language plpgsql volatile security invoker set search_path='' as $$
declare c slf_internal.report_cases%rowtype;u uuid:=auth.uid();
begin
 select * into c from slf_internal.report_cases where case_id=p_case for update;
 if not found then raise sqlstate 'PT404' using message='Case not found';end if;
 if c.target_owner_id=u or exists(select 1 from slf_internal.report_entries e where e.case_id=p_case and e.reporter_id=u) then raise sqlstate '42501' using message='Conflict of interest';end if;
 return c;
end;
$$;
revoke all on function slf_internal.admin_case(uuid) from public,anon,authenticated;
create function public.slf_admin_case_detail(p_case uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);c slf_internal.report_cases%rowtype;
begin
 c:=slf_internal.admin_case(p_case);
 return jsonb_build_object('case',to_jsonb(c)-'target_owner_id'-'target_project_id'-'target_ref',
 'reports',coalesce((select jsonb_agg(jsonb_build_object('reason',e.reason,'description',e.description,'created_at',e.created_at) order by e.created_at) from slf_internal.report_entries e where e.case_id=p_case),'[]'::jsonb),
 'current_version',exists(select 1 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id where q.report_ref=c.target_ref and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version));
end;
$$;
create function public.slf_admin_case_review(p_case uuid,p_action text,p_reason text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);c slf_internal.report_cases%rowtype;
 r text:=slf_internal.admin_reason(p_reason); dest text; prior jsonb; actor_role text; target_role text;
begin
 if p_action is null or p_action not in ('resolve','dismiss','block_link') then raise sqlstate 'PT400' using message='Invalid review action';end if;
 c:=slf_internal.admin_case(p_case);
 if c.state<>'pending' then raise sqlstate 'PT409' using message='Case already closed';end if;
 if p_action='block_link' then
   select role into actor_role from slf_internal.admin_roles where github_id=g;
   if actor_role not in ('superadmin','admin') then raise sqlstate '42501' using message='Administrator permission required';end if;
   select a.role into target_role from slf_internal.admin_roles a join auth.identities i on i.provider='github' and i.provider_id=a.github_id where i.user_id=c.target_owner_id;
   if target_role='superadmin' or (target_role='admin' and actor_role='admin') then raise sqlstate '42501' using message='Higher or equal administrator requires independent review';end if;
   perform 1 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id where q.report_ref=c.target_ref and q.release_url=c.target_release_url and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version and q.status in ('planned','translating','testing','completed','published') for share of q,p;
   if c.target_release_url is null or not found then raise sqlstate 'PT409' using message='Original link no longer current';end if;
   dest:=slf_internal.link_canonical(c.target_release_url);
   if dest is null then raise sqlstate 'PT400' using message='Invalid link';end if;
   select to_jsonb(t) into prior from slf_internal.link_scope_rules t where t.domain=slf_internal.link_host(dest) and t.scope='exact' and t.target=dest;
   insert into slf_internal.link_scope_rules(domain,scope,target,state) values(slf_internal.link_host(dest),'exact',dest,'blocked')
   on conflict(domain,scope,target) do update set state='blocked',shape='prefix';
   insert into slf_internal.admin_audit(actor_github_id,action,target,reason,before_data,after_data) values(g,'emergency_block',dest,r,prior,jsonb_build_object('state','blocked','case_id',p_case));
 end if;
 update slf_internal.report_cases set state=case when p_action='dismiss' then 'dismissed' else 'resolved' end,reviewed_at=now(),reviewed_by=g,review_reason=r where case_id=p_case;
 insert into slf_internal.admin_audit(actor_github_id,action,target,reason,before_data,after_data) values(g,'case_'||p_action,p_case::text,r,jsonb_build_object('state','pending'),jsonb_build_object('state',case when p_action='dismiss' then 'dismissed' else 'resolved' end));
 return jsonb_build_object('ok',true);
end;
$$;
-- Unknown domain counts only, never a candidate address or private identity.
create function public.slf_admin_unknown(p_offset integer default 0) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);
begin
 if p_offset is null or p_offset not between 0 and 10000 then raise sqlstate 'PT400' using message='Invalid page';end if;
 return coalesce((select jsonb_agg(to_jsonb(t)) from (
 select slf_internal.link_host(q.release_url) domain,count(*) registrations,count(distinct q.owner_id) users
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url)='pending' and slf_internal.link_host(q.release_url) is not null
 group by 1 order by count(*) desc,1 offset p_offset limit 50)t),'[]'::jsonb);
end;
$$;
create function public.slf_admin_rules(p_offset integer default 0) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin']);
begin
 if p_offset is null or p_offset not between 0 and 10000 then raise sqlstate 'PT400' using message='Invalid page';end if;
 return coalesce((select jsonb_agg(to_jsonb(t)) from (select * from (
 select domain,'domain'::text scope,domain target,'prefix'::text shape,state from slf_internal.link_domain_rules
 union all select domain,scope,target,shape,state from slf_internal.link_scope_rules
 ) s order by domain,scope,target offset p_offset limit 100)t),'[]'::jsonb);
end;
$$;
create function slf_internal.admin_rule_validate(p_domain text,p_scope text,p_target text,p_shape text,p_state text) returns void
language plpgsql stable security invoker set search_path='' as $$
begin
 if p_domain is null or slf_internal.link_host('https://'||p_domain) is distinct from p_domain or p_scope is null or p_scope not in ('domain','path','exact')
 or p_target is null or p_shape is null or p_shape not in ('prefix','bilibili_video') or p_state is null or p_state not in ('allow','risk','blocked','remove')
 or (p_scope='domain' and (p_target<>p_domain or p_shape<>'prefix'))
 or (p_scope='exact' and (p_shape<>'prefix' or slf_internal.link_canonical(p_target) is distinct from p_target or slf_internal.link_host(p_target) is distinct from p_domain))
 or (p_scope='path' and (p_target !~ '^/[A-Za-z0-9_/-]+/$' or p_target like '%//%' or (p_shape='bilibili_video' and (p_domain<>'www.bilibili.com' or p_target<>'/video/'))))
 then raise sqlstate 'PT400' using message='Invalid link rule';end if;
end;
$$;
revoke all on function slf_internal.admin_rule_validate(text,text,text,text,text) from public,anon,authenticated;
create function public.slf_admin_rule_preview(p_domain text,p_scope text,p_target text,p_shape text,p_state text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin']);
begin
 perform slf_internal.admin_rule_validate(p_domain,p_scope,p_target,p_shape,p_state);
 return jsonb_build_object('candidate_count',(select count(*) from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_host(q.release_url)=p_domain and (p_scope='domain'
 or (p_scope='exact' and rtrim(lower(slf_internal.link_path(q.release_url)),'/')=rtrim(lower(slf_internal.link_path(p_target)),'/'))
 or (p_scope='path' and lower(left(slf_internal.link_path(q.release_url),length(p_target)))=lower(p_target)))));
end;
$$;
create function public.slf_admin_rule_set(p_domain text,p_scope text,p_target text,p_shape text,p_state text,p_reason text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin']); r text:=slf_internal.admin_reason(p_reason); b jsonb;
begin
 perform slf_internal.admin_rule_validate(p_domain,p_scope,p_target,p_shape,p_state);
 if p_scope='domain' then
 select to_jsonb(t) into b from slf_internal.link_domain_rules t where domain=p_domain;
 if p_state='remove' then delete from slf_internal.link_domain_rules where domain=p_domain;
 else insert into slf_internal.link_domain_rules(domain,state) values(p_domain,p_state) on conflict(domain) do update set state=excluded.state;end if;
 else
 select to_jsonb(t) into b from slf_internal.link_scope_rules t where domain=p_domain and scope=p_scope and target=p_target;
 if p_state='remove' then delete from slf_internal.link_scope_rules where domain=p_domain and scope=p_scope and target=p_target;
 else insert into slf_internal.link_scope_rules(domain,scope,target,shape,state) values(p_domain,p_scope,p_target,p_shape,p_state) on conflict(domain,scope,target) do update set shape=excluded.shape,state=excluded.state;end if;
 end if;
 insert into slf_internal.admin_audit(actor_github_id,action,target,reason,before_data,after_data) values(g,'rule_'||p_state,p_target,r,b,jsonb_build_object('scope',p_scope,'domain',p_domain,'shape',p_shape,'state',p_state));
 return jsonb_build_object('ok',true);
end;
$$;
create function public.slf_admin_roles() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin']);
begin return coalesce((select jsonb_agg(to_jsonb(t) order by github_id) from slf_internal.admin_roles t),'[]'::jsonb);end;
$$;
create function public.slf_admin_role_set(p_github_id text,p_role text,p_reason text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin']);r text:=slf_internal.admin_reason(p_reason); old_role text;
begin
 if p_github_id is null or p_github_id !~ '^[1-9][0-9]{0,19}$' or p_role is null or p_role not in ('superadmin','admin','reviewer','remove') then raise sqlstate 'PT400' using message='Invalid role request';end if;
 if p_github_id=g then raise sqlstate '42501' using message='Cannot change own role';end if;
 select role into old_role from slf_internal.admin_roles where github_id=p_github_id;
 if old_role='superadmin' and p_role<>'superadmin' and (select count(*) from slf_internal.admin_roles where role='superadmin')<=1 then raise sqlstate 'PT409' using message='Last superadministrator';end if;
 if p_role='remove' then delete from slf_internal.admin_roles where github_id=p_github_id;
 else
 if not exists(select 1 from auth.identities where provider='github' and provider_id=p_github_id) then raise sqlstate 'PT404' using message='GitHub account must sign in first';end if;
 insert into slf_internal.admin_roles(github_id,role) values(p_github_id,p_role) on conflict(github_id) do update set role=excluded.role,updated_at=now();
 end if;
 insert into slf_internal.admin_audit(actor_github_id,action,target,reason,before_data,after_data) values(g,'role_set',p_github_id,r,jsonb_build_object('role',old_role),jsonb_build_object('role',p_role));
 return jsonb_build_object('ok',true);
end;
$$;
create function public.slf_admin_audit(p_offset integer default 0) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin']);
begin
 if p_offset is null or p_offset not between 0 and 10000 then raise sqlstate 'PT400' using message='Invalid page';end if;
 return coalesce((select jsonb_agg(to_jsonb(t)) from (select * from slf_internal.admin_audit order by id desc offset p_offset limit 50)t),'[]'::jsonb);
end;
$$;
-- All RPCs deny unauthenticated invocation; each performs an independent RBAC check.
revoke all on function public.slf_admin_me() from public,anon,authenticated;
grant execute on function public.slf_admin_me() to authenticated;
revoke all on function public.slf_admin_overview() from public,anon,authenticated;
grant execute on function public.slf_admin_overview() to authenticated;
revoke all on function public.slf_admin_cases(text,integer) from public,anon,authenticated;
grant execute on function public.slf_admin_cases(text,integer) to authenticated;
revoke all on function public.slf_admin_case_detail(uuid) from public,anon,authenticated;
grant execute on function public.slf_admin_case_detail(uuid) to authenticated;
revoke all on function public.slf_admin_case_review(uuid,text,text) from public,anon,authenticated;
grant execute on function public.slf_admin_case_review(uuid,text,text) to authenticated;
revoke all on function public.slf_admin_unknown(integer) from public,anon,authenticated;
grant execute on function public.slf_admin_unknown(integer) to authenticated;
revoke all on function public.slf_admin_rules(integer) from public,anon,authenticated;
grant execute on function public.slf_admin_rules(integer) to authenticated;
revoke all on function public.slf_admin_rule_preview(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.slf_admin_rule_preview(text,text,text,text,text) to authenticated;
revoke all on function public.slf_admin_rule_set(text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.slf_admin_rule_set(text,text,text,text,text,text) to authenticated;
revoke all on function public.slf_admin_roles() from public,anon,authenticated;
grant execute on function public.slf_admin_roles() to authenticated;
revoke all on function public.slf_admin_role_set(text,text,text) from public,anon,authenticated;
grant execute on function public.slf_admin_role_set(text,text,text) to authenticated;
revoke all on function public.slf_admin_audit(integer) from public,anon,authenticated;
grant execute on function public.slf_admin_audit(integer) to authenticated;
notify pgrst,'reload schema';
commit;
