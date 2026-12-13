begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(17);
select ok(not has_table_privilege('anon','public.slf_profiles','SELECT'),'anon cannot read profiles');
select ok(not has_table_privilege('anon','public.slf_community_projects','SELECT'),'anon cannot read raw projects');
select ok(not has_table_privilege('authenticated','public.slf_profiles','INSERT,UPDATE,DELETE'),'profile writes denied');
select ok(not has_table_privilege('authenticated','public.slf_community_projects','INSERT,UPDATE,DELETE'),'project writes denied');
select ok(not has_table_privilege('anon','public.slf_profiles','INSERT,UPDATE,DELETE'),'anon profile writes denied');
select ok(not has_table_privilege('anon','public.slf_community_projects','INSERT,UPDATE,DELETE'),'anon project writes denied');
select ok(not has_function_privilege('anon','public.slf_community_me()','EXECUTE'),'anon cannot call me');
select ok(has_function_privilege('anon','public.slf_community_index(bigint,integer)','EXECUTE'),'anon can read index');
insert into auth.users(id,aud,role,email) values
 ('00000000-0000-0000-0000-000000000001','authenticated','authenticated','a@example.invalid'),
 ('00000000-0000-0000-0000-000000000002','authenticated','authenticated','b@example.invalid');
insert into public.slf_profiles(user_id,sharing_enabled,consent_version) values
 ('00000000-0000-0000-0000-000000000001',true,1),('00000000-0000-0000-0000-000000000002',false,1);
insert into public.slf_community_projects(owner_id,appid,language,status,visibility,consent_version,public_name) values
 ('00000000-0000-0000-0000-000000000001',123,'zh-CN','translating',true,1,'public label'),
 ('00000000-0000-0000-0000-000000000001',124,'zh-CN','testing',false,1,'private label'),
 ('00000000-0000-0000-0000-000000000002',125,'zh-CN','published',true,1,'revoked label'),
 ('00000000-0000-0000-0000-000000000001',126,'zh-CN','published',true,0,'old consent');
set local role anon;
select is((select count(*) from public.slf_community_index(0,100)),1::bigint,'only current consent visible');
select is((select translating from public.slf_community_index(0,100) where appid=123),1::bigint,'correct public aggregate');
select is((select count(*) from public.slf_community_index(123,100)),0::bigint,'cursor');
select ok(not (select to_jsonb(i)::text ~ 'owner_id|user_id|public_name|release_url' from public.slf_community_index(0,100) i),'projection no identities or links');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated","is_anonymous":false}',true);
select is((select count(*) from public.slf_profiles),1::bigint,'A sees only A profile');
select is((select count(*) from public.slf_community_projects),3::bigint,'A sees only own projects');
select is((public.slf_community_me()->>'registration_enabled'),'false','registration not open');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated","is_anonymous":false}',true);
select is((select count(*) from public.slf_community_projects),1::bigint,'B sees only B project');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated","is_anonymous":true}',true);
select is((select count(*) from public.slf_community_projects),0::bigint,'anonymous auth users cannot access rows');
reset role;
select * from finish();
rollback;
