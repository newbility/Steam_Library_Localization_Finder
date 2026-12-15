-- Preview 3: private report cases and structured public link summaries.
begin;

-- A report reference identifies the meaningful public registration version.
-- Routine confirmations do not rotate it; content/visibility changes do.
alter table public.slf_community_projects add column report_ref uuid not null default gen_random_uuid();
create unique index slf_report_ref_unique on public.slf_community_projects(report_ref);
create function slf_internal.rotate_report_ref() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if row(new.status,new.visibility,new.public_name,new.release_url,new.consent_version)
 is distinct from row(old.status,old.visibility,old.public_name,old.release_url,old.consent_version)
 then new.report_ref:=gen_random_uuid(); else new.report_ref:=old.report_ref; end if;
 return new;
end;
$$;
revoke all on function slf_internal.rotate_report_ref() from public,anon,authenticated;
create trigger slf_z_rotate_report_ref before update on public.slf_community_projects for each row execute function slf_internal.rotate_report_ref();

-- Private evidence is frozen at submission. No live project foreign key:
-- withdrawal/deletion does not delete an existing case. No public report counts.
create table slf_internal.report_cases (
 case_id uuid primary key default gen_random_uuid(),
 target_ref uuid not null unique,
 target_project_id uuid not null,
 target_owner_id uuid not null,
 appid bigint not null,
 language text not null check(language in ('zh-CN','zh-TW')),
 target_status text not null,
 target_public_name text,
 target_release_url text,
 created_at timestamptz not null default now(),
 last_report_at timestamptz not null default now(),
 priority integer not null check(priority in (1,2,3)),
 state text not null default 'pending' check(state in ('pending','resolved','dismissed'))
);
create table slf_internal.report_entries (
 report_id uuid primary key default gen_random_uuid(),
 case_id uuid not null references slf_internal.report_cases(case_id) on delete cascade,
 reporter_id uuid not null references auth.users(id) on delete cascade,
 reason text not null check(reason in ('malware','phishing','impersonation','broken','false_progress','advertising','violation','other')),
 description text not null check(char_length(description)<=1000),
 created_at timestamptz not null default now(),
 unique(case_id,reporter_id)
);
create index slf_report_day on slf_internal.report_entries(reporter_id,created_at);
create index slf_report_queue on slf_internal.report_cases(state,priority desc,last_report_at);
alter table slf_internal.report_cases enable row level security;
alter table slf_internal.report_entries enable row level security;
revoke all on slf_internal.report_cases,slf_internal.report_entries from public,anon,authenticated;

create function public.slf_report_submit(p_ref uuid,p_reason text,p_description text default '')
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
 where p.report_ref=p_ref and p.visibility and s.sharing_enabled and p.consent_version>0 and p.consent_version=s.consent_version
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
revoke all on function public.slf_report_submit(uuid,text,text) from public,anon,authenticated;
grant execute on function public.slf_report_submit(uuid,text,text) to authenticated;

-- Platform metadata is independent from domain authorization. No new domains allowed.
create table slf_internal.platform_dictionary(
 domain text primary key,
 platform text not null check(char_length(platform) between 1 and 50)
);
alter table slf_internal.platform_dictionary enable row level security;
revoke all on slf_internal.platform_dictionary from public,anon,authenticated;
insert into slf_internal.platform_dictionary(domain,platform) values
 ('github.com','GitHub'),('gitlab.com','GitLab'),('keylol.com','其乐论坛'),('steamcommunity.com','Steam 社区'),
 ('nexusmods.com','Nexus Mods'),('www.nexusmods.com','Nexus Mods'),('itch.io','itch.io'),('www.itch.io','itch.io'),
 ('moddb.com','Mod DB'),('www.moddb.com','Mod DB'),('www.bilibili.com','哔哩哔哩'),
 ('pan.baidu.com','百度网盘'),('yun.baidu.com','百度网盘'),('pan.quark.cn','夸克网盘'),
 ('drive.google.com','Google Drive'),('docs.google.com','Google Docs'),('mega.nz','MEGA'),
 ('mediafire.com','MediaFire'),('www.mediafire.com','MediaFire'),('dropbox.com','Dropbox'),('www.dropbox.com','Dropbox'),
 ('onedrive.live.com','OneDrive'),('115.com','115网盘'),('123pan.com','123云盘'),('www.123pan.com','123云盘'),
 ('alipan.com','阿里云盘'),('www.alipan.com','阿里云盘'),('aliyundrive.com','阿里云盘'),('www.aliyundrive.com','阿里云盘'),
 ('ctfile.com','城通网盘'),('lanzou.com','蓝奏云'),('lanzoux.com','蓝奏云'),
 ('moyu.moe','Moyu'),('www.moyu.moe','Moyu'),('kaguraserver.com','KaguraServer'),('patch.moe','Patch.moe');
