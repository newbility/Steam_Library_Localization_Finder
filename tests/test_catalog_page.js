const assert=require('node:assert/strict'),fs=require('node:fs'),m=require('../docs/community/catalog.js'),s=require('../steam-library-localization-finder.user.js');
assert.equal(m.parseAppid('763030'),763030);assert.equal(m.parseAppid('https://store.steampowered.com/app/763030/Example/?x=1'),763030);assert.equal(m.parseAppid(''),null);
for(const x of ['0','4294967296','https://evil.example/app/123','https://store.steampowered.com.evil.example/app/123','https://user@store.steampowered.com/app/123','http://store.steampowered.com/app/123'])assert.throws(()=>m.parseAppid(x));
const rows=[{appid:763030,language:'zh-CN',planned:0,translating:0,testing:0,completed:1,published:0},{appid:763030,language:'zh-TW',planned:0,translating:0,testing:0,completed:0,published:1}],snap={version:'1',checked:Date.now(),rows};
assert.equal(m.pageRows(snap,'all','all',null)[0].count,2);assert.equal(m.pageRows(snap,'zh-CN','completed',null).length,1);assert.equal(m.pageRows(snap,'zh-TW','completed',763030)[0].count,1);
const html=fs.readFileSync('docs/community/index.html','utf8'),js=fs.readFileSync('docs/community/catalog.js','utf8'),user=fs.readFileSync('steam-library-localization-finder.user.js','utf8');const core=user.slice(user.indexOf('const CAT_STATUSES='),user.indexOf("if(typeof module==='object'&&module.exports){"));assert(js.includes(core),'shared validation matches userscript');assert(html.includes("default-src 'none'"));assert(!html.includes('unsafe-inline'));
(async()=>{const res=await m.request('slf_catalog_page',{p_after_appid:0,p_version:null},async(url,opt)=>{assert(url.startsWith('https://kiwzqsxlcfjucrygmooc.supabase.co/rest/v1/rpc/'));assert.equal(opt.credentials,'omit');assert.equal(opt.redirect,'error');assert(!Object.keys(opt.headers).some(x=>x.toLowerCase()==='authorization'));assert.deepEqual(JSON.parse(opt.body),{p_after_appid:0,p_version:null});return {ok:true,text:async()=>JSON.stringify({rows:[]})};});assert.deepEqual(res,{rows:[]});await assert.rejects(m.request('slf_sharing_apply',{},()=>{throw Error('must not call')}));console.log('PASS: standalone public page parser, language filtering, no private credentials, shared validation and CSP');})().catch(e=>{console.error(e);process.exitCode=1;});


const metadata=m.cleanGameMetadata({schema:1,games:[{appid:763030,name:'Nelly Cootalot: Spoonbeaks Ahoy! HD',alt:'海盗内莉',checked:Date.now()},{appid:999,name:'Not publicly registered',checked:Date.now()}]});
assert.deepEqual(m.searchTerm('763030'),{id:763030,name:''});
assert.deepEqual(m.searchTerm('https://store.steampowered.com/app/763030/Example/'),{id:763030,name:''});
assert.throws(()=>m.searchTerm('https://evil.example/app/763030'));
assert.equal(m.namedPageRows(snap,'all','all',m.searchTerm('nelly HD'),metadata)[0].appid,763030);
assert.equal(m.namedPageRows(snap,'all','all',m.searchTerm('海盗'),metadata).length,1);
assert.equal(m.namedPageRows(snap,'all','all',m.searchTerm('not publicly'),metadata).length,0);
assert.equal(m.namedPageRows(snap,'all','all',m.searchTerm('763030'),new Map()).length,1);
assert.equal(m.namedPageRows(snap,'zh-CN','completed',m.searchTerm('nelly'),metadata).length,1);
assert.throws(()=>m.cleanGameMetadata({schema:1,games:[{appid:0,name:'bad',checked:Date.now()}]}));
assert.equal(m.gameCover(763030),'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/763030/header.jpg');
assert.throws(()=>m.gameCover('https://evil.example'));
assert(html.includes('<dialog id="detail" aria-labelledby="detailTitle">'));
assert(html.includes('class="query-actions"'));assert(js.includes('dialog.showModal()'));
assert(html.includes('img-src https://shared.fastly.steamstatic.com'));
const {storeName,buildMetadata}=require('../scripts/update-community-game-metadata.js');
(async()=>{const now=Date.now();const actual=await storeName(763030,'english',async(url,opt)=>{assert.equal(url.origin,'https://store.steampowered.com');assert.equal(url.searchParams.get('appids'),'763030');assert.equal(opt.credentials,'omit');return {ok:true,text:async()=>JSON.stringify({'763030':{success:true,data:{steam_appid:763030,name:'Nelly Cootalot'}}})};});assert.equal(actual,'Nelly Cootalot');
const built=await buildMetadata(snap,new Map(),async(id,language)=>{assert.equal(id,763030);return language==='english'?'Nelly Cootalot':'海盗内莉';},async()=>{},now);assert.equal(built.total,1);assert.equal(built.games[0].alt,'海盗内莉');
const retained=await buildMetadata(snap,metadata,()=>{throw Error('fresh cache not fetched');},async()=>{},now);assert.equal(retained.games.length,1);
const old=new Map([[763030,{appid:763030,name:'cached',checked:now-8*86400000}]]);const offline=await buildMetadata(snap,old,async()=>{throw Object.assign(Error('rate limited'),{status:429});},async()=>{},now);assert.equal(offline.games[0].name,'cached');
console.log('PASS: public name metadata, search, cover whitelist, modal and cache isolation');
})().catch(e=>{console.error(e);process.exitCode=1;});

