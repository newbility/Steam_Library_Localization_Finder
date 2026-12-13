const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {historySHA256,conflictIdentity,dismissVersions,filterDismissed,blankProtected,protectedSnapshot,mergeProtected,applyProtectedChanges,cloudMerge,cloudPayload,cloudUnpack,projectBackup}=require('../steam-library-localization-finder.user.js');
for(const s of ['', 'abc','中文🙂'.repeat(50),'x'.repeat(1000)])assert.equal(historySHA256(s),crypto.createHash('sha256').update(s).digest('hex'));
const me='76561198000000001',id='123',a={status:'汉化中',note:'old note',manual:'',repo:'',rev:1,changed:'2026-01-01T00:00:00.000Z',deleted:false},b={...a,note:'different conflict'},current={...a,status:'已发布',rev:2};
const old=blankProtected(me);old.records[id]=current;old.conflicts[id]=[a,b];
const clean=structuredClone(old);clean.dismissedConflicts=dismissVersions({},[{id,r:a}]);clean.conflicts=filterDismissed(clean.conflicts,clean.dismissedConflicts);
assert.equal(clean.conflicts[id].length,1);assert.equal(clean.conflicts[id][0].note,b.note);assert(!JSON.stringify(clean.dismissedConflicts).includes('old note'));
for(const p of [mergeProtected(old,clean),mergeProtected(clean,old),applyProtectedChanges(old,old,clean),cloudMerge(clean,old,null).snapshot,cloudMerge(old,clean,null).snapshot]){assert.deepEqual(p.records[id],current);assert.equal(p.conflicts[id].length,1);assert.equal(p.conflicts[id][0].note,b.note);}
const p=cloudUnpack(cloudPayload(clean,'scope'),me,'scope');assert.deepEqual(p.dismissedConflicts,clean.dismissedConflicts);assert.deepEqual(projectBackup(me,clean).dismissedConflicts,clean.dismissedConflicts);
const all=structuredClone(clean);all.dismissedConflicts=dismissVersions(all.dismissedConflicts,[{id,r:b}]);all.conflicts=filterDismissed(all.conflicts,all.dismissedConflicts);assert.deepEqual(mergeProtected(old,all).conflicts,{});
const newHistory=structuredClone(old);newHistory.conflicts[id].push({...a,rev:3});assert.equal(mergeProtected(all,newHistory).conflicts[id][0].rev,3);
const legacy=structuredClone(old);delete legacy.dismissedConflicts;assert.equal(protectedSnapshot(legacy,me).conflicts[id].length,2);
const recreated=structuredClone(old);recreated.records[id]=a;recreated.conflicts={};const merged=cloudMerge(all,recreated,null).snapshot;assert.deepEqual(merged.conflicts,{});
console.log('PASS: exact history fingerprints, single/all dismissal, double-store and GitHub merge, old backup compatibility, newer conflicts retained');
