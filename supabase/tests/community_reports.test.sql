begin;
set local search_path=public,extensions;
select plan(46);
insert into auth.users(id,aud,role,email) values
 ('00000000-0000-0000-0000-000000000091','authenticated','authenticated','report-owner@example.invalid'),
 ('00000000-0000-0000-0000-000000000092','authenticated','authenticated','report-one@example.invalid'),
 ('00000000-0000-0000-0000-000000000093','authenticated','authenticated','report-two@example.invalid'),
 ('00000000-0000-0000-0000-000000000094','authenticated','authenticated','report-no-github@example.invalid');
insert into auth.identities(id,user_id,provider_id,provider,identity_data) values
 ('00000000-0000-0000-0000-000000000095','00000000-0000-0000-0000-000000000091','report-owner','github','{"sub":"report-owner","user_name":"report-owner"}'),
 ('00000000-0000-0000-0000-000000000096','00000000-0000-0000-0000-000000000092','report-one','github','{"sub":"report-one","user_name":"report-one"}'),
 ('00000000-0000-0000-0000-000000000097','00000000-0000-0000-0000-000000000093','report-two','github','{"sub":"report-two","user_name":"report-two"}');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000091","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_sharing_apply(0,'{"mode":"manual","statuses":[],"identity":"anonymous","nickname":""}','[{"appid":7101,"language":"zh-CN","status":"published","choice":"share","release_url":"https://github.com/example/very_long_repository_name_for_the_summary/releases/download/v0.1.4-dev/very_long_download_name_that_should_not_be_truncated_before_extracting_extension.zip"},{"appid":7102,"language":"zh-CN","status":"translating","choice":"share"},{"appid":7103,"language":"zh-CN","status":"published","choice":"share","release_url":"https://example.com/private-share-token"}]')->>'revision','1','owner creates three public records');
select set_config('test.r1',(select report_ref::text from public.slf_community_projects where appid=7101),true);
select set_config('test.r2',(select report_ref::text from public.slf_community_projects where appid=7102),true);
select set_config('test.r3',(select report_ref::text from public.slf_community_projects where appid=7103),true);
select throws_ok($$select public.slf_report_submit(current_setting('test.r1')::uuid,'malware','self')$$,'PT400','Cannot report own registration','self report forbidden');
reset role;
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select is(public.slf_catalog_link_details_v3(7101)->'rows'->0->'link_display'->>'extension','ZIP','long path extension extracted');
select is(public.slf_catalog_link_details_v3(7101)->'rows'->0->'link_display'->>'version','v0.1.4-dev','version extracted');
select is(public.slf_catalog_link_details_v3(7101)->'rows'->0->'link_display'->>'domain_policy','allow','base policy separate from link risk');
select is(public.slf_catalog_link_details_v3(7101)->'rows'->0->>'link_state','risk','download remains risk');
select is(public.slf_catalog_link_details_v3(7102)->'rows'->0->>'report_ref',current_setting('test.r2'),'linkless target can be reported');
select is(public.slf_catalog_link_details_v3(7103)->'rows'->0->>'link_display',null::text,'unknown domain summary hidden');
select ok(not (public.slf_catalog_link_details_v3(7103)::text like '%private-share-token%'),'no pending URL secret');
select ok(not ((public.slf_catalog_link_details_v3(7101)->'rows'->0) ?| array['owner_id','case_id','report_count','release_url']),'no report identities/counts or raw URL');
select ok(not has_function_privilege('anon','public.slf_report_submit(uuid,text,text)','EXECUTE'),'anonymous cannot submit');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000094","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_report_submit(current_setting('test.r1')::uuid,'malware','evidence')$$,'42501','GitHub authentication required','non-GitHub account rejected');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000092","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_report_submit(current_setting('test.r1')::uuid,'invalid','')$$,'PT400','Invalid report fields','invalid reason rejected');
select throws_ok($$select public.slf_report_submit(current_setting('test.r1')::uuid,'other','')$$,'PT400','Description required','other needs description');
select throws_ok($$select public.slf_report_submit(current_setting('test.r1')::uuid,'malware',repeat('a',1001))$$,'PT400','Invalid report fields','description bounded');
select is(public.slf_report_submit(current_setting('test.r1')::uuid,'broken','report evidence')->>'accepted','true','valid report accepted');
select throws_ok($$select public.slf_report_submit(current_setting('test.r1')::uuid,'malware','again')$$,'PT409','Already reported this registration version','duplicate blocked across reason');
select is(public.slf_report_submit(current_setting('test.r2')::uuid,'false_progress','')->>'accepted','true','linkless report accepted');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000093","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_report_submit(current_setting('test.r1')::uuid,'malware','another report')->>'accepted','true','second reporter accepted');
reset role;
select is((select count(*)::int from slf_internal.report_cases where target_ref=current_setting('test.r1')::uuid),1,'one case merged');
select is((select count(*)::int from slf_internal.report_entries e join slf_internal.report_cases c using(case_id) where c.target_ref=current_setting('test.r1')::uuid),2,'two private reports preserved');
select is((select priority from slf_internal.report_cases where target_ref=current_setting('test.r1')::uuid),3,'high risk priority rises');
select ok((select visibility from public.slf_community_projects where appid=7101),'reports do not hide registration');
select ok(not has_table_privilege('authenticated','slf_internal.report_entries','SELECT'),'report evidence private');
select ok(not has_table_privilege('authenticated','slf_internal.report_cases','UPDATE'),'no ordinary moderation access');
update public.slf_community_projects set confirmed_at=now()+interval '1 day' where appid=7102;
select is((select report_ref::text from public.slf_community_projects where appid=7102),current_setting('test.r2'),'routine confirmation does not rotate version');
update public.slf_community_projects set status='testing' where appid=7102;
select isnt((select report_ref::text from public.slf_community_projects where appid=7102),current_setting('test.r2'),'material change rotates version');
update public.slf_community_projects set visibility=false,public_name=null,release_url=null where appid=7103;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000093","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_report_submit(current_setting('test.r2')::uuid,'broken','')$$,'PT404','Report target unavailable','stale target rejected');
select throws_ok($$select public.slf_report_submit(current_setting('test.r3')::uuid,'broken','')$$,'PT404','Report target unavailable','withdrawn target rejected');
reset role;
select is(slf_internal.link_kind('https://keylol.com/thread-123-1-1.html'),'page','forum thread recognized');
select is(slf_internal.link_kind('https://steamcommunity.com/sharedfiles/filedetails/?id=123'),'page','Steam guide/workshop page recognized');
select is(slf_internal.link_kind('https://www.nexusmods.com/game/mods/123'),'page','mod page recognized');
select is(slf_internal.link_state('https://www.bilibili.com/video/BV1vYC2zEEZ8'),'pending','dictionary does not authorize Bilibili');
select is(slf_internal.link_kind('https://gitlab.com/user/repo?raw=1'),'download','old download protection preserved');
select is(slf_internal.link_kind('https://steamcommunity.com/sharedfiles/filedetails/?id=123&next=x'),'redirect','redirect remains blocked/pending');
select is(slf_internal.link_display('https://pan.baidu.com/s/privateToken?pwd=abcd')->>'subject',null::text,'share token omitted');
select is(slf_internal.link_display('https://github.com/u/r/releases/download/v1/file.exe')->>'extension','EXE','executable extension preserved');

