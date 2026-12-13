const assert=require('node:assert/strict');
const m=require('../steam-library-localization-finder.user.js');
(async()=>{
const c=m.communityConfig('https://abcdefghijklmnopqrst.supabase.co','sb_publishable_'+ 'a'.repeat(40));
assert(c);assert.equal(m.communityConfig().url,'https://kiwzqsxlcfjucrygmooc.supabase.co');assert(m.communityConfig().key.startsWith('sb_publishable_'));assert.equal(m.communityConfig('',''),null);assert.equal(m.communityConfig(c.url,'sb_secret_'+ 'x'.repeat(40)),null);assert.equal(m.communityConfig('https://evil.test',c.key),null);
const p=await m.communityPKCE(),p2=await m.communityPKCE();assert.equal(p.verifier.length,64);assert.equal(p.challenge.length,43);assert.notEqual(p.verifier,p2.verifier);
const a=new URL(m.communityAuthorize(c,p.challenge));assert.equal(a.origin,c.url);assert.equal(a.searchParams.get('provider'),'github');assert.equal(a.searchParams.get('code_challenge_method'),'s256');assert(!a.searchParams.has('scopes'));assert(!a.href.includes(p.verifier));
const cb=a.searchParams.get('redirect_to');assert.equal(m.communityCallbackCode(cb+'?code=abcdef123456'),'abcdef123456');assert.equal(m.communityCallbackCode(cb+'?code=abcdef123456&code=abcdef123457'),'');assert.equal(m.communityCallbackCode(cb+'#access_token=secret'),'');assert.equal(m.communityCallbackCode('https://evil.test/?code=abcdef123456'),'');
const uid='00000000-0000-0000-0000-000000000001',now=Date.now(),raw={access_token:'eyJabc.def.ghi',refresh_token:'refresh_token_123',expires_in:3600,user:{id:uid},provider_token:'discard',provider_refresh_token:'discard',email:'private'};
const session=m.communitySession(raw,now);assert.deepEqual(Object.keys(session).sort(),['access_token','expires_at','refresh_token','uid']);assert.equal(m.communityUser({id:uid,identities:[{provider:'github'}]},uid).id,uid);assert.throws(()=>m.communityUser({id:uid,identities:[{provider:'email'}]},uid));
assert(m.communityValidPending({me:'76561198000000001',id:'a'.repeat(32),verifier:p.verifier,created:now},now));assert(!m.communityValidPending({me:'76561198000000001',id:'a'.repeat(32),verifier:p.verifier,created:now-600001},now));
assert(m.communityRoute('/rest/v1/rpc/slf_community_index','POST'));assert(!m.communityRoute('/rest/v1/slf_community_projects','POST'));assert(!m.communityRoute('/rest/v1/rpc/slf_community_me','GET'));
console.log('PASS: community config, PKCE, exact callback, minimal session, GitHub identity, expiry and request allowlist');
})().catch(e=>{console.error(e);process.exitCode=1;});
