begin;
set local search_path=public,extensions;
select plan(18);
insert into auth.users(id,aud,role,email) values
 ('00000000-0000-0000-0000-000000000011','authenticated','authenticated','sharinga@example.invalid'),
 ('00000000-0000-0000-0000-000000000012','authenticated','authenticated','sharingb@example.invalid');
insert into auth.identities(id,user_id,provider_id,provider,identity_data) values
 ('00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000011','slf-a','github','{"sub":"slf-a","user_name":"slf-test-a"}'),
 ('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000012','slf-b','github','{"sub":"slf-b","user_name":"slf-test-b"}');
select ok(not has_function_privilege('anon','public.slf_sharing_apply(bigint,jsonb,jsonb)','EXECUTE'),'anon cannot write');
select ok(not has_function_privilege('anon','public.slf_sharing_state()','EXECUTE'),'anon cannot read own state');
select ok(not has_table_privilege('authenticated','public.slf_community_projects','INSERT,UPDATE,DELETE'),'no direct writes');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000011","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_sharing_state()->>'mode','off','default off');
select is(public.slf_sharing_state()->>'revision','0','initial revision');
select is(public.slf_sharing_apply(0,'{"mode":"manual","statuses":["translating"],"identity":"anonymous","nickname":""}','[{"appid":1001,"language":"zh-CN","status":"translating","choice":"share"}]')->>'revision','1','explicit registration');
select is((select count(*) from public.slf_community_index(0,200) where appid=1001),1::bigint,'published aggregate');
select is((select public_name from public.slf_community_projects where appid=1001),null::text,'anonymous display');
select throws_ok($$select public.slf_sharing_apply(0,null,'[]')$$,'PT409','Sharing revision changed; review again','stale device rejected');
select throws_ok($$select public.slf_sharing_apply(1,null,'[{"appid":1002,"language":"zh-CN","status":"testing","choice":"share","note":"private"}]')$$,'PT400','Invalid project entry','reject private fields');
select is(public.slf_sharing_apply(1,null,'[{"appid":1001,"language":"zh-CN","status":null,"choice":"never"}]')->>'revision','2','revoke');
select is((select count(*) from public.slf_community_index(0,200) where appid=1001),0::bigint,'revoked absent');
select throws_ok($$select public.slf_sharing_apply(1,null,'[{"appid":1001,"language":"zh-CN","status":"translating","choice":"share"}]')$$,'PT409','Sharing revision changed; review again','stale republish rejected');
select is(public.slf_sharing_apply(2,'{"mode":"auto","statuses":["testing"],"identity":"github"}','[{"appid":1002,"language":"zh-CN","status":"testing","choice":"inherit"},{"appid":1003,"language":"zh-CN","status":"planned","choice":"inherit"}]')->>'revision','3','auto settings and explicit preview');
select is((select count(*) from public.slf_community_index(0,200) where appid in (1002,1003)),1::bigint,'only allowed auto status');
select is((select public_name from public.slf_community_projects where appid=1002),'slf-test-a','server-derived github name');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000012","role":"authenticated","is_anonymous":false}',true);
select is(jsonb_array_length(public.slf_sharing_state()->'projects'),0,'B cannot see A state');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000011","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_sharing_apply(3,'{"mode":"off","statuses":[],"identity":"anonymous"}','[]')->>'mode','off','global off');
reset role;
select * from finish();
rollback;
