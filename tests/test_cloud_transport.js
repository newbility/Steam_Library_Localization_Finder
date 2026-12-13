// Mock GitHub transport and browser storage. No real account or token is used.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync(__dirname+'/../steam-library-localization-finder.user.js','utf8');
const me='76561198000000001',cfg={repo:'Alice/SLF_Data',token:'github_pat_'+('x'.repeat(40)),id:12,ownerId:7,branch:'main',auto:false};
const store=new Map(),calls=[],fake={private:true,visibility:'private',owner:{type:'User',id:7},id:12,default_branch:'main',full_name:cfg.repo,permissions:{push:true}};
let remote=null,publicRepo=false,allowConfirm=true,forceConflict=false,changeConfigBeforeWrite=false,editDuringWrite=false,auth401=false,force422=false,forceRate=false;
const context={console,URL,TextEncoder,TextDecoder,crypto:globalThis.crypto,btoa,atob,setTimeout:(fn,ms)=>setTimeout(fn,ms<=5000?0:ms),clearTimeout,setInterval,clearInterval,navigator:{},confirm:()=>allowConfirm,GM_getValue:(k,d)=>store.has(k)?structuredClone(store.get(k)):d,GM_setValue:async(k,v)=>{store.set(k,structuredClone(v));if(editDuringWrite&&k.includes(me)&&!k.startsWith('slf-github-')){editDuringWrite=false;api.edit('second edit while saving');}},GM_xmlhttpRequest:o=>{calls.push({method:o.method,url:o.url,anonymous:o.anonymous,redirect:o.redirect,body:o.data&&JSON.parse(o.data)});let status=200,data=null;const p=new URL(o.url).pathname;
if(p==='/repos/Alice/SLF_Data'){data={...fake,private:!publicRepo,visibility:publicRepo?'public':'private'};if(changeConfigBeforeWrite){store.set('slf-github-config-v1:'+me,{...cfg,auto:false,token:'github_pat_'+('y'.repeat(40))});changeConfigBeforeWrite=false;}}
else if(p.endsWith('/contents'))data=[{name:'README.md'}];
else if(o.method==='GET'){if(remote)data={type:'file',encoding:'base64',sha:remote.sha,content:remote.content,size:1};else status=404;}
else if(o.method==='PUT'){const b=JSON.parse(o.data);if(force422){status=422;data={message:'Validation Failed'};}else if(forceRate){status=422;data={message:'secondary rate limit'};}else if(forceConflict){forceConflict=false;status=409;remote.sha='b'.repeat(40);}else{assert.equal(b.sha,remote?.sha);remote={content:b.content,sha:'c'.repeat(40)};status=200;data={content:{sha:remote.sha}};}}
if(auth401){status=401;data=null;}queueMicrotask(()=>o.onload({status,responseText:JSON.stringify(data),finalUrl:o.url,responseHeaders:'GitHub-Authentication-Token-Expiration: 2027-12-12 00:00:00 UTC\r\n'}));return {abort(){}};}};
const hook=String.raw`
currentSteamID=()=>account;render=()=>{};renderFilters=()=>{};
readProtectedStores=async me=>({idOKay:true,gmOKay:true,latest:copy(storageBase)});
put=async()=>{};
withStorageLock=async(me,fn)=>fn();
globalThis.api={cloudSync,cloudScope,cloudEncode,cloudDecode,cloudPayload,blankProtected,projectRecord,
init(me){account=me;opened=true;storageReady=true;applyLocal(blankProtected(me));},
edit(note){records['123']=projectRecord({status:'汉化中',note,rev:records['123']?.rev||0,changed:new Date().toISOString()});},
get(){return copy(records);},filter(q){filters.q=q;return saveLocalFilters();},query(){return filters.q;},snapshot(){return draftProtected(account);},status(){return cloudStatus;},resetBackoff(){cloudBackoff=0;},health:cloudHealth,clearCooldown:async(c)=>cloudHealthUpdate(account,c,{cooldown:0}),refresh:cloudRefreshStatus,clearHealthMemory(){cloudHealthMemory.clear();}};
`;
vm.createContext(context);const entry=src.lastIndexOf("if(location.origin==='https://newbility.github.io'");assert(entry>0);vm.runInContext(src.slice(0,entry)+hook+'\n})();',context);
const api=context.api;
(async()=>{api.init(me);await api.cloudSync();assert.equal(calls.length,0);store.set('slf-github-config-v1:'+me,cfg);await api.cloudSync();assert.equal(calls.length,0);
api.edit('first');allowConfirm=false;await api.cloudSync(true);assert(!calls.some(c=>c.method==='PUT'));allowConfirm=true;
await api.cloudSync(true);assert.equal(calls.filter(c=>c.method==='PUT').length,1);assert(calls.every(c=>c.anonymous&&c.redirect==='error'&&new URL(c.url).origin==='https://api.github.com'));
let scope=await api.cloudScope(me,cfg.id);let p=await api.cloudDecode(remote.content,me,scope);assert.equal(p.records['123'].note,'first');
const writes=()=>calls.filter(c=>c.method==='PUT').length;
let n=writes();await api.cloudSync(true);assert.equal(writes(),n);const callsBeforeFilter=calls.length;await api.filter('Game B');assert.equal(calls.length,callsBeforeFilter);assert.equal(store.get('slf-local-filters-v1:'+me).q,'Game B');const legacy=await api.cloudDecode(remote.content,me,scope);legacy.filters.q='Game A';const legacyPayload=api.cloudPayload(legacy,scope);legacyPayload.filters.q='Game A';remote.content=await api.cloudEncode(legacyPayload);await api.cloudSync(true);assert.equal(writes(),n);assert.equal(api.query(),'Game B');assert(!api.status().includes('存在未同步'));
publicRepo=true;api.edit('blocked');await api.cloudSync(true);assert.equal(writes(),n);assert(api.status().includes('未同步'));publicRepo=false;
forceConflict=true;await api.cloudSync(true);assert.equal(writes(),n+2);assert.equal(calls.filter(c=>c.method==='PUT').at(-1).body.sha,'b'.repeat(40));assert.equal(api.query(),'Game B');
n=writes();changeConfigBeforeWrite=true;api.edit('config changed');await api.cloudSync(true);assert.equal(writes(),n);
store.set('slf-github-config-v1:'+me,cfg);
api.edit('first edit before save');editDuringWrite=true;await api.cloudSync(true);assert.equal(api.get()['123'].note,'second edit while saving');
// 401 pauses both automatic and manual calls; persistence survives memory reset.
store.set('slf-github-config-v1:'+me,{...cfg,auto:true});api.resetBackoff();auth401=true;await api.cloudSync();assert(api.status().includes('认证失效'));assert(api.status().includes('最后成功同步'));assert((await api.health(me,cfg)).blocked);
let count=calls.length;await api.cloudSync(true);await api.cloudSync();assert.equal(calls.length,count);
api.clearHealthMemory();await api.refresh();assert(api.status().includes('认证失效'));await api.cloudSync(true);assert.equal(calls.length,count);
auth401=false;const next={...cfg,auto:true,token:'github_pat_'+('z'.repeat(40))};store.set('slf-github-config-v1:'+me,next);api.resetBackoff();await api.cloudSync();assert(calls.length>count);assert(!(await api.health(me,next)).blocked);assert(!api.status().includes('认证失效'));console.log('PASS: persistent 401 stop, last success, replacement credential isolation and resume');
// Legacy encrypted settings must not access GitHub; existing encrypted files must not be overwritten.
let oldRemote=remote, before=calls.length;
store.set('slf-github-config-v1:'+me,{...next,encrypted:true});await api.cloudSync(true);await api.cloudSync();assert.equal(calls.length,before);assert(api.status().includes('旧测试版加密配置'));
store.set('slf-github-config-v1:'+me,next);remote={sha:'d'.repeat(40),content:Buffer.from(JSON.stringify({format:'slf-cloud-1-encrypted',scope,data:'legacy'})).toString('base64')};
let beforeWrites=writes();await api.cloudSync(true);assert.equal(writes(),beforeWrites);assert(api.status().includes('旧测试版加密备份'));remote=oldRemote;
console.log('PASS: old encrypted configuration disabled and encrypted remote file never overwritten');
remote=oldRemote;store.set('slf-github-config-v1:'+me,next);api.edit('422 test');force422=true;let q=writes();await api.cloudSync(true);assert.equal(writes(),q+1);assert(api.status().includes('HTTP 422'));assert((await api.health(me,next)).cooldown>Date.now());let all=calls.length;api.clearHealthMemory();await api.cloudSync(true);assert.equal(calls.length,all);await api.clearCooldown(next);force422=false;forceRate=true;await api.cloudSync(true);assert(api.status().includes('频率受限'));assert((await api.health(me,next)).diagnostics.length>=2);forceRate=false;console.log('PASS: 422 stops retry, persisted cooldown, sanitized diagnostics');
console.log('PASS: mocked GitHub transport: opt-in, first confirmation, no redundant PUT, private recheck, SHA conflict retry, config change and edit during persistence');
})().catch(e=>{console.error(e);process.exitCode=1;});
