const assert=require('node:assert/strict');const {sharingEntry,sharingPreview,communityRoute}=require('../steam-library-localization-finder.user.js');
assert.deepEqual(sharingEntry(123,'zh-CN','汉化中','share'),{appid:123,language:'zh-CN',status:'translating',choice:'share',release_url:null});
assert.equal(sharingEntry(123,'zh-CN','汉化中','never','https://example.com').release_url,null);
assert.throws(()=>sharingEntry(123,'zh-CN','未处理','share'));
assert.throws(()=>sharingEntry(123,'zh-CN','汉化中','share','http://example.com'));
const local={'123':{status:'汉化中',note:'secret',repo:'https://private.example'},'124':{status:'待测试'},'125':{status:'待汉化'},'126':{status:'汉化中',deleted:true}};
const remote={projects:[{appid:124,language:'zh-CN',choice:'never'}]};
const p=sharingPreview(local,remote,{mode:'auto',statuses:['translating','testing']},'zh-CN');assert.equal(p.length,1);assert.equal(p[0].appid,123);assert.equal(p[0].release_url,null);assert(!JSON.stringify(p).includes('secret'));assert(!JSON.stringify(p).includes('private.example'));
assert.deepEqual(sharingPreview(local,remote,{mode:'off',statuses:['translating']},'zh-CN'),[]);
assert(communityRoute('/rest/v1/rpc/slf_sharing_apply','POST'));assert(!communityRoute('/rest/v1/slf_community_projects','POST'));
console.log('PASS: explicit sharing payload, never exclusion, preview, privacy, route allowlist');

const {sharingAutoEntries}=require('../steam-library-localization-finder.user.js');
const auto={mode:'auto',statuses:['translating','testing'],projects:[{appid:124,language:'zh-CN',choice:'never',visible:false},{appid:125,language:'zh-CN',choice:'share',visible:false},{appid:126,language:'zh-CN',choice:'inherit',visible:true,status:'translating'}]};
assert.deepEqual(sharingAutoEntries(auto,['123','124','125','126'],local,'zh-CN'),[{appid:123,language:'zh-CN',status:'translating'},{appid:126,language:'zh-CN',status:null}]);
assert.deepEqual(sharingAutoEntries({...auto,mode:'off'},['123'],local,'zh-CN'),[]);
assert(communityRoute('/rest/v1/rpc/slf_sharing_auto','POST'));assert(communityRoute('/rest/v1/rpc/slf_sharing_revoke','POST'));
console.log('PASS: automatic payload minimal, never excluded, hidden manual not republished, delete withdrawal');

assert.deepEqual(sharingPreview({'123':{status:'已忽略'}},{projects:[{appid:123,language:'zh-CN',choice:'inherit',visible:true,status:'translating'}]},{mode:'auto',statuses:['translating']},'zh-CN'),[{appid:123,language:'zh-CN',status:null,choice:'inherit',release_url:null}]);
