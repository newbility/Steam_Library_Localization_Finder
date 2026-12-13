const assert=require('node:assert/strict'),{sharingGroups,sharingGroupStats,sharingRevokeLanguages,sharingExplicitLanguages}=require('../steam-library-localization-finder.user.js');
const p=(appid,language,visible,ever_public,choice='never')=>({appid,language,visible,ever_public,choice});
const rows=[p(763030,'zh-CN',true,true,'share'),p(763030,'zh-TW',false,null),p(245300,'zh-CN',false,true),p(896520,'zh-TW',false,false),p(999,'zh-CN',true,true,'share'),p(999,'zh-TW',false,true)];
let g=sharingGroups(rows),stats=sharingGroupStats(g);assert.deepEqual(stats,{publicGames:2,publicRows:2,hiddenGames:1,hiddenRows:2,allGames:3,protectionRows:2,unknownRows:1});
const nelly=g.find(x=>x.appid===763030);assert.equal(nelly.public.length,1);assert.equal(nelly.hidden.length,0);assert.equal(nelly.protection.length,1);
assert.deepEqual(sharingRevokeLanguages(rows,763030).filter(x=>x.visible).map(x=>x.language),['zh-CN']);assert.deepEqual(sharingRevokeLanguages([],763030).filter(x=>x.visible),[]);
assert.deepEqual(sharingExplicitLanguages(['zh-CN','zh-CN']),['zh-CN']);assert.throws(()=>sharingExplicitLanguages(null));assert.throws(()=>sharingExplicitLanguages(['zh-CN','invalid']));
assert.deepEqual(sharingGroupStats(sharingGroups([p(1,'zh-CN',false,null)])),{publicGames:0,publicRows:0,hiddenGames:0,hiddenRows:0,allGames:0,protectionRows:1,unknownRows:1});
console.log('PASS: game grouping, exclusive game counts, legacy unknown classification, explicit language selection');
