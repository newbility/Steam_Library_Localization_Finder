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
 console.log('PASS: admin role presentation, fixed endpoint transport, safe rule payloads, PKCE and session storage boundaries');
})().catch(e=>{console.error(e);process.exitCode=1;});
