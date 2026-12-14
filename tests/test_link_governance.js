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
