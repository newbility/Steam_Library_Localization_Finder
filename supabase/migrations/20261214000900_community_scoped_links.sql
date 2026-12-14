-- Preview 2: scoped rules and public nickname hardening.
begin;
create function slf_internal.nickname_valid(n text) returns boolean
language sql immutable security invoker set search_path='' as $$
 select coalesce(char_length(n) between 1 and 30 and n=btrim(n)
   and normalize(n,NFKC) ~ '^[[:alnum:]_ -]+$'
   and n ~ '^[[:alnum:]_ -]+$'
   and lower(normalize(n,NFKC)) not in ('管理员','官方管理员','超级管理员','审核员','社区审核员','admin','administrator','moderator','superadmin','super admin'),false);
$$;
revoke all on function slf_internal.nickname_valid(text) from public,anon,authenticated;
create function slf_internal.validate_profile_nickname() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.identity_mode='nickname' and not slf_internal.nickname_valid(new.nickname) then
   if tg_op='INSERT' then raise sqlstate 'PT400' using message='Invalid public nickname'; end if;
   if new.nickname is distinct from old.nickname or new.identity_mode is distinct from old.identity_mode then
     raise sqlstate 'PT400' using message='Invalid public nickname';
   end if;
 end if;
 return new;
end;
$$;
revoke all on function slf_internal.validate_profile_nickname() from public,anon,authenticated;
create trigger slf_validate_nickname before insert or update on public.slf_profiles for each row execute function slf_internal.validate_profile_nickname();
create function slf_internal.sanitize_project_nickname() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from public.slf_profiles p where p.user_id=new.owner_id and p.identity_mode='nickname' and not slf_internal.nickname_valid(p.nickname)) then
   new.public_name:=null;
 end if;
 return new;
end;
$$;
revoke all on function slf_internal.sanitize_project_nickname() from public,anon,authenticated;
create trigger slf_sanitize_nickname before insert or update on public.slf_community_projects for each row execute function slf_internal.sanitize_project_nickname();
update public.slf_community_projects q set public_name=null
where q.public_name is not null and exists(select 1 from public.slf_profiles p where p.user_id=q.owner_id and p.identity_mode='nickname' and not slf_internal.nickname_valid(p.nickname));

-- Scoped rules are private administrative data. Exact rules use a full canonical URL,
-- path rules use a slash-terminated segment prefix, optional Bilibili video shape.
create function slf_internal.link_path(u text) returns text
language sql immutable security invoker set search_path='' as $$
 select coalesce(nullif(substring(regexp_replace(u,'^https://[A-Za-z0-9.-]+(:443)?','') from '^/[^?#]*'),''),'/');
$$;
revoke all on function slf_internal.link_path(text) from public,anon,authenticated;
create function slf_internal.link_canonical(u text) returns text
language sql immutable security invoker set search_path='' as $$
 select case when slf_internal.link_host(u) is not null then 'https://'||slf_internal.link_host(u)||slf_internal.link_path(u)||coalesce(substring(u from '\?[^#]*'),'') end;
$$;
revoke all on function slf_internal.link_canonical(text) from public,anon,authenticated;
create table slf_internal.link_scope_rules(
 domain text not null,
 scope text not null check(scope in ('exact','path')),
 target text not null,
 shape text not null default 'prefix' check(shape in ('prefix','bilibili_video')),
 state text not null check(state in ('allow','risk','blocked')),
 primary key(domain,scope,target),
 check(slf_internal.link_host('https://'||domain) is not distinct from domain),
 check((scope='exact' and shape='prefix' and target is not distinct from slf_internal.link_canonical(target) and slf_internal.link_host(target) is not distinct from domain)
    or (scope='path' and target ~ '^/[A-Za-z0-9_/-]+/$' and (shape='prefix' or (domain='www.bilibili.com' and target='/video/'))))
);
alter table slf_internal.link_scope_rules enable row level security;
revoke all on slf_internal.link_scope_rules from public,anon,authenticated;
create trigger slf_catalog_scope_changed after insert or update or delete or truncate on slf_internal.link_scope_rules for each statement execute function slf_internal.catalog_changed();