-- Add eight earlier submissions for this reporter in the disposable test DB:
-- two existing reports plus eight = daily limit.
insert into slf_internal.report_cases(target_ref,target_project_id,target_owner_id,appid,language,target_status,priority)
select gen_random_uuid(),gen_random_uuid(),'00000000-0000-0000-0000-000000000091',7200+i,'zh-CN','published',1 from generate_series(1,8) i;
insert into slf_internal.report_entries(case_id,reporter_id,reason,description)
select case_id,'00000000-0000-0000-0000-000000000092','broken','quota fixture' from slf_internal.report_cases where appid between 7201 and 7208;
select is((select count(*)::int from slf_internal.report_entries where reporter_id='00000000-0000-0000-0000-000000000092'),10,'ten reports today');
select set_config('test.current_r2',(select report_ref::text from public.slf_community_projects where appid=7102),true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000092","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_report_submit(current_setting('test.current_r2')::uuid,'false_progress','limit')$$,'PT429','Daily report limit reached','eleventh report rejected');
reset role;
update slf_internal.report_entries set created_at=now()-interval '2 days' where description='quota fixture';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000092","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_report_submit(current_setting('test.current_r2')::uuid,'false_progress','new version')->>'accepted','true','new version report allowed after daily window');
reset role;
select is((select count(*)::int from slf_internal.report_cases where target_project_id=(select project_id from public.slf_community_projects where appid=7102)),2,'different material versions have separate cases');
select ok((select visibility from public.slf_community_projects where appid=7102),'new report does not punish target');
select is((select count(*)::int from slf_internal.link_domain_rules),45,'no default domain rules expanded');


-- A new public registration with an unapproved candidate can be reported,
-- but its private candidate URL is not copied into the case snapshot.
update public.slf_community_projects set visibility=true,release_url='https://example.com/private-secret' where appid=7103;
select set_config('test.current_r3',(select report_ref::text from public.slf_community_projects where appid=7103),true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000093","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_report_submit(current_setting('test.current_r3')::uuid,'other','line one'||chr(13)||chr(10)||'line two')->>'accepted','true','multiline evidence accepted');
reset role;
select is((select target_release_url from slf_internal.report_cases where target_ref=current_setting('test.current_r3')::uuid),null::text,'nonpublic candidate URL not copied to report case');
select is((select description from slf_internal.report_entries e join slf_internal.report_cases c using(case_id) where c.target_ref=current_setting('test.current_r3')::uuid),'line one'||chr(10)||'line two','multiline evidence normalized');

select * from finish();
rollback;
