'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),m=require('../docs/admin/admin.js');
(async()=>{
 assert.deepEqual(m.readIdentity({github_id:'4529925',role:'superadmin'}),{github_id:'4529925',role:'superadmin',github_username:null,github_display_name:null});
 for(const x of [{github_id:'name',role:'superadmin'},{github_id:'1',role:'owner'},null])assert.throws(()=>m.readIdentity(x));
 assert(m.can('reviewer','cases'));assert(m.can('reviewer','unknown'));assert(!m.can('reviewer','rules'));assert(!m.can('admin','roles'));assert(m.can('superadmin','audit'));assert(!m.can('user','cases'));
 assert.equal(m.callbackURL('http://localhost:18765','/admin/'),'http://localhost:18765/admin/');assert.equal(m.callbackURL('https://newbility.github.io','/Steam_Library_Localization_Finder/admin/'),'https://newbility.github.io/Steam_Library_Localization_Finder/admin/');assert.throws(()=>m.callbackURL('https://example.com','/admin/'));assert.throws(()=>m.callbackURL('http://localhost:18766','/admin/'));assert(m.adminRoute('/rest/v1/rpc/slf_admin_role_set'));assert(!m.adminRoute('/rest/v1/slf_profiles'));assert(!m.adminRoute('https://other.example/'));
 assert.deepEqual(m.rulePayload('www.bilibili.com','path','/video/','bilibili_video','allow'),{p_domain:'www.bilibili.com',p_scope:'path',p_target:'/video/',p_shape:'bilibili_video',p_state:'allow'});
 assert.throws(()=>m.rulePayload('github.com','exact','https://evil.example/a','prefix','allow'));
 assert.throws(()=>m.rulePayload('github.com','path','/x','prefix','allow'));
 assert.throws(()=>m.rulePayload('github.com','path','/x//y/','prefix','allow'));
 let called=0;const response=await m.request('/rest/v1/rpc/slf_admin_me',{},'fake-test-token',async(url,options)=>{called++;assert.equal(new URL(url).hostname,'kiwzqsxlcfjucrygmooc.supabase.co');assert.equal(options.headers.Authorization,'Bearer fake-test-token');assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');assert.equal(options.cache,'no-store');return {ok:true,status:200,text:async()=>JSON.stringify({github_id:'1',role:'admin'})};});assert.equal(response.role,'admin');assert.equal(called,1);
 await assert.rejects(m.request('/rest/v1/slf_profiles',{},'token',()=>{throw Error('unexpected request');}),/拒绝/);
 const src=fs.readFileSync('docs/admin/admin.js','utf8'),html=fs.readFileSync('docs/admin/index.html','utf8');assert(!src.includes('localStorage'));assert(!src.includes('service_role'));assert(!src.includes('innerHTML'));assert(html.includes("script-src 'self'"));assert(html.includes('no-referrer'));assert(src.includes('code_challenge_method'));assert(src.includes("sessionStorage.removeItem(PENDING)"));

 const rules=[{domain:'github.com',scope:'domain',target:'github.com',shape:'prefix',state:'allow'},{domain:'www.bilibili.com',scope:'path',target:'/video/',shape:'bilibili_video',state:'allow'},{domain:'115.com',scope:'domain',target:'115.com',shape:'prefix',state:'risk'},{domain:'1drv.ms',scope:'domain',target:'1drv.ms',shape:'prefix',state:'blocked'},{domain:'github.com',scope:'exact',target:'https://github.com/u/r',shape:'prefix',state:'blocked'}];
 assert.deepEqual(m.ruleCounts(rules),{all:5,allow:2,risk:1,blocked:2});
 assert.equal(m.filterRules(rules,'B站','all','path').length,1);
 assert.equal(m.filterRules(rules,'115网盘','risk','domain').length,1);
 assert.equal(m.filterRules(rules,'github','blocked','exact').length,1);
 assert.equal(m.filterRules(rules,'github','risk','all').length,0);
 assert.equal(m.filterRules(rules,'/VIDEO/','allow','path').length,1);
 assert.throws(()=>m.ruleRows([{...rules[0],state:'unknown'}]));
 const hundred=Array.from({length:100},(_,i)=>({...rules[0],domain:'site'+i+'.example'}));let offsets=[];
 const batch=await m.loadRuleBatch(async({p_offset})=>{offsets.push(p_offset);return p_offset===0?hundred:rules;});assert.deepEqual(offsets,[0,100]);assert.equal(batch.rows.length,105);assert.equal(batch.next,null);assert.equal(m.filterRules(batch.rows,'115网盘').length,1);
 const bounded=await m.loadRuleBatch(async()=>hundred,0,1);assert.equal(bounded.next,100);assert.equal(bounded.truncated,false);
 const end=await m.loadRuleBatch(async()=>hundred,10000,1);assert.equal(end.next,null);assert.equal(end.truncated,true);
 console.log('PASS: categorized rule counts, Chinese platform search, combined scope filters and bounded cross-page loading');


 assert.equal(m.beijingTime('2026-12-15T02:17:17.769707+00:00'),'2026-12-15 10:17:17（北京时间）');
 assert.equal(m.beijingTime('2026-12-14T16:00:00Z'),'2026-12-15 00:00:00（北京时间）');
 assert.equal(m.beijingTime('2026-12-15T10:17:17+08:00'),'2026-12-15 10:17:17（北京时间）');
 for(const v of [null,'invalid','2026-12-15T02:17:17'])assert.equal(m.beijingTime(v),'时间未知');
 const audit=m.auditSummary({action:'rule_allow',target:'/video/',reason:'测试',before_data:null,after_data:{domain:'www.bilibili.com',scope:'path',shape:'bilibili_video',state:'allow'}});
 assert.equal(audit.title,'设置允许规则 · /video/');assert(audit.lines.includes('状态变更：无原规则 → 允许'));assert(audit.lines.includes('路径类型：B站有效视频标识'));
 assert(m.auditSummary({action:'rule_remove',target:'/video/',before_data:{state:'allow'},after_data:{state:'remove'}}).lines.includes('状态变更：允许 → 已删除规则'));
 assert(m.auditSummary({action:'bootstrap',target:'1',reason:'Explicit initial SQL Editor bootstrap',before_data:null,after_data:{role:'superadmin'}}).lines.includes('角色变更：无原角色 → 超级管理员'));
 assert(m.supportsVideoShape('www.bilibili.com','path','/video/'));assert(!m.supportsVideoShape('github.com','path','/video/'));assert(!m.supportsVideoShape('www.bilibili.com','domain','/video/'));assert(!m.supportsVideoShape('www.bilibili.com','path','/read/'));
 assert.throws(()=>m.rulePayload('github.com','path','/video/','bilibili_video','allow'));
 console.log('PASS: Beijing timestamps, Chinese audit summary and contextual path types');


 const rule=m.rulePayload('www.bilibili.com','path','/video/','prefix','allow');let checks=0;
 const check=async v=>{checks++;assert.deepEqual(v,rule);return {candidate_count:2};};
 await assert.rejects(m.prepareRuleSave(rule,'   ',null,check),/填写操作理由/);assert.equal(checks,0);
 const prepared=await m.prepareRuleSave(rule,'修改匹配方式',null,check);assert.equal(checks,1);assert.equal(prepared.preview.count,2);assert.equal(prepared.payload.p_reason,'修改匹配方式');
 await m.prepareRuleSave(rule,'另一条理由',prepared.preview,check);assert.equal(checks,1);
 const changed={...rule,p_state:'remove'};await m.prepareRuleSave(changed,'撤销测试',prepared.preview,async v=>{assert.equal(v.p_state,'remove');checks++;return {candidate_count:2};});assert.equal(checks,2);
 await assert.rejects(m.prepareRuleSave(rule,'测试',null,async()=>({candidate_count:-1})),/影响范围响应无效/);
 assert.equal(m.checkedRuleReason('行一\r\n行二'),'行一\n行二');
 assert.throws(()=>m.checkedRuleReason('a'.repeat(1001)));assert.throws(()=>m.checkedRuleReason('a\tb'));
 console.log('PASS: rule save requires reason, automatically previews new or changed rule, validates preview count and reuses matching preview');


 const named=m.readIdentity({github_id:'4529925',role:'superadmin',github_username:'newbility',github_display_name:'个人名称'});
 assert.equal(m.identityLabel(named.github_id,named),'@newbility · 个人名称 · GitHub ID 4529925');
 assert.equal(m.identityLabel('1',{github_username:'example',github_display_name:'Example'}),'@example · GitHub ID 1');
 assert.equal(m.identityLabel('1',{github_username:'fake name',github_display_name:'\u202efake'}),'GitHub ID 1');
 assert.equal(m.identityLabel('1',null),'GitHub ID 1');
 assert.equal(m.readIdentityLookup({github_id:'1',role:null,github_username:'example'},'1').role,null);
 assert.throws(()=>m.readIdentityLookup({github_id:'2',role:'reviewer'},'1'));
 assert.throws(()=>m.readIdentityLookup({github_id:'1',role:'owner'},'1'));
 assert(m.adminRoute('/rest/v1/rpc/slf_admin_identity_lookup'));
 console.log('PASS: GitHub display identity and exact-ID authorization confirmation');


 const sanctionCase='00000000-0000-0000-0000-000000000321';
 assert.deepEqual(m.sanctionOptions('reviewer',true).map(x=>x[0]),['warning','report','link']);
 assert.deepEqual(m.sanctionOptions('reviewer',false),[]);
 assert.equal(m.sanctionPayload('superadmin',null,'123','community','permanent','reason').p_days,null);
 assert.equal(m.sanctionPayload('reviewer',sanctionCase,null,'link','1','reason').p_days,1);
 assert.equal(m.sanctionPayload('admin',null,'123','warning','7','reason').p_days,null);
 for(const args of [['admin',null,'123','community','permanent','reason'],['reviewer',null,'123','warning','1','reason'],['reviewer',sanctionCase,null,'link','2','reason'],['admin',null,'123','registration','31','reason'],['superadmin',null,'123','link','permanent','reason'],['admin',sanctionCase,'123','report','7','reason'],['admin',null,'123','report','0','reason'],['admin',null,'123','report','7',' ']])assert.throws(()=>m.sanctionPayload(...args));
 assert(m.can('reviewer','appeals'));assert(m.can('admin','sanctions'));assert(m.adminRoute('/rest/v1/rpc/slf_admin_sanction_issue'));assert(m.adminRoute('/rest/v1/rpc/slf_admin_appeal_decide'));
 console.log('PASS: sanction role policy, scope, duration and explicit target validation');


 assert(m.adminErrorMessage(404,'GitHub account must sign in first').includes('未找到该 GitHub 账号的社区登录记录'));
 assert(m.adminErrorMessage(403,'Independent higher administrator required').includes('不能处罚本人'));
 assert(m.adminErrorMessage(403,'Independent appeal reviewer required').includes('原处罚人不能驳回'));
 assert(!m.adminErrorMessage(500,'secret database internal detail').includes('secret'));
 assert(!m.adminErrorMessage(400,'constructor').includes('function'));
 assert(m.adminSessionError({status:403,serverMessage:'Administrator permission required'}));
 assert(m.adminSessionError({status:401}));assert(!m.adminSessionError({status:403,serverMessage:'Independent higher administrator required'}));
 await assert.rejects(m.request('/rest/v1/rpc/slf_admin_sanction_target',{},'fake',async()=>({ok:false,status:404,json:async()=>({message:'GitHub account must sign in first'})})),e=>e.status===404&&e.serverMessage==='GitHub account must sign in first'&&e.message.includes('社区登录记录'));
 await assert.rejects(m.request('/rest/v1/rpc/slf_admin_sanction_target',{},'fake',async()=>({ok:false,status:403,json:async()=>({message:'Independent higher administrator required'})})),e=>!m.adminSessionError(e)&&e.message.includes('不能处罚本人'));
 console.log('PASS: Chinese admin API errors and authorization/session distinction');

 console.log('PASS: admin role presentation, fixed endpoint transport, safe rule payloads, PKCE and session storage boundaries');
})().catch(e=>{console.error(e);process.exitCode=1;});
