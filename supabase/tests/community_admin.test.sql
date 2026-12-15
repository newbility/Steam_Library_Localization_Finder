begin;
set local search_path=public,extensions;
select plan(48);
insert into auth.users(id,aud,role,email) values
 ('00000000-0000-0000-0000-000000000101','authenticated','authenticated','super@example.invalid'),
 ('00000000-0000-0000-0000-000000000102','authenticated','authenticated','admin@example.invalid'),
 ('00000000-0000-0000-0000-000000000103','authenticated','authenticated','reviewer@example.invalid'),
 ('00000000-0000-0000-0000-000000000104','authenticated','authenticated','owner@example.invalid'),
 ('00000000-0000-0000-0000-000000000105','authenticated','authenticated','reporter@example.invalid');
insert into auth.identities(id,user_id,provider_id,provider,identity_data) values
 ('00000000-0000-0000-0000-000000000111','00000000-0000-0000-0000-000000000101','100001','github','{"sub":"100001","user_name":"super-test"}'),
 ('00000000-0000-0000-0000-000000000112','00000000-0000-0000-0000-000000000102','100002','github','{"sub":"100002","user_name":"admin-test"}'),
 ('00000000-0000-0000-0000-000000000113','00000000-0000-0000-0000-000000000103','100003','github','{"sub":"100003","user_name":"reviewer-test"}'),
 ('00000000-0000-0000-0000-000000000114','00000000-0000-0000-0000-000000000104','100004','github','{"sub":"100004","user_name":"owner-test"}'),
 ('00000000-0000-0000-0000-000000000115','00000000-0000-0000-0000-000000000105','100005','github','{"sub":"100005","user_name":"reporter-test"}');
