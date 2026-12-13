const assert=require('node:assert/strict');
const m=require('../steam-library-localization-finder.user.js');
(async()=>{
const me='76561198000000001',scope=await m.cloudScope(me,12),base=m.blankProtected(me);
const rec=(note,rev,deleted=false)=>m.projectRecord({status:'汉化中',note,rev,deleted,changed:'2026-12-12T00:00:00Z'});
base.records['123']=rec('base',1);const local=structuredClone(base),remote=structuredClone(base);
local.records['123']=rec('local',2);remote.records['124']=rec('remote',1);
let merged=m.cloudMerge(local,remote,base);assert.equal(merged.snapshot.records['123'].note,'local');assert.equal(merged.snapshot.records['124'].note,'remote');
remote.records['123']=rec('conflict',2);merged=m.cloudMerge(local,remote,base);assert.equal(merged.conflictCount,1);assert.equal(merged.snapshot.conflicts['123'].length,1);
remote.records['123']=rec('',3,true);assert.equal(m.cloudMerge(local,remote,base).snapshot.records['123'].deleted,true);
assert.equal(m.cloudMerge(local,remote,null).snapshot.records['123'].deleted,true);
assert.throws(()=>m.cloudRepoName('https://evil.test/foo'));assert.throws(()=>m.cloudToken('ghp_classic'));
const r={private:true,visibility:'private',owner:{type:'User',id:7},id:12,default_branch:'main',full_name:'Alice/SLF_Data',permissions:{push:true}};
assert.equal(m.cloudVerifyRepo(r,{repo:'alice/slf_data',ownerId:7}).id,12);
assert.throws(()=>m.cloudVerifyRepo({...r,private:false},{repo:r.full_name}));
assert.throws(()=>m.cloudVerifyRepo(r,{repo:r.full_name,ownerId:8}));
assert.throws(()=>m.cloudVerifyRepo(r,{repo:r.full_name,id:13}));
const p=m.cloudPayload(merged.snapshot,scope);assert(!JSON.stringify(p).includes(me));assert(!('games' in p));assert(!('token' in p));assert.throws(()=>m.cloudUnpack(p,me,'wrong'));
const plain=await m.cloudEncode(p);assert(m.cloudEqual(await m.cloudDecode(plain,me,scope),merged.snapshot));
await assert.rejects(m.cloudDecode(plain,me,'wrong'));
const legacy=Buffer.from(JSON.stringify({format:'slf-cloud-1-encrypted',scope,data:'legacy-ciphertext'})).toString('base64');
await assert.rejects(m.cloudDecode(legacy,me,scope),/未|旧测试版/);
await assert.rejects(m.cloudDecode(Buffer.from('{invalid').toString('base64'),me,scope),/未覆盖/);
assert.equal(m.cloudExpiryHeader('GitHub-Authentication-Token-Expiration: 2027-01-01 00:00:00 +0000\r\n'),'2027-01-01T00:00:00.000Z');
assert.equal(m.cloudExpiryHeader('x-test: none'),'');
assert.equal(m.cloudExpiryHeader('GitHub-Authentication-Token-Expiration: 2027-01-01'),'');
const now=Date.parse('2026-12-12T00:00:00Z'),day=86400000,exp=n=>new Date(now+n*day).toISOString();
for(const n of [30,7,1,0,-1])assert(m.cloudExpiryReminder(exp(n),now).warning);
assert(!m.cloudExpiryReminder(exp(31),now).warning);assert(m.cloudExpiryReminder('',now).text.includes('未知'));
assert.equal(m.cloudRunState({auto:true},{blocked:true}).setting,'已开启');
assert.equal(m.cloudRunState({auto:true},{blocked:true}).actual,'认证失效，已暂停');
assert.equal(m.cloudRunState({auto:true},{blocked:true}).blocked,true);
assert.equal(m.cloudRunState({auto:false},{}).actual,'手动同步模式');
assert.equal(m.cloudRunState({auto:true},{},true).actual,'等待同步');
assert.equal(m.cloudRunState({auto:true},{}).actual,'自动同步就绪');
console.log('PASS: distinguish sync preference and actual blocked state');
console.log('PASS: expiration header parsing and 30/7/1-day warning tiers');
console.log('PASS: GitHub backup scope, merge, tombstones, repository restrictions, plain JSON roundtrip, invalid and legacy encrypted file rejection');
})().catch(e=>{console.error(e);process.exitCode=1;});

// Browsing filters are no longer part of the cloud synchronization contract.
{const me='76561198000000001',base=m.blankProtected(me),a=structuredClone(base),b=structuredClone(base);a.filters.q='Game B';b.filters.q='Game A';b.settingsRev=10;b.prefs.delay=500;assert.equal(m.cloudMerge(a,b,base).snapshot.filters.q,'Game B');assert.equal(m.cloudMerge(a,b,base).snapshot.prefs.delay,500);assert(m.cloudEqual(m.cloudPayload(a,'s'),m.cloudPayload({...a,filters:b.filters},'s')));assert.equal(m.cloudPayload(a,'s').filters.q,'');}