create trigger slf_catalog_platform_changed after insert or update or delete or truncate on slf_internal.platform_dictionary for each statement execute function slf_internal.catalog_changed();

-- Preserve Preview 2's classifier as the first gate; only recognize narrow,
-- query-free page shapes or exact single-purpose numeric query formats.
alter function slf_internal.link_kind(text) rename to link_kind_v2_base;
create function slf_internal.link_kind(u text) returns text
language plpgsql immutable security invoker set search_path='' as $$
declare k text:=slf_internal.link_kind_v2_base(u); h text:=slf_internal.link_host(u); p text:=slf_internal.link_path(u); q text:=split_part(split_part(u,'#',1),'?',2);
begin
 if k<>'unknown' or h is null or p ~ '[%;]' or p ~ '(^|/)\.{1,2}(/|$)' or p like '%//%' then return k;end if;
 if h='steamcommunity.com' and p in ('/sharedfiles/filedetails/','/sharedfiles/filedetails') and q ~ '^id=[0-9]{1,20}$' then return 'page';end if;
 if h='keylol.com' and p='/forum.php' and q ~ '^mod=viewthread&tid=[0-9]{1,12}$' then return 'page';end if;
 if strpos(split_part(u,'#',1),'?')>0 then return k;end if;
 if (h='gitlab.com' and p ~ '^/[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+(/-/releases(/[A-Za-z0-9_.-]+)?)?/?$')
 or (h='keylol.com' and p ~ '^/thread-[0-9]+-[0-9]+-[0-9]+\.html$')
 or (h='steamcommunity.com' and p ~ '^/app/[0-9]+/(discussions/[0-9]+/[0-9]+|guides)/?$')
 or (h in ('nexusmods.com','www.nexusmods.com') and p ~ '^/[A-Za-z0-9_-]+/mods/[0-9]+/?$')
 or (h in ('moddb.com','www.moddb.com') and p ~ '^/(mods|games)/[A-Za-z0-9_-]+/?$') then return 'page';end if;
 return k;
end;
$$;
revoke all on function slf_internal.link_kind(text) from public,anon,authenticated;

-- Structured fields are bounded and derived from the full URL before truncation.
-- Share secrets, query strings, arbitrary file names and fragments are not exposed.
create function slf_internal.link_display(u text) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare h text:=slf_internal.link_host(u); p text:=slf_internal.link_path(u); k text:=slf_internal.link_kind(u);
 nm text; base text; m text[]; subject text; ver text; ext text; typ text;