select is((select count(*)::int from slf_internal.admin_roles),0,'migration does not silently grant roles');
insert into slf_internal.admin_roles(github_id,role) values('100001','superadmin');
select ok(not has_function_privilege('anon','public.slf_admin_overview()','EXECUTE'),'anonymous cannot read overview');
select ok(not has_table_privilege('authenticated','slf_internal.admin_roles','INSERT'),'role table protected');
select ok(not has_table_privilege('authenticated','slf_internal.admin_audit','SELECT'),'audit table protected');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_admin_me()->>'role','superadmin','bootstrap identity recognized');
select throws_ok($$select public.slf_admin_role_set('100001','remove','test')$$,'42501','Cannot change own role','cannot remove own super role');
select throws_ok($$select public.slf_admin_role_set('999999','admin','test')$$,'PT404','GitHub account must sign in first','unknown GitHub ID rejected');
select is(public.slf_admin_role_set('100002','admin','test grant')->>'ok','true','grant administrator');
select is(public.slf_admin_role_set('100003','reviewer','test grant')->>'ok','true','grant reviewer');
select is(jsonb_array_length(public.slf_admin_roles()),3,'super sees roles');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000104","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_admin_me()$$,'42501','Administrator permission required','ordinary user denied');
select throws_ok($$select public.slf_admin_cases()$$,'42501','Administrator permission required','ordinary user cannot read cases');
select throws_ok($$select public.slf_admin_rule_set('example.com','domain','example.com','prefix','allow','test')$$,'42501','Administrator permission required','ordinary user cannot write rules');
select is(public.slf_sharing_apply(0,'{"mode":"manual","statuses":[],"identity":"anonymous","nickname":""}','[{"appid":8101,"language":"zh-CN","status":"published","choice":"share","release_url":"https://github.com/u/r/releases/download/v1/file.zip"},{"appid":8102,"language":"zh-CN","status":"published","choice":"share","release_url":"https://www.bilibili.com/video/BV1vYC2zEEZ8"},{"appid":8103,"language":"zh-CN","status":"published","choice":"share","release_url":"https://www.bilibili.com/read/cv123"},{"appid":8104,"language":"zh-CN","status":"published","choice":"share","release_url":"https://github.com/u/other/releases/tag/v2"}]')->>'revision','1','ordinary owner still publishes');
select set_config('test.admin_report',(select report_ref::text from public.slf_community_projects where appid=8101),true);
select set_config('test.admin_report2',(select report_ref::text from public.slf_community_projects where appid=8104),true);
select set_config('test.admin_link',(select link_ref::text from public.slf_community_projects where appid=8101),true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000105","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_report_submit(current_setting('test.admin_report')::uuid,'malware','test evidence')->>'accepted','true','report creates case');
select is(public.slf_report_submit(current_setting('test.admin_report2')::uuid,'broken','test evidence 2')->>'accepted','true','second case');
reset role;
select set_config('test.admin_case',(select case_id::text from slf_internal.report_cases where appid=8101),true);
select set_config('test.admin_case2',(select case_id::text from slf_internal.report_cases where appid=8104),true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_admin_me()->>'role','reviewer','reviewer recognized');
select is(public.slf_admin_overview()->>'high','1','high priority count');
select is(public.slf_admin_overview()->>'normal','1','normal priority count');
select is(public.slf_admin_cases()->0->>'appid','8101','high priority first');
select is(public.slf_admin_case_detail(current_setting('test.admin_case')::uuid)->'reports'->0->>'description','test evidence','reviewer sees report evidence');
select ok(not (public.slf_admin_case_detail(current_setting('test.admin_case')::uuid)->'reports'->0 ? 'reporter_id'),'reporter identity not exposed');
select throws_ok($$select public.slf_admin_role_set('100003','superadmin','test')$$,'42501','Administrator permission required','reviewer cannot elevate');
select throws_ok($$select public.slf_admin_rule_set('example.com','domain','example.com','prefix','allow','test')$$,'42501','Administrator permission required','reviewer cannot edit global rules');
select throws_ok($$select public.slf_admin_case_review(current_setting('test.admin_case')::uuid,'block_link','test')$$,'42501','Administrator permission required','reviewer cannot create persistent global block');
select is(public.slf_admin_case_review(current_setting('test.admin_case2')::uuid,'dismiss','test review')->>'ok','true','reviewer dismisses case');
select throws_ok($$select public.slf_admin_case_review(current_setting('test.admin_case2')::uuid,'resolve','test')$$,'PT409','Case already closed','closed case cannot be changed');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_admin_me()->>'role','admin','admin recognized');
select throws_ok($$select public.slf_admin_roles()$$,'42501','Administrator permission required','admin cannot view role management');
select throws_ok($$select public.slf_admin_audit()$$,'42501','Administrator permission required','admin cannot view full audit');
select is(public.slf_admin_unknown()->0->>'domain','www.bilibili.com','unknown domain aggregated');
select is(public.slf_admin_unknown()->0->>'registrations','2','unknown count aggregated');
select is(public.slf_admin_rule_preview('www.bilibili.com','path','/video/','bilibili_video','allow')->>'candidate_count','1','candidate impact preview');
select throws_ok($$select public.slf_admin_rule_set('www.bilibili.com','path','/video/','bilibili_video','allow','')$$,'PT400','Management reason required','reason mandatory');
select throws_ok($$select public.slf_admin_rule_set('www.bilibili.com','path','/bad','prefix','allow','test')$$,'PT400','Invalid link rule','invalid path denied');
select is(public.slf_admin_rule_set('www.bilibili.com','path','/video/','bilibili_video','allow','test scope')->>'ok','true','admin configures video path');
select is(public.slf_catalog_link_details_v3(8102)->'rows'->0->>'link_state','allow','new scoped rule takes effect');
select is(public.slf_catalog_link_details_v3(8103)->'rows'->0->>'link_state','pending','other path remains pending');
select is(public.slf_admin_case_review(current_setting('test.admin_case')::uuid,'block_link','test emergency')->>'ok','true','admin blocks exact link and closes');
reset role;
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select throws_ok($$select public.slf_catalog_open_link_v2(current_setting('test.admin_link')::uuid)$$,'PT404','Link is not currently available','old reference blocked live');
select is(public.slf_catalog_link_details_v3(8101)->'rows'->0->>'link_state','blocked','public link blocked');
select ok(not ((public.slf_catalog_link_details_v3(8101)->'rows'->0) ?| array['role','github_id','admin_role']),'public registration has no admin role');
reset role;
select ok((select visibility from public.slf_community_projects where appid=8101),'emergency link block preserves registration');
select is((select state from slf_internal.report_cases where appid=8101),'resolved','case resolved');
select is((select count(*)::int from slf_internal.admin_audit),6,'all management writes audited');
-- Conflict of interest remains enforced even if a reporter later becomes administrator.
insert into slf_internal.admin_roles(github_id,role) values('100005','reviewer');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000105","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_admin_case_detail(current_setting('test.admin_case')::uuid)$$,'42501','Conflict of interest','reporter cannot review own case');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_admin_role_set('100002','remove','test revoke')->>'ok','true','super revokes administrator');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_admin_overview()$$,'42501','Administrator permission required','revocation immediately enforced');
reset role;
select * from finish();
rollback;
