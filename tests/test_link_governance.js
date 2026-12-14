const assert=require('node:assert/strict');
const userscript=require('../steam-library-localization-finder.user.js');
const catalog=require('../docs/community/catalog.js');
for(const [name,m] of [['userscript',userscript],['standalone catalog',catalog]]){
const rules=m.cleanLinkRules([{domain:'github.com',state:'allow'},{domain:'pan.baidu.com',state:'risk'},{domain:'bit.ly',state:'blocked'}]);
assert.equal(m.linkHost('https://GitHub.com:443/a/b'),'github.com');
for(const u of ['http://github.com/a','https://github.com@evil.example','https://github.com:444/x','https://github.com./x','https://127.0.0.1/','https://github.com\\@evil.example/a','https://github.com/%20 x','https://github.com/中'])assert.equal(m.linkHost(u),'',u);
assert.equal(m.linkClass('https://github.com.evil.example/x',rules).state,'pending');assert.equal(m.linkClass('https://github.com/a',rules).state,'allow');assert.equal(m.linkClass('https://pan.baidu.com/s/test',rules).state,'risk');assert.equal(m.linkClass('https://bit.ly/x',rules).state,'blocked');assert.equal(m.linkClass('https://github.com/a',null).state,'pending');
assert.throws(()=>m.cleanLinkRules([{domain:'github.com',state:'allow'},{domain:'github.com',state:'risk'}]));
const ref='00000000-0000-0000-0000-000000000123',r={language:'zh-CN',status:'published',public_name:null,has_link:true,confirmed_at:new Date().toISOString(),link_state:'allow',link_domain:'github.com',link_ref:ref},d={version:'1',more:false,rows:[r]};
assert.equal(m.catLinkDetails(d).rows[0].link_ref,ref);assert.throws(()=>m.catLinkDetails({...d,rows:[{...r,link_state:'pending'}]}));assert.throws(()=>m.catLinkDetails({...d,rows:[{...r,release_url:'https://github.com/x'}]}));
assert.equal(m.resolvedLink({url:'https://github.com/a',state:'allow',domain:'github.com'}).domain,'github.com');assert.throws(()=>m.resolvedLink({url:'https://evil.example/a',state:'allow',domain:'github.com'}));assert.throws(()=>m.resolvedLink({url:'https://github.com/a',state:'blocked',domain:'github.com'}));
const risk={state:'risk',domain:'pan.baidu.com'};assert(m.visitorNeedsWarning(risk,m.cleanVisitorPref(null)));assert(!m.visitorNeedsWarning(risk,m.cleanVisitorPref({mode:'once',seen:['pan.baidu.com']})));assert(m.visitorNeedsWarning(risk,m.cleanVisitorPref({mode:'once',seen:['mega.nz']})));assert(!m.visitorNeedsWarning(risk,m.cleanVisitorPref({mode:'never'})));
if(name==='userscript'){assert(m.communityRoute('/rest/v1/rpc/slf_catalog_open_link','POST'));assert(m.communityRoute('/rest/v1/rpc/slf_link_rules','POST'));}
for(const state of ['pending','blocked','none']){
 const row={...r,has_link:state!=='none',link_state:state,link_domain:null,link_ref:null};
 assert.equal(m.catLinkDetails({...d,rows:[row]}).rows[0].link_ref,null);
 assert.throws(()=>m.catLinkDetails({...d,rows:[{...row,link_domain:'github.com'}]}));
 assert.throws(()=>m.catLinkDetails({...d,rows:[{...row,link_ref:ref}]}));
}
for(const state of ['allow','risk']){
 assert.throws(()=>m.catLinkDetails({...d,rows:[{...r,link_state:state,link_ref:null}]}));
 assert.throws(()=>m.catLinkDetails({...d,rows:[{...r,link_state:state,link_domain:'https://github.com'}]}));
}
console.log('PASS: '+name+' exact domain policy, blocked/pending projection, URL revalidation, visitor warning preferences');
}