begin
 if slf_internal.link_state(u) not in ('allow','risk') then return null;end if;
 select platform into nm from slf_internal.platform_dictionary where domain=h;
 select state into base from slf_internal.link_domain_rules where domain=h;
 typ:=case when k='download' then 'download' when k='share' then 'share' when k='page' then 'page' else 'unknown' end;
 if h in ('github.com','gitlab.com') then
   m:=regexp_match(p,'^/([A-Za-z0-9_-]+)/([A-Za-z0-9_.-]+)(/|$)');
   if m is not null then subject:=m[1]||'/'||m[2];end if;
   if h='github.com' then
     ver:=substring(p from '^/[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+/releases/(?:download|tag)/([A-Za-z0-9_.-]+)(?:/|$)');
     if k='page' and p ~ '/releases(/|$)' then typ:='release';elsif k='page' then typ:='repository';end if;
   else
     ver:=substring(p from '^/[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+/-/releases/([A-Za-z0-9_.-]+)(?:/|$)');
     if k='page' and p ~ '/-/releases(/|$)' then typ:='release';elsif k='page' then typ:='repository';end if;
   end if;
 elsif h='www.bilibili.com' and k='page' then subject:=substring(p from '^/video/((?:BV[0-9A-Za-z]{10}|av[0-9]+))');typ:='video';
 elsif h='keylol.com' and k='page' then subject:=coalesce(substring(p from '^/thread-([0-9]+)-'),substring(split_part(u,'#',1) from '[?&]tid=([0-9]+)'));typ:='thread';
 elsif h='steamcommunity.com' and k='page' then subject:=coalesce(substring(split_part(u,'#',1) from '[?&]id=([0-9]+)'),substring(p from '/discussions/[0-9]+/([0-9]+)$'));typ:='steam';
 elsif h in ('nexusmods.com','www.nexusmods.com') and k='page' then subject:=substring(p from '^/([A-Za-z0-9_-]+/mods/[0-9]+)');typ:='mod';
 elsif h in ('moddb.com','www.moddb.com') and k='page' then subject:=substring(p from '^/((?:mods|games)/[A-Za-z0-9_-]+)');typ:='mod';
 end if;
 if k='download' then ext:=upper(substring(p from '\.([A-Za-z0-9]{1,8})$'));if ext not in ('ZIP','7Z','RAR','TAR','GZ','EXE','MSI','DLL','BAT','CMD','PS1','APK','SCR','COM','ISO','BIN','JAR','VBS','JS','SH') then ext:=null;end if;end if;
 return jsonb_build_object('platform',coalesce(nm,h),'domain_policy',coalesce(base,'scoped'),'type',typ,
 'subject',case when char_length(subject)>160 then left(subject,157)||'…' else subject end,
 'version',case when char_length(ver)>64 then left(ver,61)||'…' else ver end,'extension',ext);
end;
$$;
revoke all on function slf_internal.link_display(text) from public,anon,authenticated;

create function slf_internal.catalog_link_details_v3(p_appid bigint,p_language text,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$
 with gen as (select version::text as v from slf_internal.catalog_generation where id),
 page as (
 select q.language,q.status,q.public_name,q.release_url,q.link_ref,q.report_ref,q.confirmed_at,slf_internal.link_state(q.release_url) as link_state
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.appid=p_appid and (p_language is null or q.language=p_language)
 and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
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
revoke all on function slf_internal.catalog_link_details_v3(bigint,text,integer) from public,anon,authenticated;
create function public.slf_catalog_link_details_v3(p_appid bigint,p_language text default null,p_offset integer default 0,p_version text default null) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_appid is null or p_appid<1 or p_appid>4294967295 or (p_language is not null and p_language not in ('zh-CN','zh-TW')) or p_offset is null or p_offset<0 or p_offset>10000 or (p_version is not null and p_version !~ '^[0-9]{1,20}$') or (p_offset>0 and p_version is null) then raise sqlstate 'PT400' using message='Invalid detail request';end if;
 perform slf_internal.catalog_quota();
 v:=slf_internal.catalog_link_details_v3(p_appid,p_language,p_offset);
 if p_version is not null and v->>'version' is distinct from p_version then raise sqlstate 'PT409' using message='Catalog version changed';end if;return v;
end;
$$;
revoke all on function public.slf_catalog_link_details_v3(bigint,text,integer,text) from public,anon,authenticated;
grant execute on function public.slf_catalog_link_details_v3(bigint,text,integer,text) to anon,authenticated;
update slf_internal.catalog_generation set version=version+1 where id;
notify pgrst,'reload schema';
commit;
