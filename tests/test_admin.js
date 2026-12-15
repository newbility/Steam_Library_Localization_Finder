'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),m=require('../docs/admin/admin.js');
(async()=>{
 assert.deepEqual(m.readIdentity({github_id:'4529925',role:'superadmin'}),{github_id:'4529925',role:'superadmin'});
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

 console.log('PASS: admin role presentation, fixed endpoint transport, safe rule payloads, PKCE and session storage boundaries');
})().catch(e=>{console.error(e);process.exitCode=1;});
