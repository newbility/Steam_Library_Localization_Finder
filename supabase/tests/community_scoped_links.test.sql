begin;
set local search_path=public,extensions;
select plan(70);
select ok(slf_internal.nickname_valid('小明汉化组'),'Chinese nickname');
select ok(slf_internal.nickname_valid('官方中文汉化组'),'no broad official keyword ban');
select ok(not slf_internal.nickname_valid('https://example.com'),'url nickname rejected');
select ok(not slf_internal.nickname_valid('example.com'),'bare domain rejected');
select ok(not slf_internal.nickname_valid('管理员'),'reserved name rejected');
select ok(not slf_internal.nickname_valid('Ａｄｍｉｎ'),'normalized reserved name rejected');
select ok(not slf_internal.nickname_valid('a'||chr(8203)||'b'),'invisible character rejected');
select ok(not slf_internal.nickname_valid(repeat('a',31)),'length bound');
select is(slf_internal.link_path('https://github.com:443/user/repo?x=1#fragment'),'/user/repo','path without query or fragment');
select is(slf_internal.link_state('https://www.bilibili.com/video/BV1vYC2zEEZ8'),'pending','unlisted domain not automatically added');
insert into slf_internal.link_scope_rules(domain,scope,target,shape,state) values
 ('www.bilibili.com','path','/video/','bilibili_video','allow');
select is(slf_internal.link_state('https://www.bilibili.com/video/BV1vYC2zEEZ8'),'allow','scoped video allowed');
select is(slf_internal.link_state('https://www.bilibili.com/video/av123456'),'allow','another video automatically allowed');
select is(slf_internal.link_state('https://www.bilibili.com/video/XXXX'),'pending','invalid video ID');
select is(slf_internal.link_state('https://www.bilibili.com/read/cv123456'),'pending','other path not allowed');
select is(slf_internal.link_state('https://space.bilibili.com/123456'),'pending','other subdomain not allowed');
select is(slf_internal.link_state('https://www.bilibili.com.example.com/video/av123456'),'pending','lookalike not allowed');
select is(slf_internal.link_state('https://www.bilibili.com/video/../read/cv123456'),'pending','dot segment cannot bypass scope');
select is(slf_internal.link_state('https://www.bilibili.com/video/%61v123456'),'pending','encoded path cannot bypass scope');
select is(slf_internal.link_state('https://www.bilibili.com/video/av123456?next=https://example.com'),'pending','redirect query pending');
insert into slf_internal.link_scope_rules(domain,scope,target,state) values ('www.bilibili.com','exact','https://www.bilibili.com/video/av123456','blocked');
select is(slf_internal.link_state('https://www.bilibili.com/video/av123456'),'blocked','exact deny overrides path allow');
select is(slf_internal.link_state('https://www.bilibili.com/video/av123456?x=1'),'blocked','query cannot evade exact deny');
select is(slf_internal.link_state('https://www.bilibili.com/video/BV1vYC2zEEZ8'),'allow','other video unaffected');
select is(slf_internal.link_kind('https://github.com/u/r/releases/download/v1/patch.exe'),'download','direct file recognized');
select is(slf_internal.link_state('https://github.com/u/r/releases/download/v1/patch.exe'),'risk','download cannot be ordinary allow');
select is(slf_internal.link_kind('https://github.com/u/r/releases/latest'),'page','release page');
select is(slf_internal.link_state('https://github.com/u/r/releases/latest'),'allow','release page allowed');
select is(slf_internal.link_summary('https://github.com/u/r?token=secret'),'/u/r','summary excludes query');
select ok(not has_table_privilege('authenticated','slf_internal.link_scope_rules','INSERT'),'ordinary account cannot change rules');