create function slf_internal.link_kind(u text) returns text
language plpgsql immutable security invoker set search_path='' as $$
declare h text:=slf_internal.link_host(u); p text:=slf_internal.link_path(u);
begin
 if h is null then return 'unknown'; end if;
 if p ~* '(^|/)(redirect|out|away|jump|url|link)(/|$)' or u ~* '[?&](url|redirect|redirect_uri|target|next|continue|dest|destination)=' then return 'redirect'; end if;
 if p ~* '(^|/)(download|downloads|raw|archive|attachments)(/|$)' or p ~* '\.(exe|msi|bat|cmd|ps1|dll|zip|7z|rar|tar|gz|apk|scr|com|iso|bin|jar|vbs|js|sh)(/|$)' or u ~* '[?&](download|dl)(=|&|$)' then return 'download';end if;
 if p ~ '[%]' or p ~ '(^|/)\.{1,2}(/|$)' or p like '%//%' then return 'unknown';end if;
 if h='github.com' and p ~ '^/[A-Za-z0-9-]+/[A-Za-z0-9_.-]+(/releases(/(latest|tag/[A-Za-z0-9_.-]+))?)?/?$' then return 'page';end if;
 if h='www.bilibili.com' and p ~ '^/video/(BV[0-9A-Za-z]{10}|av[0-9]+)/?$' then return 'page';end if;
 if (h in ('pan.baidu.com','yun.baidu.com','pan.quark.cn','www.123pan.com','123pan.com','alipan.com','www.alipan.com') and p ~ '^/s/[A-Za-z0-9_-]+/?
 return 'unknown';
end;
$$;
revoke all on function slf_internal.link_kind(text) from public,anon,authenticated;
create or replace function slf_internal.link_state(u text) returns text
language plpgsql stable security invoker set search_path='' as $$
declare h text:=slf_internal.link_host(u); p text:=slf_internal.link_path(u); d text; scoped text; k text;
begin
 if u is null or u='' then return 'none';end if;
 if h is null then return 'blocked';end if;
 select state into d from slf_internal.link_domain_rules where domain=h;
 if d='blocked' then return 'blocked';end if;
 -- Ambiguous paths must never bypass a scoped deny by browser normalization.
 if p ~ '%' or p ~ '(^|/)\.{1,2}(/|$)' or p like '%//%' then return 'pending';end if;
 if exists(select 1 from slf_internal.link_scope_rules r where r.domain=h and r.state='blocked' and
   ((r.scope='exact' and rtrim(slf_internal.link_path(r.target),'/')=rtrim(p,'/')) or (r.scope='path' and left(p,length(r.target))=r.target))) then return 'blocked';end if;
 k:=slf_internal.link_kind(u);if k='redirect' then return 'pending';end if;
 select r.state into scoped from slf_internal.link_scope_rules r where r.domain=h and
   ((r.scope='exact' and r.target=slf_internal.link_canonical(u)) or
    (r.scope='path' and left(p,length(r.target))=r.target and
     (r.shape='prefix' or p ~ '^/video/(BV[0-9A-Za-z]{10}|av[0-9]+)/?$') and strpos(u,'?')=0))
 order by (r.scope='exact') desc,length(r.target) desc limit 1;
 d:=coalesce(scoped,d,'pending');
 if d='allow' and k in ('download','unknown','share') then return 'risk';end if;
 return d;
end;
$$;
-- Preview 1 clients cannot present mandatory warnings; never return direct/unknown downloads via their old endpoint.
create or replace function slf_internal.resolve_public_link(p_ref uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('state',slf_internal.link_state(q.release_url),'domain',slf_internal.link_host(q.release_url),'url',q.release_url)
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url) in ('allow','risk')
 and slf_internal.link_kind(q.release_url) not in ('download','unknown');
$$;
create function public.slf_catalog_open_link_v2(p_ref uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_ref is null then raise sqlstate 'PT400' using message='Invalid link reference';end if;
 perform slf_internal.catalog_quota();
 select jsonb_build_object('state',slf_internal.link_state(q.release_url),'domain',slf_internal.link_host(q.release_url),'url',q.release_url,
 'kind',slf_internal.link_kind(q.release_url))
 into v from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url) in ('allow','risk');
 if v is null then raise sqlstate 'PT404' using message='Link is not currently available';end if;return v;
end;
$$;
revoke all on function public.slf_catalog_open_link_v2(uuid) from public,anon,authenticated;
grant execute on function public.slf_catalog_open_link_v2(uuid) to anon,authenticated;
create function slf_internal.link_summary(u text) returns text
language sql immutable security invoker set search_path='' as $$
 select case when slf_internal.link_kind(u)='share' then '网盘分享页面'
 else left(slf_internal.link_path(u),96)||case when length(slf_internal.link_path(u))>96 then '…' else '' end end;
$$;
revoke all on function slf_internal.link_summary(text) from public,anon,authenticated;
create function public.slf_link_classify_v2(p_url text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
begin
 perform slf_internal.catalog_quota();
 if p_url is null or length(p_url)>500 then raise sqlstate 'PT400' using message='Invalid link candidate';end if;
 return jsonb_build_object('state',slf_internal.link_state(p_url),'kind',slf_internal.link_kind(p_url));
end;
$$;
revoke all on function public.slf_link_classify_v2(text) from public,anon,authenticated;
grant execute on function public.slf_link_classify_v2(text) to authenticated;

create function slf_internal.catalog_link_details_v2(p_appid bigint,p_language text,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$
 with gen as (select version::text as v from slf_internal.catalog_generation where id),
 page as (
 select q.language,q.status,q.public_name,q.release_url,q.link_ref,q.confirmed_at,slf_internal.link_state(q.release_url) as link_state
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.appid=p_appid and (p_language is null or q.language=p_language)
 and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published')
 order by q.language,q.status,q.project_id offset p_offset limit 101
 ), projected as (
 select language,status,public_name,release_url is not null as has_link,confirmed_at,link_state,
 case when link_state in ('allow','risk') then slf_internal.link_host(release_url) else null end as link_domain,
 case when link_state in ('allow','risk') then link_ref else null end as link_ref,
 case when link_state in ('allow','risk') then slf_internal.link_kind(release_url) else null end as link_kind,
 case when link_state in ('allow','risk') then slf_internal.link_summary(release_url) else null end as link_summary
 from page limit 100
 )
 select jsonb_build_object('version',gen.v,'more',(select count(*)>100 from page),
 'rows',coalesce((select jsonb_agg(to_jsonb(t)) from projected t),'[]'::jsonb)) from gen;
$$;
revoke all on function slf_internal.catalog_link_details_v2(bigint,text,integer) from public,anon,authenticated;
create function public.slf_catalog_link_details_v2(p_appid bigint,p_language text default null,p_offset integer default 0,p_version text default null) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_appid is null or p_appid<1 or p_appid>4294967295 or (p_language is not null and p_language not in ('zh-CN','zh-TW')) or p_offset is null or p_offset<0 or p_offset>10000 or (p_version is not null and p_version !~ '^[0-9]{1,20}
commit;
) or (p_offset>0 and p_version is null) then raise sqlstate 'PT400' using message='Invalid detail request';end if;
 perform slf_internal.catalog_quota();
 v:=slf_internal.catalog_link_details_v2(p_appid,p_language,p_offset);
 if p_version is not null and v->>'version' is distinct from p_version then raise sqlstate 'PT409' using message='Catalog version changed';end if;return v;
end;
$$;
revoke all on function public.slf_catalog_link_details_v2(bigint,text,integer,text) from public,anon,authenticated;
grant execute on function public.slf_catalog_link_details_v2(bigint,text,integer,text) to anon,authenticated;

notify pgrst,'reload schema';
commit;
)
 or (h='drive.google.com' and p ~ '^/file/d/[A-Za-z0-9_-]+/view/?
 return 'unknown';
end;
$$;
revoke all on function slf_internal.link_kind(text) from public,anon,authenticated;
create or replace function slf_internal.link_state(u text) returns text
language plpgsql stable security invoker set search_path='' as $$
declare h text:=slf_internal.link_host(u); p text:=slf_internal.link_path(u); d text; scoped text; k text;
begin
 if u is null or u='' then return 'none';end if;
 if h is null then return 'blocked';end if;
 select state into d from slf_internal.link_domain_rules where domain=h;
 if d='blocked' then return 'blocked';end if;
 -- Ambiguous paths must never bypass a scoped deny by browser normalization.
 if p ~ '%' or p ~ '(^|/)\.{1,2}(/|$)' or p like '%//%' then return 'pending';end if;
 if exists(select 1 from slf_internal.link_scope_rules r where r.domain=h and r.state='blocked' and
   ((r.scope='exact' and rtrim(slf_internal.link_path(r.target),'/')=rtrim(p,'/')) or (r.scope='path' and left(p,length(r.target))=r.target))) then return 'blocked';end if;
 k:=slf_internal.link_kind(u);if k='redirect' then return 'pending';end if;
 select r.state into scoped from slf_internal.link_scope_rules r where r.domain=h and
   ((r.scope='exact' and r.target=slf_internal.link_canonical(u)) or
    (r.scope='path' and left(p,length(r.target))=r.target and
     (r.shape='prefix' or p ~ '^/video/(BV[0-9A-Za-z]{10}|av[0-9]+)/?$') and strpos(u,'?')=0))
 order by (r.scope='exact') desc,length(r.target) desc limit 1;
 d:=coalesce(scoped,d,'pending');
 if d='allow' and k in ('download','unknown','share') then return 'risk';end if;
 return d;
end;
$$;
-- Preview 1 clients cannot present mandatory warnings; never return direct/unknown downloads via their old endpoint.
create or replace function slf_internal.resolve_public_link(p_ref uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('state',slf_internal.link_state(q.release_url),'domain',slf_internal.link_host(q.release_url),'url',q.release_url)
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url) in ('allow','risk')
 and slf_internal.link_kind(q.release_url) not in ('download','unknown');
$$;
create function public.slf_catalog_open_link_v2(p_ref uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_ref is null then raise sqlstate 'PT400' using message='Invalid link reference';end if;
 perform slf_internal.catalog_quota();
 select jsonb_build_object('state',slf_internal.link_state(q.release_url),'domain',slf_internal.link_host(q.release_url),'url',q.release_url,
 'kind',slf_internal.link_kind(q.release_url))
 into v from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url) in ('allow','risk');
 if v is null then raise sqlstate 'PT404' using message='Link is not currently available';end if;return v;
end;
$$;
revoke all on function public.slf_catalog_open_link_v2(uuid) from public,anon,authenticated;
grant execute on function public.slf_catalog_open_link_v2(uuid) to anon,authenticated;
create function slf_internal.link_summary(u text) returns text
language sql immutable security invoker set search_path='' as $$
 select case when slf_internal.link_kind(u)='share' then '网盘分享页面'
 else left(slf_internal.link_path(u),96)||case when length(slf_internal.link_path(u))>96 then '…' else '' end end;
$$;
revoke all on function slf_internal.link_summary(text) from public,anon,authenticated;
create function public.slf_link_classify_v2(p_url text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
begin
 perform slf_internal.catalog_quota();
 if p_url is null or length(p_url)>500 then raise sqlstate 'PT400' using message='Invalid link candidate';end if;
 return jsonb_build_object('state',slf_internal.link_state(p_url),'kind',slf_internal.link_kind(p_url));
end;
$$;
revoke all on function public.slf_link_classify_v2(text) from public,anon,authenticated;
grant execute on function public.slf_link_classify_v2(text) to authenticated;

create function slf_internal.catalog_link_details_v2(p_appid bigint,p_language text,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$
 with gen as (select version::text as v from slf_internal.catalog_generation where id),
 page as (
 select q.language,q.status,q.public_name,q.release_url,q.link_ref,q.confirmed_at,slf_internal.link_state(q.release_url) as link_state
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.appid=p_appid and (p_language is null or q.language=p_language)
 and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published')
 order by q.language,q.status,q.project_id offset p_offset limit 101
 ), projected as (
 select language,status,public_name,release_url is not null as has_link,confirmed_at,link_state,
 case when link_state in ('allow','risk') then slf_internal.link_host(release_url) else null end as link_domain,
 case when link_state in ('allow','risk') then link_ref else null end as link_ref,
 case when link_state in ('allow','risk') then slf_internal.link_kind(release_url) else null end as link_kind,
 case when link_state in ('allow','risk') then slf_internal.link_summary(release_url) else null end as link_summary
 from page limit 100
 )
 select jsonb_build_object('version',gen.v,'more',(select count(*)>100 from page),
 'rows',coalesce((select jsonb_agg(to_jsonb(t)) from projected t),'[]'::jsonb)) from gen;
$$;
revoke all on function slf_internal.catalog_link_details_v2(bigint,text,integer) from public,anon,authenticated;
create function public.slf_catalog_link_details_v2(p_appid bigint,p_language text default null,p_offset integer default 0,p_version text default null) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_appid is null or p_appid<1 or p_appid>4294967295 or (p_language is not null and p_language not in ('zh-CN','zh-TW')) or p_offset is null or p_offset<0 or p_offset>10000 or (p_version is not null and p_version !~ '^[0-9]{1,20}
commit;
) or (p_offset>0 and p_version is null) then raise sqlstate 'PT400' using message='Invalid detail request';end if;
 perform slf_internal.catalog_quota();
 v:=slf_internal.catalog_link_details_v2(p_appid,p_language,p_offset);
 if p_version is not null and v->>'version' is distinct from p_version then raise sqlstate 'PT409' using message='Catalog version changed';end if;return v;
end;
$$;
revoke all on function public.slf_catalog_link_details_v2(bigint,text,integer,text) from public,anon,authenticated;
grant execute on function public.slf_catalog_link_details_v2(bigint,text,integer,text) to anon,authenticated;

notify pgrst,'reload schema';
commit;
)
 or (h='mega.nz' and p ~ '^/(file|folder)/[A-Za-z0-9_-]+/?
 return 'unknown';
end;
$$;
revoke all on function slf_internal.link_kind(text) from public,anon,authenticated;
create or replace function slf_internal.link_state(u text) returns text
language plpgsql stable security invoker set search_path='' as $$
declare h text:=slf_internal.link_host(u); p text:=slf_internal.link_path(u); d text; scoped text; k text;
begin
 if u is null or u='' then return 'none';end if;
 if h is null then return 'blocked';end if;
 select state into d from slf_internal.link_domain_rules where domain=h;
 if d='blocked' then return 'blocked';end if;
 -- Ambiguous paths must never bypass a scoped deny by browser normalization.
 if p ~ '%' or p ~ '(^|/)\.{1,2}(/|$)' or p like '%//%' then return 'pending';end if;
 if exists(select 1 from slf_internal.link_scope_rules r where r.domain=h and r.state='blocked' and
   ((r.scope='exact' and rtrim(slf_internal.link_path(r.target),'/')=rtrim(p,'/')) or (r.scope='path' and left(p,length(r.target))=r.target))) then return 'blocked';end if;
 k:=slf_internal.link_kind(u);if k='redirect' then return 'pending';end if;
 select r.state into scoped from slf_internal.link_scope_rules r where r.domain=h and
   ((r.scope='exact' and r.target=slf_internal.link_canonical(u)) or
    (r.scope='path' and left(p,length(r.target))=r.target and
     (r.shape='prefix' or p ~ '^/video/(BV[0-9A-Za-z]{10}|av[0-9]+)/?$') and strpos(u,'?')=0))
 order by (r.scope='exact') desc,length(r.target) desc limit 1;
 d:=coalesce(scoped,d,'pending');
 if d='allow' and k in ('download','unknown','share') then return 'risk';end if;
 return d;
end;
$$;
-- Preview 1 clients cannot present mandatory warnings; never return direct/unknown downloads via their old endpoint.
create or replace function slf_internal.resolve_public_link(p_ref uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('state',slf_internal.link_state(q.release_url),'domain',slf_internal.link_host(q.release_url),'url',q.release_url)
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url) in ('allow','risk')
 and slf_internal.link_kind(q.release_url) not in ('download','unknown');
$$;
create function public.slf_catalog_open_link_v2(p_ref uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_ref is null then raise sqlstate 'PT400' using message='Invalid link reference';end if;
 perform slf_internal.catalog_quota();
 select jsonb_build_object('state',slf_internal.link_state(q.release_url),'domain',slf_internal.link_host(q.release_url),'url',q.release_url,
 'kind',slf_internal.link_kind(q.release_url))
 into v from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url) in ('allow','risk');
 if v is null then raise sqlstate 'PT404' using message='Link is not currently available';end if;return v;
end;
$$;
revoke all on function public.slf_catalog_open_link_v2(uuid) from public,anon,authenticated;
grant execute on function public.slf_catalog_open_link_v2(uuid) to anon,authenticated;
create function slf_internal.link_summary(u text) returns text
language sql immutable security invoker set search_path='' as $$
 select case when slf_internal.link_kind(u)='share' then '网盘分享页面'
 else left(slf_internal.link_path(u),96)||case when length(slf_internal.link_path(u))>96 then '…' else '' end end;
$$;
revoke all on function slf_internal.link_summary(text) from public,anon,authenticated;
create function public.slf_link_classify_v2(p_url text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
begin
 perform slf_internal.catalog_quota();
 if p_url is null or length(p_url)>500 then raise sqlstate 'PT400' using message='Invalid link candidate';end if;
 return jsonb_build_object('state',slf_internal.link_state(p_url),'kind',slf_internal.link_kind(p_url));
end;
$$;
revoke all on function public.slf_link_classify_v2(text) from public,anon,authenticated;
grant execute on function public.slf_link_classify_v2(text) to authenticated;

create function slf_internal.catalog_link_details_v2(p_appid bigint,p_language text,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$
 with gen as (select version::text as v from slf_internal.catalog_generation where id),
 page as (
 select q.language,q.status,q.public_name,q.release_url,q.link_ref,q.confirmed_at,slf_internal.link_state(q.release_url) as link_state
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.appid=p_appid and (p_language is null or q.language=p_language)
 and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published')
 order by q.language,q.status,q.project_id offset p_offset limit 101
 ), projected as (
 select language,status,public_name,release_url is not null as has_link,confirmed_at,link_state,
 case when link_state in ('allow','risk') then slf_internal.link_host(release_url) else null end as link_domain,
 case when link_state in ('allow','risk') then link_ref else null end as link_ref,
 case when link_state in ('allow','risk') then slf_internal.link_kind(release_url) else null end as link_kind,
 case when link_state in ('allow','risk') then slf_internal.link_summary(release_url) else null end as link_summary
 from page limit 100
 )
 select jsonb_build_object('version',gen.v,'more',(select count(*)>100 from page),
 'rows',coalesce((select jsonb_agg(to_jsonb(t)) from projected t),'[]'::jsonb)) from gen;
$$;
revoke all on function slf_internal.catalog_link_details_v2(bigint,text,integer) from public,anon,authenticated;
create function public.slf_catalog_link_details_v2(p_appid bigint,p_language text default null,p_offset integer default 0,p_version text default null) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_appid is null or p_appid<1 or p_appid>4294967295 or (p_language is not null and p_language not in ('zh-CN','zh-TW')) or p_offset is null or p_offset<0 or p_offset>10000 or (p_version is not null and p_version !~ '^[0-9]{1,20}
commit;
) or (p_offset>0 and p_version is null) then raise sqlstate 'PT400' using message='Invalid detail request';end if;
 perform slf_internal.catalog_quota();
 v:=slf_internal.catalog_link_details_v2(p_appid,p_language,p_offset);
 if p_version is not null and v->>'version' is distinct from p_version then raise sqlstate 'PT409' using message='Catalog version changed';end if;return v;
end;
$$;
revoke all on function public.slf_catalog_link_details_v2(bigint,text,integer,text) from public,anon,authenticated;
grant execute on function public.slf_catalog_link_details_v2(bigint,text,integer,text) to anon,authenticated;

notify pgrst,'reload schema';
commit;
) then return 'share';end if;
 return 'unknown';
end;
$$;
revoke all on function slf_internal.link_kind(text) from public,anon,authenticated;
create or replace function slf_internal.link_state(u text) returns text
language plpgsql stable security invoker set search_path='' as $$
declare h text:=slf_internal.link_host(u); p text:=slf_internal.link_path(u); d text; scoped text; k text;
begin
 if u is null or u='' then return 'none';end if;
 if h is null then return 'blocked';end if;
 select state into d from slf_internal.link_domain_rules where domain=h;
 if d='blocked' then return 'blocked';end if;
 -- Ambiguous paths must never bypass a scoped deny by browser normalization.
 if p ~ '%' or p ~ '(^|/)\.{1,2}(/|$)' or p like '%//%' then return 'pending';end if;
 if exists(select 1 from slf_internal.link_scope_rules r where r.domain=h and r.state='blocked' and
   ((r.scope='exact' and rtrim(slf_internal.link_path(r.target),'/')=rtrim(p,'/')) or (r.scope='path' and left(p,length(r.target))=r.target))) then return 'blocked';end if;
 k:=slf_internal.link_kind(u);if k='redirect' then return 'pending';end if;
 select r.state into scoped from slf_internal.link_scope_rules r where r.domain=h and
   ((r.scope='exact' and r.target=slf_internal.link_canonical(u)) or
    (r.scope='path' and left(p,length(r.target))=r.target and
     (r.shape='prefix' or p ~ '^/video/(BV[0-9A-Za-z]{10}|av[0-9]+)/?$') and strpos(u,'?')=0))
 order by (r.scope='exact') desc,length(r.target) desc limit 1;
 d:=coalesce(scoped,d,'pending');
 if d='allow' and k in ('download','unknown','share') then return 'risk';end if;
 return d;
end;
$$;
-- Preview 1 clients cannot present mandatory warnings; never return direct/unknown downloads via their old endpoint.
create or replace function slf_internal.resolve_public_link(p_ref uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('state',slf_internal.link_state(q.release_url),'domain',slf_internal.link_host(q.release_url),'url',q.release_url)
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url) in ('allow','risk')
 and slf_internal.link_kind(q.release_url) not in ('download','unknown');
$$;
create function public.slf_catalog_open_link_v2(p_ref uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_ref is null then raise sqlstate 'PT400' using message='Invalid link reference';end if;
 perform slf_internal.catalog_quota();
 select jsonb_build_object('state',slf_internal.link_state(q.release_url),'domain',slf_internal.link_host(q.release_url),'url',q.release_url,
 'kind',slf_internal.link_kind(q.release_url))
 into v from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url) in ('allow','risk');
 if v is null then raise sqlstate 'PT404' using message='Link is not currently available';end if;return v;
end;
$$;
revoke all on function public.slf_catalog_open_link_v2(uuid) from public,anon,authenticated;
grant execute on function public.slf_catalog_open_link_v2(uuid) to anon,authenticated;
create function slf_internal.link_summary(u text) returns text
language sql immutable security invoker set search_path='' as $$
 select case when slf_internal.link_kind(u)='share' then '网盘分享页面'
 else left(slf_internal.link_path(u),96)||case when length(slf_internal.link_path(u))>96 then '…' else '' end end;
$$;
revoke all on function slf_internal.link_summary(text) from public,anon,authenticated;
create function public.slf_link_classify_v2(p_url text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
begin
 perform slf_internal.catalog_quota();
 if p_url is null or length(p_url)>500 then raise sqlstate 'PT400' using message='Invalid link candidate';end if;
 return jsonb_build_object('state',slf_internal.link_state(p_url),'kind',slf_internal.link_kind(p_url));
end;
$$;
revoke all on function public.slf_link_classify_v2(text) from public,anon,authenticated;
grant execute on function public.slf_link_classify_v2(text) to authenticated;

create function slf_internal.catalog_link_details_v2(p_appid bigint,p_language text,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$
 with gen as (select version::text as v from slf_internal.catalog_generation where id),
 page as (
 select q.language,q.status,q.public_name,q.release_url,q.link_ref,q.confirmed_at,slf_internal.link_state(q.release_url) as link_state
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.appid=p_appid and (p_language is null or q.language=p_language)
 and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published')
 order by q.language,q.status,q.project_id offset p_offset limit 101
 ), projected as (
 select language,status,public_name,release_url is not null as has_link,confirmed_at,link_state,
 case when link_state in ('allow','risk') then slf_internal.link_host(release_url) else null end as link_domain,
 case when link_state in ('allow','risk') then link_ref else null end as link_ref,
 case when link_state in ('allow','risk') then slf_internal.link_kind(release_url) else null end as link_kind,
 case when link_state in ('allow','risk') then slf_internal.link_summary(release_url) else null end as link_summary
 from page limit 100
 )
 select jsonb_build_object('version',gen.v,'more',(select count(*)>100 from page),
 'rows',coalesce((select jsonb_agg(to_jsonb(t)) from projected t),'[]'::jsonb)) from gen;
$$;
revoke all on function slf_internal.catalog_link_details_v2(bigint,text,integer) from public,anon,authenticated;
create function public.slf_catalog_link_details_v2(p_appid bigint,p_language text default null,p_offset integer default 0,p_version text default null) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_appid is null or p_appid<1 or p_appid>4294967295 or (p_language is not null and p_language not in ('zh-CN','zh-TW')) or p_offset is null or p_offset<0 or p_offset>10000 or (p_version is not null and p_version !~ '^[0-9]{1,20}
commit;
) or (p_offset>0 and p_version is null) then raise sqlstate 'PT400' using message='Invalid detail request';end if;
 perform slf_internal.catalog_quota();
 v:=slf_internal.catalog_link_details_v2(p_appid,p_language,p_offset);
 if p_version is not null and v->>'version' is distinct from p_version then raise sqlstate 'PT409' using message='Catalog version changed';end if;return v;
end;
$$;
revoke all on function public.slf_catalog_link_details_v2(bigint,text,integer,text) from public,anon,authenticated;
grant execute on function public.slf_catalog_link_details_v2(bigint,text,integer,text) to anon,authenticated;

notify pgrst,'reload schema';
commit;
