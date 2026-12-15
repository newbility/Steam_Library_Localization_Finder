-- Preview 6: anti-squatting. No cron, no deletion of registrations/private data.
begin;
alter table public.slf_community_projects
 add column progress_confirmed_at timestamptz,
 add column progress_due_at timestamptz;
create function slf_internal.progress_days(s text) returns integer
language sql immutable security invoker set search_path='' as $$
 select case s when 'planned' then 30 when 'translating' then 90 when 'testing' then 90 when 'completed' then 180 else null end
$$;
-- Existing consented rows get a full fresh window on deployment. Historical
-- confirmations were also written by automatic sync; do not treat them as proof.
update public.slf_community_projects set progress_confirmed_at=statement_timestamp(),
 progress_due_at=statement_timestamp()+make_interval(days=>slf_internal.progress_days(status))
 where visibility;
create index slf_progress_due on public.slf_community_projects(progress_due_at) where visibility and progress_due_at is not null;
create function slf_internal.progress_live(q public.slf_community_projects) returns boolean
language sql stable security invoker set search_path='' as $$
 select q.visibility and (q.progress_due_at is null or q.progress_due_at>statement_timestamp()-interval '7 days')
$$;
create function slf_internal.progress_state(q public.slf_community_projects) returns text
language sql stable security invoker set search_path='' as $$
 select case when not q.visibility then 'hidden'
 when q.progress_due_at is null then 'long_term'
 when q.progress_due_at<=statement_timestamp()-interval '7 days' then 'suspended'
 when q.progress_due_at<=statement_timestamp() then 'due'
 when q.progress_due_at<=statement_timestamp()+interval '7 days' then 'soon' else 'current' end
$$;
-- Only initial publication or an explicit progress-confirm RPC can extend.
-- Old clients and automatic writes still change permitted status, but a shorter
-- status window may only shorten the existing deadline. A published status
-- reached by automatic sync does not turn a finite lease into a perpetual one.
create function slf_internal.guard_progress_clock() returns trigger
language plpgsql security invoker set search_path='' as $$
declare days integer:=slf_internal.progress_days(new.status); next_due timestamptz;
begin
 if tg_op='INSERT' then
   if new.visibility then
     new.progress_confirmed_at:=coalesce(new.progress_confirmed_at,statement_timestamp());
     new.progress_due_at:=new.progress_confirmed_at+make_interval(days=>days);
     new.confirmed_at:=new.progress_confirmed_at;
   end if;
 elsif new.visibility then
   if old.progress_confirmed_at is null or new.progress_confirmed_at is distinct from old.progress_confirmed_at then
     new.progress_confirmed_at:=coalesce(new.progress_confirmed_at,statement_timestamp());
     new.progress_due_at:=new.progress_confirmed_at+make_interval(days=>days);
     new.confirmed_at:=new.progress_confirmed_at;
   else
     new.progress_confirmed_at:=old.progress_confirmed_at;
     next_due:=old.progress_confirmed_at+make_interval(days=>days);
     new.progress_due_at:=least(old.progress_due_at,next_due);
     new.confirmed_at:=old.confirmed_at;
   end if;
 else
   new.progress_confirmed_at:=old.progress_confirmed_at;
   new.progress_due_at:=old.progress_due_at;
   new.confirmed_at:=old.confirmed_at;
 end if;
 return new;
end;
$$;
create trigger slf_a_progress_clock before insert or update on public.slf_community_projects for each row execute function slf_internal.guard_progress_clock();
-- AFTER row sees actual UPSERT result. Existing >50 legacy users are not
-- mass suspended; they may maintain active games but cannot add new ones.
create function slf_internal.guard_progress_capacity() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if not slf_internal.progress_live(new) or new.status not in ('planned','translating','testing') then return new;end if;
 if tg_op='UPDATE' and slf_internal.progress_live(old) and old.status in ('planned','translating','testing') then return new;end if;
 if exists(select 1 from public.slf_community_projects q where q.owner_id=new.owner_id and q.appid=new.appid and q.project_id<>new.project_id and slf_internal.progress_live(q) and q.status in ('planned','translating','testing')) then return new;end if;
 if (select count(distinct q.appid) from public.slf_community_projects q where q.owner_id=new.owner_id and q.appid<>new.appid and slf_internal.progress_live(q) and q.status in ('planned','translating','testing'))>=50 then
   raise sqlstate 'PT409' using message='Active community game limit reached';
 end if;
 return new;
