-- Link policy is enforced by server projections, not client preferences.
-- Keep owner-consented candidate URLs in own records; never return blocked/pending URLs publicly.
begin;
create table slf_internal.link_domain_rules(domain text primary key,state text not null check(state in ('allow','risk','blocked')));
alter table slf_internal.link_domain_rules enable row level security;
revoke all on slf_internal.link_domain_rules from public,anon,authenticated;
insert into slf_internal.link_domain_rules(domain,state) values
('github.com','allow'),
('gitlab.com','allow'),
('keylol.com','allow'),
('steamcommunity.com','allow'),
('nexusmods.com','allow'),
('www.nexusmods.com','allow'),
('itch.io','allow'),
('www.itch.io','allow'),
('moddb.com','allow'),
('www.moddb.com','allow'),
('pan.baidu.com','risk'),
('yun.baidu.com','risk'),
('pan.quark.cn','risk'),
('drive.google.com','risk'),
('docs.google.com','risk'),
('mega.nz','risk'),
('mediafire.com','risk'),
('www.mediafire.com','risk'),
('dropbox.com','risk'),
('www.dropbox.com','risk'),
('onedrive.live.com','risk'),
('115.com','risk'),
('www.123pan.com','risk'),
('123pan.com','risk'),
('alipan.com','risk'),
('www.alipan.com','risk'),
('aliyundrive.com','risk'),
('www.aliyundrive.com','risk'),
('ctfile.com','risk'),
('lanzou.com','risk'),
('lanzoux.com','risk'),
('moyu.moe','risk'),
('www.moyu.moe','risk'),
('kaguraserver.com','risk'),
('patch.moe','risk'),
('localhost','blocked'),
('bit.ly','blocked'),
('tinyurl.com','blocked'),
('t.co','blocked'),
('is.gd','blocked'),
('goo.gl','blocked'),
('cutt.ly','blocked'),
('rebrand.ly','blocked'),
('ow.ly','blocked'),
('1drv.ms','blocked');
create trigger slf_catalog_link_policy_changed after insert or update or delete or truncate on slf_internal.link_domain_rules for each statement execute function slf_internal.catalog_changed();
create function slf_internal.link_host(u text) returns text
language plpgsql immutable security invoker set search_path='' as $$
declare h text; part text;
begin
 if u is null or char_length(u)>500 or u !~ '^[!-~]+$' or strpos(u,chr(92))>0 or u ~ '[<>]' then return null;end if;
 h:=lower(substring(u from '^https://([A-Za-z0-9.-]+)(:443)?([/?#]|$)'));
 if h is null or char_length(h)>253 or h not like '%.%' or h !~ '[a-z]{2,63}$' then return null;end if;
 foreach part in array string_to_array(h,'.') loop
   if part !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' then return null;end if;
 end loop;
 return h;
end;
$$;
revoke all on function slf_internal.link_host(text) from public,anon,authenticated;
create function slf_internal.link_state(u text) returns text
language sql stable security invoker set search_path='' as $$
 select case when u is null or u='' then 'none' when slf_internal.link_host(u) is null then 'blocked'
 else coalesce((select r.state from slf_internal.link_domain_rules r where r.domain=slf_internal.link_host(u)),'pending') end;
$$;
revoke all on function slf_internal.link_state(text) from public,anon,authenticated;
alter table public.slf_community_projects add column link_ref uuid not null default gen_random_uuid();
create unique index slf_link_ref_unique on public.slf_community_projects(link_ref);
create function slf_internal.rotate_link_ref() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.release_url is distinct from old.release_url or new.visibility is distinct from old.visibility then new.link_ref:=gen_random_uuid();
 else new.link_ref:=old.link_ref;end if;return new;
end;
$$;
revoke all on function slf_internal.rotate_link_ref() from public,anon,authenticated;
create trigger slf_rotate_link_ref before update on public.slf_community_projects for each row execute function slf_internal.rotate_link_ref();
create function public.slf_link_rules() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
begin
 perform slf_internal.catalog_quota();
 return coalesce((select jsonb_agg(jsonb_build_object('domain',domain,'state',state) order by domain) from slf_internal.link_domain_rules),'[]'::jsonb);
end;
$$;
revoke all on function public.slf_link_rules() from public,anon,authenticated;
grant execute on function public.slf_link_rules() to anon,authenticated;
create function slf_internal.catalog_link_details(p_appid bigint,p_language text,p_offset integer) returns jsonb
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
 case when link_state in ('allow','risk') then link_ref else null end as link_ref
 from page limit 100
 )
 select jsonb_build_object('version',gen.v,'more',(select count(*)>100 from page),
 'rows',coalesce((select jsonb_agg(to_jsonb(t)) from projected t),'[]'::jsonb)) from gen;
$$;
revoke all on function slf_internal.catalog_link_details(bigint,text,integer) from public,anon,authenticated;
create function public.slf_catalog_link_details(p_appid bigint,p_language text default null,p_offset integer default 0,p_version text default null) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_appid is null or p_appid<1 or p_appid>4294967295 or (p_language is not null and p_language not in ('zh-CN','zh-TW')) or p_offset is null or p_offset<0 or p_offset>10000 or (p_version is not null and p_version !~ '^[0-9]{1,20}$') or (p_offset>0 and p_version is null) then raise sqlstate 'PT400' using message='Invalid detail request';end if;
 perform slf_internal.catalog_quota();
 v:=slf_internal.catalog_link_details(p_appid,p_language,p_offset);
 if p_version is not null and v->>'version' is distinct from p_version then raise sqlstate 'PT409' using message='Catalog version changed';end if;return v;
end;
$$;
revoke all on function public.slf_catalog_link_details(bigint,text,integer,text) from public,anon,authenticated;
grant execute on function public.slf_catalog_link_details(bigint,text,integer,text) to anon,authenticated;
create function slf_internal.resolve_public_link(p_ref uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('state',slf_internal.link_state(q.release_url),'domain',slf_internal.link_host(q.release_url),'url',q.release_url)
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.link_ref=p_ref and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published') and slf_internal.link_state(q.release_url) in ('allow','risk');
$$;
revoke all on function slf_internal.resolve_public_link(uuid) from public,anon,authenticated;
create function public.slf_catalog_open_link(p_ref uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_ref is null then raise sqlstate 'PT400' using message='Invalid link reference';end if;
 perform slf_internal.catalog_quota();v:=slf_internal.resolve_public_link(p_ref);
 if v is null then raise sqlstate 'PT404' using message='Link is not currently available';end if;return v;
end;
$$;
revoke all on function public.slf_catalog_open_link(uuid) from public,anon,authenticated;
grant execute on function public.slf_catalog_open_link(uuid) to anon,authenticated;
notify pgrst,'reload schema';
commit;
