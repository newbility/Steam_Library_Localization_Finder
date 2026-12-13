-- Community foundation only; no private backup tables or public project writes.
begin;
create schema if not exists slf_internal;
revoke all on schema slf_internal from public, anon, authenticated;
create table public.slf_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  sharing_enabled boolean not null default false,
  consent_version integer not null default 0 check (consent_version >= 0)
);
create table public.slf_community_projects (
  project_id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  appid bigint not null check (appid between 1 and 4294967295),
  language text not null check (language in ('zh-CN','zh-TW')),
  status text not null check (status in ('planned','translating','testing','completed','published','paused','abandoned')),
  public_name text check (char_length(public_name)<=60),
  release_url text check (char_length(release_url)<=500 and release_url ~ '^https://[^[:space:]]+$'),
  visibility boolean not null default false,
  consent_version integer not null default 0 check (consent_version>=0),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz not null default now(),
  unique(owner_id,appid,language)
);
alter table public.slf_profiles enable row level security;
alter table public.slf_community_projects enable row level security;
revoke all on public.slf_profiles,public.slf_community_projects from public,anon,authenticated;
grant select on public.slf_profiles,public.slf_community_projects to authenticated;
create policy slf_own_profile on public.slf_profiles for select to authenticated using ((select auth.uid())=user_id and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');
create policy slf_own_projects on public.slf_community_projects for select to authenticated using ((select auth.uid())=owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');
create index slf_public_appid on public.slf_community_projects(appid,language,status) where visibility;
-- In this version no authenticated or anonymous role can create/update/delete rows.
-- Future consent and write RPCs are a separate migration. No owner id/email/URLs in public aggregate.
create function public.slf_community_me()
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'false' then
   raise exception 'authentication required' using errcode='42501';
 end if;
 return jsonb_build_object('authenticated',true,'registration_enabled',false,
   'sharing_enabled',coalesce((select p.sharing_enabled from public.slf_profiles p where p.user_id=auth.uid()),false));
end;
$$;
revoke all on function public.slf_community_me() from public,anon,authenticated;
grant execute on function public.slf_community_me() to authenticated;
-- Use owner-defined projection; hard-bound page size; no dynamic SQL or private fields.
create function public.slf_community_index(p_after_appid bigint default 0,p_limit integer default 100)
returns table(appid bigint,language text,planned bigint,translating bigint,testing bigint,completed bigint,published bigint)
language sql stable security definer set search_path='' as $$
 with chosen as (
   select distinct p.appid from public.slf_community_projects p
   join public.slf_profiles u on u.user_id=p.owner_id
   where p.visibility and u.sharing_enabled and p.consent_version>0 and p.consent_version=u.consent_version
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
 where p.visibility and u.sharing_enabled and p.consent_version>0 and p.consent_version=u.consent_version
   and p.status in ('planned','translating','testing','completed','published')
 group by p.appid,p.language order by p.appid,p.language;
$$;
revoke all on function public.slf_community_index(bigint,integer) from public,anon,authenticated;
grant execute on function public.slf_community_index(bigint,integer) to anon,authenticated;
commit;