end;
$$;
create trigger slf_progress_capacity after insert or update on public.slf_community_projects for each row execute function slf_internal.guard_progress_capacity();
-- A new opaque numeric generation also changes when a lease crosses the
-- grace boundary without a write. 64-bit hash is a cache token, not authority.
-- All individual resolvers independently check actual publication eligibility.
create function slf_internal.progress_catalog_version() returns text
language sql stable security invoker set search_path='' as $$
 select (('x'||substr(md5(g.version::text||':'||(select count(*) from public.slf_community_projects q where q.visibility and q.progress_due_at is not null and q.progress_due_at<=statement_timestamp()-interval '7 days')::text),1,16))::bit(64)::bigint::numeric+9223372036854775808::numeric)::text
 from slf_internal.catalog_generation g where g.id
$$;
-- Renewed suspended registrations receive fresh opaque references.
create or replace function slf_internal.rotate_link_ref() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.release_url is distinct from old.release_url or new.visibility is distinct from old.visibility or (not slf_internal.progress_live(old) and slf_internal.progress_live(new)) then new.link_ref:=gen_random_uuid();
 else new.link_ref:=old.link_ref;end if;return new;
end;
$$;
create or replace function slf_internal.rotate_report_ref() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if row(new.status,new.visibility,new.public_name,new.release_url,new.consent_version)
 is distinct from row(old.status,old.visibility,old.public_name,old.release_url,old.consent_version) or (not slf_internal.progress_live(old) and slf_internal.progress_live(new))
 then new.report_ref:=gen_random_uuid(); else new.report_ref:=old.report_ref; end if;
 return new;
end;
$$;
create or replace function slf_internal.community_index_unlimited(p_after_appid bigint default 0,p_limit integer default 100)
returns table(appid bigint,language text,planned bigint,translating bigint,testing bigint,completed bigint,published bigint)
language sql stable security definer set search_path='' as $$
 with chosen as (
   select distinct p.appid from public.slf_community_projects p
   join public.slf_profiles u on u.user_id=p.owner_id
   where slf_internal.progress_live(p) and u.sharing_enabled and p.consent_version>0 and p.consent_version=u.consent_version
     and p.appid>greatest(coalesce(p_after_appid,0),0)
     and p.status in ('planned','translating','testing','completed','published')
   order by p.appid limit least(greatest(coalesce(p_limit,100),1),200)
 )
 select p.appid,p.language,
   count(*) filter(where p.status='planned'),count(*) filter(where p.status='translating'),
   count(*) filter(where p.status='testing'),count(*) filter(where p.status='completed'),
   count(*) filter(where p.status='published')
 from public.slf_community_projects p join chosen c on c.appid=p.appid
 join public.slf_profiles u on u.user_id=p.owner_id
 where slf_internal.progress_live(p) and u.sharing_enabled and p.consent_version>0 and p.consent_version=u.consent_version
   and p.status in ('planned','translating','testing','completed','published')
 group by p.appid,p.language order by p.appid,p.language;
$$;
create or replace function slf_internal.catalog_page(p_after bigint,p_version text)
returns jsonb language sql stable security invoker set search_path='' as $$
 with gen as (select slf_internal.progress_catalog_version() as v),
 chosen as (
 select i.* from gen cross join lateral slf_internal.community_index_unlimited(p_after,200) i
 where not (p_after=0 and p_version is not distinct from gen.v)
 and (p_after=0 or p_version=gen.v)
 )
 select jsonb_build_object('version',gen.v,'unchanged',p_after=0 and p_version is not distinct from gen.v,
 'more',(select count(distinct appid)=200 from chosen),
 'rows',coalesce((select jsonb_agg(to_jsonb(c) order by c.appid,c.language) from chosen c),'[]'::jsonb))
 from gen;