select is(slf_internal.link_state('https://www.bilibili.com/video/av123456/'),'blocked','trailing slash cannot evade exact deny');
select is(slf_internal.link_kind('https://drive.google.com/uc?id=abc'),'unknown','unrecognized share host endpoint still forces warning');
select is(slf_internal.link_kind('https://drive.google.com/file/d/abc/view'),'share','known share page');
insert into auth.users(id,aud,role,email) values ('00000000-0000-0000-0000-000000000081','authenticated','authenticated','scoped-links@example.invalid');
insert into auth.identities(id,user_id,provider_id,provider,identity_data) values ('00000000-0000-0000-0000-000000000082','00000000-0000-0000-0000-000000000081','slf-scoped','github','{"sub":"slf-scoped","user_name":"slf-scoped"}');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000081","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_sharing_apply(0,'{"mode":"manual","statuses":[],"identity":"nickname","nickname":"https://example.com"}','[]')$$,'PT400','Invalid public nickname','old client write cannot bypass server nickname rule');
select is(public.slf_sharing_apply(0,'{"mode":"manual","statuses":[],"identity":"nickname","nickname":"小明汉化组"}','[{"appid":6101,"language":"zh-CN","status":"published","choice":"share","release_url":"https://github.com/u/r/releases/download/v1/patch.exe"},{"appid":6102,"language":"zh-CN","status":"published","choice":"share","release_url":"https://www.bilibili.com/video/BV1vYC2zEEZ8"},{"appid":6103,"language":"zh-CN","status":"published","choice":"share","release_url":"https://www.bilibili.com/read/cv123456"}]')->>'revision','1','registration unaffected by link type');
select set_config('test.slf_download_ref',(select link_ref::text from public.slf_community_projects where appid=6101),true);
select set_config('test.slf_pending_ref',(select link_ref::text from public.slf_community_projects where appid=6103),true);
select is(public.slf_link_classify_v2('https://www.bilibili.com/video/BV1vYC2zEEZ8')->>'state','allow','authenticated publisher classification');
reset role;
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select is(public.slf_catalog_link_details_v2(6101)->'rows'->0->>'link_kind','download','public type projection');
select is(public.slf_catalog_link_details_v2(6101)->'rows'->0->>'link_summary','/u/r/releases/download/v1/patch.exe','public download summary');
select is(public.slf_catalog_link_details_v2(6102)->'rows'->0->>'public_name','小明汉化组','safe custom name');
select is(public.slf_catalog_link_details_v2(6103)->'rows'->0->>'link_summary',null::text,'pending summary withheld');
select is(public.slf_catalog_link_details_v2(6103)->'rows'->0->>'link_kind',null::text,'pending kind withheld');
select throws_ok($$select public.slf_catalog_open_link(current_setting('test.slf_download_ref')::uuid)$$,'PT404','Link is not currently available','legacy endpoint denies forced-warning download');
select is(public.slf_catalog_open_link_v2(current_setting('test.slf_download_ref')::uuid)->>'kind','download','v2 client receives type');
select throws_ok($$select public.slf_catalog_open_link_v2(current_setting('test.slf_pending_ref')::uuid)$$,'PT404','Link is not currently available','pending cannot resolve');
select ok(not ((public.slf_catalog_link_details_v2(6101)->'rows'->0) ?| array['release_url','owner_id','project_id']),'no private identity or raw URL in projection');
reset role;


