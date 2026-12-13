// Simulated browser storage and server revisions; no real credentials.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync(__dirname+'/../steam-library-localization-finder.user.js','utf8');
const me='76561198000000001',uid='00000000-0000-0000-0000-000000000031',other='00000000-0000-0000-0000-000000000032';
const mem=new Map(),calls=[],locks=new Map();let remote={revision:1,mode:'auto',statuses:['translating','testing'],identity:'anonymous',nickname:'',projects:[]},offline=false,sessionUid=uid,rate=false;
const context={console,URL,TextEncoder,TextDecoder,crypto:globalThis.crypto,btoa,atob,confirm:()=>true,
setTimeout:()=>1,clearTimeout:()=>{},setInterval:()=>1,clearInterval:()=>{},
navigator:{locks:{request:(key,opt,fn)=>{const job=(locks.get(key)||Promise.resolve()).then(fn);locks.set(key,job.catch(()=>{}));return job;}}},
GM_getValue:(k,d)=>mem.has(k)?structuredClone(mem.get(k)):d,GM_setValue:(k,v)=>mem.set(k,structuredClone(v))};
const hook="currentSteamID=()=>account;\ncommunityCurrent=async()=>({uid:globalThis.sessionUid(),access_token:'mock'});\ncommunityRequest=async(c,path,method,body,token)=>globalThis.mockRequest(path,body,token);\nglobalThis.api={sharingQueueChanges,sharingQueueRevoke,sharingFlush,sharingWrite,sharingStop,sharingDeviceKey,\ninit(me){account=me;opened=true;storageReady=true;records={};},\nedit(id,status,note=''){records[id]={status,note,repo:'https://private.example'};},\nclose(){opened=false;sharingStop();},open(){opened=true;},notice(){return sharingNotice;},clearCooldown(){sharingRetryUntil=0;}};\n";

context.sessionUid=()=>sessionUid;
context.mockRequest=async(path,body,token)=>{assert.equal(token,'mock');calls.push({path,body:structuredClone(body)});if(offline)throw Error('offline');if(rate)throw Object.assign(Error('rate'),{status:429});if(path.endsWith('slf_sharing_revoke')){remote.revision++;if(body.p_all)remote.mode='off';remote.projects=remote.projects.map(p=>body.p_all||body.p_entries.some(e=>e.appid===p.appid&&e.language===p.language)?{...p,visible:false,choice:'never'}:p);return structuredClone(remote);}
if(body.p_revision!==remote.revision)throw Object.assign(Error('conflict'),{status:409});
if(path.endsWith('slf_sharing_auto')){for(const e of body.p_entries){assert.deepEqual(Object.keys(e).sort(),['appid','language','status']);const old=remote.projects.find(p=>p.appid===e.appid&&p.language===e.language);if(old?.choice==='never')continue;if(old){old.status=e.status;old.visible=!!e.status;}else remote.projects.push({...e,choice:'inherit',visible:!!e.status});}remote.revision++;return structuredClone(remote);}
if(path.endsWith('slf_sharing_apply')){remote.revision++;return structuredClone(remote);}throw Error('unexpected path');};
vm.createContext(context);const entry=src.lastIndexOf("if(location.origin==='https://newbility.github.io'");assert(entry>0);vm.runInContext(src.slice(0,entry)+hook+'\n})();',context);
const api=context.api,key=api.sharingDeviceKey(me),sessionKey='slf-community-session-v1:'+me;
function device(){return mem.get(key);}function arm(){mem.set(key,{uid,state:structuredClone(remote),lang:'zh-CN',ids:[],changes:{},revokes:[],revokeAll:false,blocked:false});}
(async()=>{
api.init(me);mem.set(sessionKey,{session:{uid}});api.edit('123','汉化中','private note');
await api.sharingQueueChanges(me,['123']);await api.sharingFlush();assert.equal(calls.length,0,'no explicit device consent');
arm();await api.sharingQueueChanges(me,['123']);api.edit('123','待测试','restored old backup');await api.sharingFlush();assert.equal(calls.at(-1).body.p_entries[0].status,'translating','queued snapshot not overwritten');assert(!JSON.stringify(calls).includes('private'));
api.edit('123','待测试');await api.sharingQueueChanges(me,['123']);offline=true;await api.sharingFlush();assert.equal(device().ids.length,1,'offline retains update');offline=false;remote.revision++;await api.sharingFlush();assert(device().blocked);assert.equal(device().ids.length,0,'stale publication discarded');
arm();api.edit('124','汉化中');await api.sharingQueueChanges(me,['124']);offline=true;await api.sharingQueueRevoke({id:123});await api.sharingFlush();assert(!device().blocked);assert(device().revokes.length===2);assert.equal(device().ids.length,1);assert.equal(device().ids[0],'124');api.edit('126','汉化中');await api.sharingQueueChanges(me,['126']);assert.equal(device().ids.length,2);assert(api.notice().includes('撤销'));
offline=false;sessionUid=other;mem.set(sessionKey,{session:{uid:other}});let n=calls.length;await api.sharingFlush();assert.equal(calls.length,n,'wrong account no request');await assert.rejects(api.sharingWrite(me,other,remote.revision,null,[]),/待撤销/);
sessionUid=uid;mem.set(sessionKey,{session:{uid}});api.close();await api.sharingFlush();assert.equal(calls.length,n,'closed panel no request');api.open();await api.sharingFlush();assert.equal(device().revokes.length,0);assert(!device().blocked);assert.equal(calls.at(-1).path,'/rest/v1/rpc/slf_sharing_revoke');assert.equal(remote.projects.find(p=>p.appid===123).visible,false);await api.sharingFlush();assert(remote.projects.find(p=>p.appid===124).visible);assert(remote.projects.find(p=>p.appid===126).visible);assert.equal(device().ids.length,0);
arm();api.edit('125','汉化中');await api.sharingQueueChanges(me,['125']);rate=true;await api.sharingFlush();n=calls.length;await api.sharingFlush();assert.equal(calls.length,n,'429 cooldown');assert.equal(device().ids.length,1);rate=false;api.clearCooldown();await api.sharingFlush();assert.equal(device().ids.length,0);
// A real revision conflict remains paused after manual publication; global settings explicitly release it.
arm();remote.revision++;api.edit('127','汉化中');await api.sharingQueueChanges(me,['127']);await api.sharingFlush();assert(device().blocked);await api.sharingWrite(me,uid,remote.revision,null,[{appid:128,language:'zh-CN',status:'testing',choice:'share'}]);assert(device().blocked);await api.sharingWrite(me,uid,remote.revision,{mode:'auto'},[],'zh-CN');assert(!device().blocked);assert(api.notice().includes('已启用'));
// Revocation rebases only when exactly one server revision was added by our own operation.
arm();api.edit('129','汉化中');await api.sharingQueueChanges(me,['129']);remote.revision++;await api.sharingQueueRevoke({id:124},'zh-CN');assert(device().blocked);assert.equal(device().ids.length,0);arm();await api.sharingQueueRevoke();assert.equal(device().state.mode,'off');assert(device().blocked);
console.log('PASS: opt-in, minimal frozen queue, offline persistence, stale revision, revocation priority, account mismatch, closed panel, rate cooldown');
})().catch(e=>{console.error(e);process.exitCode=1;});