$$;
create or replace function slf_internal.catalog_details(p_appid bigint,p_language text,p_offset integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 with gen as (select slf_internal.progress_catalog_version() as v),
 page as (
 select q.language,q.status,q.public_name,(q.release_url is not null) as has_link,q.confirmed_at
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.appid=p_appid and (p_language is null or q.language=p_language)
 and slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published')
 order by q.language,q.status,q.project_id offset p_offset limit 101
 )
 select jsonb_build_object('version',gen.v,'more',(select count(*)>100 from page),
 'rows',coalesce((select jsonb_agg(to_jsonb(t)) from (select * from page limit 100)t),'[]'::jsonb))
 from gen;
$$;
create or replace function slf_internal.catalog_link_details(p_appid bigint,p_language text,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$
 with gen as (select slf_internal.progress_catalog_version() as v),
 page as (
 select q.language,q.status,q.public_name,q.release_url,q.link_ref,q.confirmed_at,slf_internal.link_state(q.release_url) as link_state
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.appid=p_appid and (p_language is null or q.language=p_language)
 and slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published')
 order by q.language,q.status,q.project_id offset p_offset limit 101
 ), projected as (
 select language,status,public_name,release_url is not null as has_link,confirmed_at,link_state,
 case when link_state in ('allow','risk') then slf_internal.link_host(release_url) else null end as link_domain,
 case when link_state in ('allow','risk') then link_ref else null end as link_ref
 from page limit 100
 )
 select jsonb_build_object('version',gen.v,'more',(select count(*)>100 from page),
 'rows',coalesce((select jsonb_agg(to_jsonb(t)) from projected t),'[]'::jsonb)) from gen;
$$;
create or replace function slf_internal.catalog_link_details_v2(p_appid bigint,p_language text,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$
 with gen as (select slf_internal.progress_catalog_version() as v),
 page as (
 select q.language,q.status,q.public_name,q.release_url,q.link_ref,q.confirmed_at,slf_internal.link_state(q.release_url) as link_state
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.appid=p_appid and (p_language is null or q.language=p_language)
 and slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published')
 order by q.language,q.status,q.project_id offset p_offset limit 101
 ), projected as (
 select language,status,public_name,release_url is not null as has_link,confirmed_at,link_state,
 case when link_state in ('allow','risk') then slf_internal.link_host(release_url) else null end as link_domain,
 case when link_state in ('allow','risk') then link_ref else null end as link_ref,
 case when link_state in ('allow','risk') then slf_internal.link_kind(release_url) else null end as link_kind,
 case when link_state in ('allow','risk') then slf_internal.link_summary(release_url) else null end as link_summary,
 case when link_state in ('allow','risk') then slf_internal.github_release_page(release_url) is not null else false end as has_release_page
 from page limit 100
 )
 select jsonb_build_object('version',gen.v,'more',(select count(*)>100 from page),
 'rows',coalesce((select jsonb_agg(to_jsonb(t)) from projected t),'[]'::jsonb)) from gen;
$$;
create or replace function slf_internal.catalog_link_details_v3(p_appid bigint,p_language text,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$
 with gen as (select slf_internal.progress_catalog_version() as v),
 page as (
 select q.language,q.status,q.public_name,q.release_url,q.link_ref,q.report_ref,q.confirmed_at,slf_internal.link_state(q.release_url) as link_state
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.appid=p_appid and (p_language is null or q.language=p_language)
 and slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published')
 order by q.language,q.status,q.project_id offset p_offset limit 101
 ), projected as (
 select language,status,public_name,release_url is not null as has_link,confirmed_at,link_state,report_ref,
 case when link_state in ('allow','risk') then slf_internal.link_host(release_url) else null end as link_domain,
 case when link_state in ('allow','risk') then link_ref else null end as link_ref,
 case when link_state in ('allow','risk') then slf_internal.link_kind(release_url) else null end as link_kind,
 case when link_state in ('allow','risk') then '查看完整地址' else null end as link_summary,
 case when link_state in ('allow','risk') then slf_internal.github_release_page(release_url) is not null else false end as has_release_page,
 case when link_state in ('allow','risk') then slf_internal.link_display(release_url) else null end as link_display
 from page limit 100
 )
 select jsonb_build_object('version',gen.v,'more',(select count(*)>100 from page),
 'rows',coalesce((select jsonb_agg(to_jsonb(t)) from projected t),'[]'::jsonb)) from gen;
$$;
create or replace function slf_internal.resolve_public_link(p_ref uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('state',slf_internal.link_state(q.release_url),'domain',slf_internal.link_host(q.release_url),'url',q.release_url)
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url) in ('allow','risk')
 and slf_internal.link_kind(q.release_url) not in ('download','unknown');
$$;
create or replace function public.slf_catalog_open_link_v2(p_ref uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_ref is null then raise sqlstate 'PT400' using message='Invalid link reference';end if;
 perform slf_internal.catalog_quota();
 select jsonb_build_object('state',slf_internal.link_state(q.release_url),'domain',slf_internal.link_host(q.release_url),'url',q.release_url,
 'kind',slf_internal.link_kind(q.release_url))
 into v from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url) in ('allow','risk');
 if v is null then raise sqlstate 'PT404' using message='Link is not currently available';end if;return v;
end;
$$;
create or replace function public.slf_catalog_release_page_v2(p_ref uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare dest text;
begin
 if p_ref is null then raise sqlstate 'PT400' using message='Invalid link reference';end if;
 perform slf_internal.catalog_quota();
 select slf_internal.github_release_page(q.release_url) into dest
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published');
 if dest is null then raise sqlstate 'PT404' using message='Release page is not currently available';end if;
 return jsonb_build_object('state',slf_internal.link_state(dest),'domain','github.com','kind','page','url',dest);
end;
$$;
create or replace function slf_internal.report_submit_base(p_ref uuid,p_reason text,p_description text default '')
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid(); q public.slf_community_projects%rowtype;
 c uuid; pr integer; d text:=btrim(replace(replace(coalesce(p_description,''),chr(13)||chr(10),chr(10)),chr(13),chr(10))); rid uuid;
begin
 if p_ref is null or p_reason is null or p_reason not in ('malware','phishing','impersonation','broken','false_progress','advertising','violation','other')
 or char_length(d)>1000 or octet_length(d)>4000 or replace(d,chr(10),'') ~ '[[:cntrl:]]' then
 raise sqlstate 'PT400' using message='Invalid report fields';end if;
 if p_reason='other' and d='' then raise sqlstate 'PT400' using message='Description required';end if;
 -- Serialize per reporter, including concurrent submissions; daily quota uses UTC.
 perform pg_advisory_xact_lock(hashtextextended('report:'||u::text,0));
 perform slf_internal.consume_quota('report:global',60);
 if (select count(*) from slf_internal.report_entries where reporter_id=u and created_at>=date_trunc('day',statement_timestamp(),'UTC'))>=10
 then raise sqlstate 'PT429' using message='Daily report limit reached';end if;
 -- Lock target/profile rows so withdrawal or changes cannot race acceptance.
 select p.* into q from public.slf_community_projects p join public.slf_profiles s on s.user_id=p.owner_id
 where p.report_ref=p_ref and slf_internal.progress_live(p) and s.sharing_enabled and p.consent_version>0 and p.consent_version=s.consent_version
 and p.status in ('planned','translating','testing','completed','published') for share of p,s;
 if not found then raise sqlstate 'PT404' using message='Report target unavailable';end if;
 if q.owner_id=u then raise sqlstate 'PT400' using message='Cannot report own registration';end if;
 pr:=case when p_reason in ('malware','phishing') then 3 when p_reason in ('impersonation','violation') then 2 else 1 end;
 insert into slf_internal.report_cases as a(target_ref,target_project_id,target_owner_id,appid,language,target_status,target_public_name,target_release_url,priority)
 values(p_ref,q.project_id,q.owner_id,q.appid,q.language,q.status,q.public_name,case when slf_internal.link_state(q.release_url) in ('allow','risk') then q.release_url else null end,pr)
 on conflict(target_ref) do update set priority=greatest(a.priority,excluded.priority),last_report_at=now()
 where a.state='pending' returning case_id into c;
 if c is null then raise sqlstate 'PT409' using message='Report case already closed';end if;
 insert into slf_internal.report_entries(case_id,reporter_id,reason,description) values(c,u,p_reason,d)
 on conflict(case_id,reporter_id) do nothing returning report_id into rid;
 if rid is null then raise sqlstate 'PT409' using message='Already reported this registration version';end if;
 -- No owner UUID, evidence, case ID or other reporters returned.
 return jsonb_build_object('accepted',true);
end;
$$;
create or replace function public.slf_admin_case_detail(p_case uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);c slf_internal.report_cases%rowtype;
begin
 c:=slf_internal.admin_case(p_case);
 return jsonb_build_object('case',to_jsonb(c)-'target_owner_id'-'target_project_id'-'target_ref',
 'reports',coalesce((select jsonb_agg(jsonb_build_object('reason',e.reason,'description',e.description,'created_at',e.created_at) order by e.created_at) from slf_internal.report_entries e where e.case_id=p_case),'[]'::jsonb),
 'current_version',exists(select 1 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id where q.report_ref=c.target_ref and slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version));
end;
$$;
create or replace function public.slf_admin_case_review(p_case uuid,p_action text,p_reason text) returns jsonb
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
   perform 1 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id where q.report_ref=c.target_ref and q.release_url=c.target_release_url and slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version and q.status in ('planned','translating','testing','completed','published') for share of q,p;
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
create or replace function public.slf_admin_unknown(p_offset integer default 0) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);
begin
 if p_offset is null or p_offset not between 0 and 10000 then raise sqlstate 'PT400' using message='Invalid page';end if;
 return coalesce((select jsonb_agg(to_jsonb(t)) from (
 select slf_internal.link_host(q.release_url) domain,count(*) registrations,count(distinct q.owner_id) users
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url)='pending' and slf_internal.link_host(q.release_url) is not null
 group by 1 order by count(*) desc,1 offset p_offset limit 50)t),'[]'::jsonb);
end;
$$;
create or replace function public.slf_admin_rule_preview(p_domain text,p_scope text,p_target text,p_shape text,p_state text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin']);
begin
 perform slf_internal.admin_rule_validate(p_domain,p_scope,p_target,p_shape,p_state);
 return jsonb_build_object('candidate_count',(select count(*) from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_host(q.release_url)=p_domain and (p_scope='domain'
 or (p_scope='exact' and rtrim(lower(slf_internal.link_path(q.release_url)),'/')=rtrim(lower(slf_internal.link_path(p_target)),'/'))
 or (p_scope='path' and lower(left(slf_internal.link_path(q.release_url),length(p_target)))=lower(p_target)))));
end;
$$;
create or replace function public.slf_admin_overview() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g text:=slf_internal.admin_require(array['superadmin','admin','reviewer']);
begin
 return jsonb_build_object('high',(select count(*) from slf_internal.report_cases where state='pending' and priority=3),
 'normal',(select count(*) from slf_internal.report_cases where state='pending' and priority<3),
 'closed',(select count(*) from slf_internal.report_cases where state<>'pending'),
 'unknown_domains',(select count(distinct slf_internal.link_host(q.release_url)) from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id where slf_internal.progress_live(q) and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url)='pending'),
 'pending_appeals',(select count(*) from slf_internal.sanction_appeals a join slf_internal.sanctions s using(sanction_id) where a.state='pending' and a.github_id<>g and (not exists(select 1 from slf_internal.admin_roles where github_id=g and role='reviewer') or s.issued_by=g)
 and (s.case_id is null or not exists(select 1 from slf_internal.report_entries e where e.case_id=s.case_id and e.reporter_id=auth.uid()))));
end;
$$;
create or replace function slf_internal.sharing_snapshot(u uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('revision',coalesce(p.sharing_revision,0),'mode',coalesce(p.sharing_mode,'off'),
 'statuses',coalesce(p.auto_statuses,array['translating','testing','completed','published']::text[]),
 'link_policy',coalesce(p.link_policy,'none'),'identity',coalesce(p.identity_mode,'anonymous'),'nickname',coalesce(p.nickname,''),
 'projects',coalesce((select jsonb_agg(jsonb_build_object('appid',q.appid,'language',q.language,
 'status',q.status,'choice',q.share_choice,'visible',slf_internal.progress_live(q),'consented_visible',q.visibility,'progress_state',slf_internal.progress_state(q),'progress_confirmed_at',q.progress_confirmed_at,'progress_due_at',q.progress_due_at,'progress_suspend_at',q.progress_due_at+interval '7 days','release_url',q.release_url,'link_choice',q.link_choice,'public_name',q.public_name,'ever_public',q.ever_public)
 order by q.appid,q.language) from public.slf_community_projects q where q.owner_id=u),'[]'::jsonb))
 from (select u as id) x left join public.slf_profiles p on p.user_id=x.id;
$$;

-- Confirm only an existing, still-consented registration; no hidden/revoked
-- or sanctioned record can be restored by the confirmation RPC.
create function slf_internal.confirm_progress_rows(u uuid,p_entries jsonb) returns integer
language plpgsql volatile security invoker set search_path='' as $$
declare e jsonb; a bigint; l text; n integer:=0; q public.slf_community_projects%rowtype;
begin
 if p_entries is null or jsonb_typeof(p_entries)<>'array' or jsonb_array_length(p_entries)>200 or octet_length(p_entries::text)>160000 then raise sqlstate 'PT400' using message='Invalid progress confirmation';end if;
 for e in select value from jsonb_array_elements(p_entries) loop
  if jsonb_typeof(e)<>'object' or coalesce(e->>'appid','') !~ '^[1-9][0-9]{0,9}$' or coalesce(e->>'language','') not in ('zh-CN','zh-TW') then raise sqlstate 'PT400' using message='Invalid progress confirmation';end if;
  a:=(e->>'appid')::bigint;l:=e->>'language';
  select * into q from public.slf_community_projects where owner_id=u and appid=a and language=l and visibility for update;
  if not found then continue;end if;
  if not exists(select 1 from public.slf_profiles p where p.user_id=u and p.sharing_enabled and p.consent_version=q.consent_version and q.consent_version>0) then continue;end if;
  if not slf_internal.progress_live(q) and slf_internal.sanction_active(u,'registration') then raise sqlstate 'PT403' using message='New community registration restricted';end if;
  update public.slf_community_projects set progress_confirmed_at=clock_timestamp(),updated_at=now() where project_id=q.project_id;
  n:=n+1;
 end loop;
 return n;
end;
$$;
create function public.slf_progress_confirm(p_revision bigint,p_entries jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid(); rev bigint; n integer;
begin
 if p_entries is null or jsonb_typeof(p_entries)<>'array' then raise sqlstate 'PT400' using message='Invalid progress confirmation';end if;
 if jsonb_array_length(p_entries) not between 1 and 200 or octet_length(p_entries::text)>30000 then raise sqlstate 'PT400' using message='Invalid progress confirmation';end if;
 if exists(select 1 from jsonb_array_elements(p_entries) e where jsonb_typeof(e)<>'object' or (e-'appid'-'language')<>'{}'::jsonb or coalesce(e->>'appid','') !~ '^[1-9][0-9]{0,9}$' or coalesce(e->>'language','') not in ('zh-CN','zh-TW')) then raise sqlstate 'PT400' using message='Invalid progress confirmation';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 perform slf_internal.consume_quota('sharing-write:'||u::text,20);
 perform slf_internal.consume_quota('sharing-write:global',300);
 select sharing_revision into rev from public.slf_profiles where user_id=u for update;
 if not found or p_revision is distinct from rev then raise sqlstate 'PT409' using message='Sharing revision changed; review again';end if;
 n:=slf_internal.confirm_progress_rows(u,p_entries);
 if n=0 then raise sqlstate 'PT409' using message='No eligible community registration to confirm';end if;
 update public.slf_profiles set sharing_revision=rev+1 where user_id=u;
 return slf_internal.sharing_snapshot(u);
end;
$$;
-- New explicit write path. Legacy apply/auto remain callable, but cannot
-- renew existing leases. The validated, explicitly reviewed entries alone renew.
create function public.slf_sharing_apply_v2(p_revision bigint,p_settings jsonb default null,p_entries jsonb default '[]'::jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid();
begin
 perform public.slf_sharing_apply(p_revision,p_settings,p_entries);
 perform slf_internal.confirm_progress_rows(u,p_entries);
 return slf_internal.sharing_snapshot(u);
end;
$$;
-- Private, lightweight summary for the main window. No private library upload,
-- no notice write/read state change, no polling while logged out.
create function public.slf_my_notice_summary() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=slf_internal.sharing_uid();g text:=slf_internal.github_id_for(u);
begin
 perform slf_internal.consume_quota('governance-read:'||u::text,30);
 perform slf_internal.consume_quota('governance-read:global',600);
 return jsonb_build_object(
 'unread',(select count(*) from slf_internal.community_notices where github_id=g and read_at is null),
 'notices',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc,t.notice_id) from (
 select notice_id,kind,created_at from slf_internal.community_notices where github_id=g and read_at is null order by created_at desc,notice_id limit 20)t),'[]'::jsonb),
 'active_games',(select count(distinct q.appid) from public.slf_community_projects q where q.owner_id=u and slf_internal.progress_live(q) and q.status in ('planned','translating','testing')),
 'progress',coalesce((select jsonb_agg(to_jsonb(t) order by t.due_at,t.appid,t.language) from (
 select q.appid,q.language,q.status,slf_internal.progress_state(q) state,q.progress_due_at due_at,q.progress_due_at+interval '7 days' suspend_at
 from public.slf_community_projects q where q.owner_id=u and q.visibility and slf_internal.progress_state(q) in ('soon','due','suspended') order by q.progress_due_at,q.appid,q.language limit 1000)t),'[]'::jsonb));
end;
$$;
revoke all on function slf_internal.progress_days(text) from public,anon,authenticated;
revoke all on function slf_internal.progress_live(public.slf_community_projects) from public,anon,authenticated;
revoke all on function slf_internal.progress_state(public.slf_community_projects) from public,anon,authenticated;
revoke all on function slf_internal.guard_progress_clock() from public,anon,authenticated;
revoke all on function slf_internal.guard_progress_capacity() from public,anon,authenticated;
revoke all on function slf_internal.progress_catalog_version() from public,anon,authenticated;
revoke all on function slf_internal.confirm_progress_rows(uuid,jsonb) from public,anon,authenticated;
revoke all on function public.slf_progress_confirm(bigint,jsonb) from public,anon,authenticated;
grant execute on function public.slf_progress_confirm(bigint,jsonb) to authenticated;
revoke all on function public.slf_sharing_apply_v2(bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.slf_sharing_apply_v2(bigint,jsonb,jsonb) to authenticated;
revoke all on function public.slf_my_notice_summary() from public,anon,authenticated;
grant execute on function public.slf_my_notice_summary() to authenticated;
notify pgrst,'reload schema';
commit;
