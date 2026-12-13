-- Public, consent-filtered catalog. No library upload, owner identifiers or link URLs.
begin;
create table slf_internal.catalog_generation(id boolean primary key default true check(id), version bigint not null default 1);
insert into slf_internal.catalog_generation(id) values(true);
alter table slf_internal.catalog_generation enable row level security;
revoke all on slf_internal.catalog_generation from public,anon,authenticated;
create function slf_internal.catalog_changed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update slf_internal.catalog_generation set version=version+1 where id;
 return null;
end;
$$;
revoke all on function slf_internal.catalog_changed() from public,anon,authenticated;
create trigger slf_catalog_project_changed after insert or update or delete or truncate on public.slf_community_projects for each statement execute function slf_internal.catalog_changed();
create trigger slf_catalog_profile_changed after insert or update or delete or truncate on public.slf_profiles for each statement execute function slf_internal.catalog_changed();
-- A STABLE helper reads generation and projection in one MVCC snapshot.
create function slf_internal.catalog_page(p_after bigint,p_version text)
returns jsonb language sql stable security invoker set search_path='' as $$
 with gen as (select version::text as v from slf_internal.catalog_generation where id),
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
revoke all on function slf_internal.catalog_page(bigint,text) from public,anon,authenticated;
create function slf_internal.catalog_quota() returns void language plpgsql volatile security invoker set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then
 perform slf_internal.consume_quota('index:anonymous',120);
 else perform slf_internal.consume_quota('index:user:'||u::text,60); end if;
 perform slf_internal.consume_quota('index:global',600);
end;
$$;
revoke all on function slf_internal.catalog_quota() from public,anon,authenticated;
create function public.slf_catalog_page(p_after_appid bigint default 0,p_version text default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_after_appid is null or p_after_appid<0 or p_after_appid>4294967295 or (p_version is not null and p_version !~ '^[0-9]{1,20}$') or (p_after_appid>0 and p_version is null) then raise sqlstate 'PT400' using message='Invalid catalog cursor';end if;
 perform slf_internal.catalog_quota();
 v:=slf_internal.catalog_page(p_after_appid,p_version);
 if p_after_appid>0 and v->>'version' is distinct from p_version then raise sqlstate 'PT409' using message='Catalog version changed';end if;
 return v;
end;
$$;
revoke all on function public.slf_catalog_page(bigint,text) from public,anon,authenticated;
grant execute on function public.slf_catalog_page(bigint,text) to anon,authenticated;
create function slf_internal.catalog_details(p_appid bigint,p_language text,p_offset integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 with gen as (select version::text as v from slf_internal.catalog_generation where id),
 page as (
 select q.language,q.status,q.public_name,(q.release_url is not null) as has_link,q.confirmed_at
 from public.slf_community_projects q join public.slf_profiles p on p.user_id=q.owner_id
 where q.appid=p_appid and (p_language is null or q.language=p_language)
 and q.visibility and p.sharing_enabled and q.consent_version>0 and q.consent_version=p.consent_version
 and q.status in ('planned','translating','testing','completed','published')
 order by q.language,q.status,q.project_id offset p_offset limit 101
 )
 select jsonb_build_object('version',gen.v,'more',(select count(*)>100 from page),
 'rows',coalesce((select jsonb_agg(to_jsonb(t)) from (select * from page limit 100)t),'[]'::jsonb))
 from gen;
$$;
revoke all on function slf_internal.catalog_details(bigint,text,integer) from public,anon,authenticated;
create function public.slf_catalog_details(p_appid bigint,p_language text default null,p_offset integer default 0,p_version text default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;
begin
 if p_appid is null or p_appid<1 or p_appid>4294967295 or (p_language is not null and p_language not in ('zh-CN','zh-TW')) or p_offset is null or p_offset<0 or p_offset>10000 or (p_version is not null and p_version !~ '^[0-9]{1,20}$') or (p_offset>0 and p_version is null) then raise sqlstate 'PT400' using message='Invalid detail request';end if;
 perform slf_internal.catalog_quota();
 v:=slf_internal.catalog_details(p_appid,p_language,p_offset);
 if p_version is not null and v->>'version' is distinct from p_version then raise sqlstate 'PT409' using message='Catalog version changed';end if;
 return v;
end;
$$;
revoke all on function public.slf_catalog_details(bigint,text,integer,text) from public,anon,authenticated;
grant execute on function public.slf_catalog_details(bigint,text,integer,text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