{
 const handlers=new Map(),dialog={open:true,getBoundingClientRect:()=>({left:100,right:700,top:100,bottom:500}),addEventListener:(name,fn)=>handlers.set(name,fn)};
 let closed=0;m.bindDetailBackdrop(dialog,()=>{closed++;dialog.open=false;handlers.get('close')();});
 const fire=(name,x,y,target=dialog,button=0)=>handlers.get(name)({target,clientX:x,clientY:y,button,isPrimary:true});
 const gesture=(a,b,target=dialog)=>{fire('pointerdown',...a,target);fire('click',...b,target);};
 gesture([120,120],[120,120]);assert.equal(closed,0,'dialog padding is inside');
 gesture([200,200],[30,30]);assert.equal(closed,0,'drag from inside must not dismiss');
 gesture([30,30],[200,200]);assert.equal(closed,0,'end inside must not dismiss');
 gesture([30,30],[30,30],{});assert.equal(closed,0,'child interaction must not dismiss');
 fire('pointerdown',30,30,dialog,2);fire('click',30,30,dialog,2);assert.equal(closed,0,'secondary button');
 fire('pointerdown',30,30);handlers.get('pointercancel')();fire('click',30,30);assert.equal(closed,0,'canceled gesture');
 gesture([30,30],[30,30]);assert.equal(closed,1,'genuine backdrop click dismisses');
 gesture([30,30],[30,30]);assert.equal(closed,1,'closed dialog ignored');
 assert(html.includes('class="visitor-preference"'));assert(cssForPreference().includes('#detail .visitor-preference select{font:inherit'));
 function cssForPreference(){return fs.readFileSync('docs/community/catalog.css','utf8');}
 console.log('PASS: backdrop click dismissal, inside/drag/cancel protection and consistent risk preference typography');
}


(async()=>{
 const link={url:'https://github.com/example/repo',state:'allow',kind:'page',domain:'github.com'};
 function mock(){const calls=[];return {calls,resolve:async()=>{calls.push('resolve');return link;},needsWarning:()=>false,hasActivation:()=>true,open:l=>calls.push(['open',l.url]),confirmOpen:(l,w)=>calls.push(['confirm',l.url,w])};}
 const direct=mock();assert.equal(await m.openCommunityTab(direct),'requested');assert.deepEqual(direct.calls,['resolve',['open',link.url]]);
 const risk=mock();assert.equal(await m.openCommunityTab({...risk,needsWarning:()=>true}),'confirmation');assert.deepEqual(risk.calls,['resolve',['confirm',link.url,true]]);
 const expired=mock();assert.equal(await m.openCommunityTab({...expired,hasActivation:()=>false}),'confirmation');assert.deepEqual(expired.calls,['resolve',['confirm',link.url,false]]);
 const slow=mock();let tick=0;assert.equal(await m.openCommunityTab({...slow,now:()=>tick++?3000:0}),'confirmation');assert.deepEqual(slow.calls,['resolve',['confirm',link.url,false]]);
 const stale=mock();assert.equal(await m.openCommunityTab({...stale,active:()=>false}),'stale');assert.deepEqual(stale.calls,['resolve']);
 const failed=mock();await assert.rejects(m.openCommunityTab({...failed,resolve:async()=>{throw Error('blocked link');}}),/blocked link/);assert.deepEqual(failed.calls,[]);
 const calls=[],doc={body:{append(a){calls.push('append');}},createElement(tag){assert.equal(tag,'a');return {click(){assert.equal(this.target,'_blank');assert.equal(this.rel,'noopener noreferrer');assert.equal(this.referrerPolicy,'no-referrer');calls.push(this.href);},remove(){calls.push('remove');}};}};
 m.openVerifiedLink(doc,link);assert.deepEqual(calls,['append',link.url,'remove']);
 const zip={...link,url:'https://github.com/example/repo/releases/download/v1/file.zip',kind:'download'};
 m.openVerifiedLink(doc,zip);assert.equal(calls.at(-2),zip.url);
 assert.throws(()=>m.openVerifiedLink(doc,{...link,state:'blocked'}));
 assert.throws(()=>m.openVerifiedLink(doc,{...link,url:'https://evil.example/'}));
 assert(!js.includes('about:blank'));assert(!js.includes('window.location.assign(link.url)'));
 assert(html.includes('id="linkConfirm"'));assert(js.includes("if(!e.isTrusted||token!==linkConfirmSeq"));assert(js.includes("Date.now()>expires"));
 console.log('PASS: resolve before navigation, current-page risk consent, fresh click fallback and direct download anchor');
})().catch(e=>{console.error(e);process.exitCode=1;});
