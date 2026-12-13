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

const {quickProjectStatus,sharingDefaultLanguage,sharingLink}=require('../steam-library-localization-finder.user.js');
assert.equal(quickProjectStatus('未处理'),'待汉化');assert.equal(quickProjectStatus('待汉化'),'未处理');for(const st of ['汉化中','待测试','已完成','已发布','已忽略',null])assert.equal(quickProjectStatus(st),null);
assert.equal(sharingDefaultLanguage({uid:'u',lang:'zh-TW'},'u'),'zh-TW');assert.equal(sharingDefaultLanguage({uid:'v',lang:'zh-TW'},'u'),'zh-CN');
assert.equal(sharingLink('none','https://private.example','https://example.com'),'');assert.equal(sharingLink('own',' https://example.com/release ','https://other.example'),'https://example.com/release');assert.equal(sharingLink('custom','https://private.example','https://public.example'),'https://public.example');assert.throws(()=>sharingLink('own','','https://other.example'));assert.throws(()=>sharingLink('custom','https://private.example',''));
console.log('PASS: safe star transitions, account-scoped default language, explicit link source selection');

const {normalizedOwnLink}=require('../steam-library-localization-finder.user.js');
assert.equal(normalizedOwnLink('github.com/owner/repo'),'https://github.com/owner/repo');assert.equal(normalizedOwnLink('http://example.com'),'');assert.equal(normalizedOwnLink(''),'');
const linkState={mode:'auto',statuses:['translating'],link_policy:'own',projects:[{appid:123,language:'zh-CN',visible:true,status:'translating',choice:'inherit',link_choice:'inherit',release_url:'https://old.example'},{appid:124,language:'zh-CN',visible:true,status:'translating',choice:'inherit',link_choice:'none'}]};
assert.deepEqual(sharingAutoEntries(linkState,['123','124','125'],{'123':{status:'汉化中',repo:'github.com/a/b'},'124':{status:'汉化中',repo:'https://private.example'},'125':{status:'汉化中',repo:''}},'zh-CN'),[{appid:123,language:'zh-CN',status:'translating',own_link:'https://github.com/a/b'},{appid:125,language:'zh-CN',status:'translating',own_link:null}]);
assert.equal(sharingPreview({'123':{status:'汉化中',repo:''}}, {projects:[]},{mode:'auto',statuses:['translating'],link_policy:'own'},'zh-CN')[0].release_url,null);
console.log('PASS: opt-in default link, missing link fallback, individual exception, normalized bare domain');

const {cloudFailure}=require('../steam-library-localization-finder.user.js');assert.equal(cloudFailure(409,{message:'Conflict'}).limited,false);assert.equal(cloudFailure(422,{message:'Validation Failed'}).limited,false);assert.equal(cloudFailure(422,{message:'secondary rate limit'},'Retry-After: 120\r\n',1000).until,121000);assert(!cloudFailure(422,{message:'secret_token_private'}).message.includes('secret_token'));