for(const [name,m] of [['userscript',userscript],['standalone catalog',catalog]]){
 const ref='00000000-0000-0000-0000-000000000123';
 const row={language:'zh-CN',status:'published',public_name:null,has_link:true,confirmed_at:new Date().toISOString(),link_state:'risk',link_domain:'github.com',link_ref:ref,link_kind:'download',link_summary:'/user/repo/releases/download/v1/patch.exe',has_release_page:true};
 const data={version:'1',more:false,rows:[row]};
 assert.equal(m.catLinkDetailsV2(data).rows[0].link_kind,'download');
 for(const state of ['pending','blocked','none']){
  const hidden={...row,has_link:state!=='none',link_state:state,link_domain:null,link_ref:null,link_kind:null,link_summary:null,has_release_page:false};
  assert.equal(m.catLinkDetailsV2({...data,rows:[hidden]}).rows[0].link_summary,null);
  assert.throws(()=>m.catLinkDetailsV2({...data,rows:[{...hidden,link_summary:'secret'}]}));
 }
 assert.throws(()=>m.catLinkDetailsV2({...data,rows:[{...row,link_kind:'unexpected'}]}));
 assert.throws(()=>m.catLinkDetailsV2({...data,rows:[{...row,link_summary:'x'.repeat(98)}]}));
 for(const kind of ['download','unknown'])for(const mode of ['always','once','never']){
  const link=m.resolvedLinkV2({domain:'github.com',state:'risk',url:'https://github.com/u/r/releases/download/v1/file.exe',kind});
  assert(m.visitorNeedsWarning(link,m.cleanVisitorPref({mode,seen:['github.com']})));
 }
 for(const n of ['小明汉化组','newbility','汉化组_01','官方中文汉化组'])assert(m.nicknameValid(n),n);
 for(const n of ['','https://example.com','example.com','www.example.com','管理员','官方管理员','Ａｄｍｉｎ','a\u200bb','<script>','x'.repeat(31)])assert(!m.nicknameValid(n),n);
 console.log('PASS: '+name+' Preview 2 summary validation, forced warnings and nickname rules');
}

for(const [name,m] of [['userscript',userscript],['standalone catalog',catalog]]){
 const valid={domain:'github.com',state:'allow',kind:'page',url:'https://github.com/user/project/releases/tag/v1.0'};
 assert.equal(m.resolvedReleasePage(valid).url,valid.url);
 for(const url of ['https://github.com.evil.example/user/project/releases/tag/v1','https://github.com/user/project/releases/download/v1/file.exe','https://github.com/user/project/releases/tag/v1?next=x','https://github.com/user/project/releases/tag/v1#x','https://github.com/user/../releases/tag/v1','https://github.com/user/project/releases/tag/%2e%2e'])assert.throws(()=>m.resolvedReleasePage({...valid,url}),url);
 assert.throws(()=>m.resolvedReleasePage({...valid,state:'blocked'}));
 assert.throws(()=>m.resolvedReleasePage({...valid,kind:'download'}));
 const row={language:'zh-CN',status:'published',public_name:null,has_link:true,confirmed_at:new Date().toISOString(),link_state:'risk',link_domain:'github.com',link_ref:'00000000-0000-0000-0000-000000000123',link_kind:'download',link_summary:'/user/project/releases/download/v1/patch.exe',has_release_page:true};
 const data={version:'1',more:false,rows:[row]};
 assert(m.catLinkDetailsV2(data).rows[0].has_release_page);
 for(const bad of [{has_release_page:'true'},{link_kind:'page'},{link_domain:'gitlab.com'},{link_state:'pending',link_domain:null,link_ref:null,link_kind:null,link_summary:null}])assert.throws(()=>m.catLinkDetailsV2({...data,rows:[{...row,...bad}]}));
 if(name==='userscript')assert(m.communityRoute('/rest/v1/rpc/slf_catalog_release_page_v2','POST'));
 console.log('PASS: '+name+' validates derived release page and shortcut metadata');
}
