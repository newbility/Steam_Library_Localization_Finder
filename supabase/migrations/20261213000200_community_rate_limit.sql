-- Database-enforced fixed-window quotas for the two community RPCs.
-- No client-provided identity, no IP collection, no exposed quota tables.
-- Anonymous callers share one budget; this is not per-IP abuse prevention.
begin;
create table slf_internal.request_buckets (
  bucket text primary key,
  minute bigint not null,
  hits integer not null check(hits between 1 and 600)
);
alter table slf_internal.request_buckets enable row level security;
revoke all on slf_internal.request_buckets from public,anon,authenticated;
create function slf_internal.consume_quota(p_bucket text,p_max integer)
returns void language plpgsql volatile security invoker set search_path='' as $$
declare
  v_minute bigint := floor(extract(epoch from statement_timestamp())/60)::bigint;
  v_hits integer;
begin
  insert into slf_internal.request_buckets as b(bucket,minute,hits)
    values(p_bucket,v_minute,1)
    on conflict(bucket) do update set
      minute=excluded.minute,
      hits=case when b.minute<excluded.minute then 1 else b.hits+1 end
    where b.minute<excluded.minute or (b.minute=excluded.minute and b.hits<p_max)
    returning hits into v_hits;
  if v_hits is null then
    raise sqlstate 'PT429' using message='Community request limit reached; retry in 60 seconds';
  end if;
end;
$$;
revoke all on function slf_internal.consume_quota(text,integer) from public,anon,authenticated;
-- Prevent bypass through the old unrestricted RPC name.
alter function public.slf_community_index(bigint,integer) set schema slf_internal;
alter function slf_internal.slf_community_index(bigint,integer) rename to community_index_unlimited;
revoke all on function slf_internal.community_index_unlimited(bigint,integer) from public,anon,authenticated;
create function public.slf_community_index(p_after_appid bigint default 0,p_limit integer default 100)
returns table(appid bigint,language text,planned bigint,translating bigint,testing bigint,completed bigint,published bigint)
language plpgsql volatile security definer set search_path='' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then
    perform slf_internal.consume_quota('index:anonymous',120);
  else
    perform slf_internal.consume_quota('index:user:'||v_uid::text,60);
  end if;
  perform slf_internal.consume_quota('index:global',600);
  return query select i.* from slf_internal.community_index_unlimited(p_after_appid,p_limit) i;
end;
$$;
revoke all on function public.slf_community_index(bigint,integer) from public,anon,authenticated;
grant execute on function public.slf_community_index(bigint,integer) to anon,authenticated;
create or replace function public.slf_community_me()
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_uid uuid := auth.uid();
begin
 if v_uid is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'false' then
   raise exception 'authentication required' using errcode='42501';
 end if;
 perform slf_internal.consume_quota('me:user:'||v_uid::text,30);
 perform slf_internal.consume_quota('me:global',600);
 return jsonb_build_object('authenticated',true,'registration_enabled',false,
   'sharing_enabled',coalesce((select p.sharing_enabled from public.slf_profiles p where p.user_id=v_uid),false));
end;
$$;
revoke all on function public.slf_community_me() from public,anon,authenticated;
grant execute on function public.slf_community_me() to authenticated;
-- Retain at most one row per endpoint/account and global bucket; cleanup can be
-- scheduled by an administrator. No per-request log is stored.
notify pgrst,'reload schema';
commit;