select is(slf_internal.github_release_page('https://github.com/u/r/releases/download/v1/patch.exe'),'https://github.com/u/r/releases/tag/v1','derive canonical GitHub release page');
select is(slf_internal.github_release_page('https://github.com/u/r/releases/download/v1/patch.exe?download=1#fragment'),'https://github.com/u/r/releases/tag/v1','derived page drops original query and fragment');
select is(slf_internal.github_release_page('https://github.com/u/r/releases/download/v%2F1/patch.exe'),null::text,'ambiguous encoded release not inferred');
select is(slf_internal.github_release_page('https://github.com.evil.example/u/r/releases/download/v1/patch.exe'),null::text,'lookalike host not inferred');
select is(slf_internal.github_release_page('https://github.com/u/r/archive/v1.zip'),null::text,'unrelated archive not inferred');
select is(slf_internal.link_canonical('https://github.com/u/r#?x=1'),'https://github.com/u/r','fragment cannot become query');
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select is(public.slf_catalog_link_details_v2(6101)->'rows'->0->>'has_release_page','true','shortcut enabled in public detail');
select is(public.slf_catalog_link_details_v2(6103)->'rows'->0->>'has_release_page','false','pending shortcut withheld');
select is(public.slf_catalog_release_page_v2(current_setting('test.slf_download_ref')::uuid)->>'url','https://github.com/u/r/releases/tag/v1','public reference resolves derived page');
select throws_ok($$select public.slf_catalog_release_page_v2(current_setting('test.slf_pending_ref')::uuid)$$,'PT404','Release page is not currently available','pending reference cannot resolve shortcut');
reset role;
insert into slf_internal.link_scope_rules(domain,scope,target,state) values ('github.com','exact','https://github.com/u/r/releases/tag/v1','blocked');
select is(slf_internal.link_state('https://github.com/U/R/releases/tag/v1'),'blocked','GitHub case alias cannot bypass deny');
set local role anon;
select is(public.slf_catalog_link_details_v2(6101)->'rows'->0->>'has_release_page','false','target deny hides shortcut');
select throws_ok($$select public.slf_catalog_release_page_v2(current_setting('test.slf_download_ref')::uuid)$$,'PT404','Release page is not currently available','target deny enforced on live resolution');
reset role;
delete from slf_internal.link_scope_rules where domain='github.com' and scope='exact';
insert into slf_internal.link_scope_rules(domain,scope,target,state) values ('github.com','exact','https://github.com/u/r/releases/download/v1/patch.exe','blocked');
set local role anon;
select throws_ok($$select public.slf_catalog_release_page_v2(current_setting('test.slf_download_ref')::uuid)$$,'PT404','Release page is not currently available','source deny enforced on live resolution');
reset role;
delete from slf_internal.link_scope_rules where domain='github.com' and scope='exact';
update public.slf_community_projects set visibility=false,public_name=null,release_url=null where appid=6101;
set local role anon;
select throws_ok($$select public.slf_catalog_release_page_v2(current_setting('test.slf_download_ref')::uuid)$$,'PT404','Release page is not currently available','revoked source reference cannot resolve shortcut');
reset role;


select is(slf_internal.link_kind('https://github.com/u/r?raw=1'),'download','download query is forced-warning type');
select is(slf_internal.link_kind('https://github.com/u/r?other=1'),'unknown','unrecognized query is not silently treated as page');
select is(slf_internal.link_state('https://github.com/u/r;alias'),'pending','ambiguous path delimiter not exposed');


-- Reconstruct a pre-Preview-2 legacy nickname in this rollback-only test.
-- Replay the migration's backfill statement, then exercise real public and write RPCs.
alter table public.slf_profiles disable trigger slf_validate_nickname;
update public.slf_profiles set nickname='https://example.com' where user_id='00000000-0000-0000-0000-000000000081';
alter table public.slf_profiles enable trigger slf_validate_nickname;
alter table public.slf_community_projects disable trigger slf_sanitize_nickname;
update public.slf_community_projects set public_name='https://example.com' where appid=6102;
alter table public.slf_community_projects enable trigger slf_sanitize_nickname;
update public.slf_community_projects q set public_name=null
where q.public_name is not null and exists(select 1 from public.slf_profiles p where p.user_id=q.owner_id and p.identity_mode='nickname' and not slf_internal.nickname_valid(p.nickname));
select is((select nickname from public.slf_profiles where user_id='00000000-0000-0000-0000-000000000081'),'https://example.com','legacy private nickname retained for correction');
select ok((select visibility from public.slf_community_projects where appid=6102),'backfill preserves publication visibility');
select is((select status from public.slf_community_projects where appid=6102),'published','backfill preserves publication status');
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select is(public.slf_catalog_details(6102)->'rows'->0->>'public_name',null::text,'legacy catalog hides invalid name');
select is(public.slf_catalog_link_details(6102)->'rows'->0->>'public_name',null::text,'Preview 1 catalog hides invalid name');
select is(public.slf_catalog_link_details_v2(6102)->'rows'->0->>'public_name',null::text,'Preview 2 catalog hides invalid name');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000081","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_sharing_apply(1,null,'[{"appid":6102,"language":"zh-CN","status":"published","choice":"share","release_url":"https://www.bilibili.com/video/BV1vYC2zEEZ8"}]')->>'revision','2','legacy account can update project without changing nickname');
select is(public.slf_sharing_apply(2,'{"mode":"manual","statuses":[],"identity":"nickname","nickname":"修复昵称"}','[]')->>'revision','3','legacy nickname can be corrected');
reset role;
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select is(public.slf_catalog_link_details_v2(6102)->'rows'->0->>'public_name','修复昵称','corrected nickname becomes public');
reset role;

select * from finish();
rollback;
