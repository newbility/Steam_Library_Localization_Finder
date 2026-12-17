'use strict';
// Build a names-only metadata file using the existing anonymous public catalog.
// No authentication tokens, private libraries, or user-provided URLs.
const fs=require('node:fs/promises');
const path=require('node:path');
const m=require('../docs/community/catalog.js');
const FILE=path.join(__dirname,'../docs/community/game-metadata.json');
const HOUR=3600000, TTL=7*86400000, LIMIT=40, BUDGET=8*60000;
async function storeName(appid,language,fetcher=fetch){
 if(!Number.isInteger(appid)||appid<1||appid>4294967295||!['english','schinese'].includes(language))throw Error('Invalid metadata request');
 const u=new URL('https://store.steampowered.com/api/appdetails');u.searchParams.set('appids',String(appid));u.searchParams.set('l',language);
 const r=await fetcher(u,{headers:{Accept:'application/json'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok){const e=Error('Steam metadata HTTP '+r.status);e.status=r.status;throw e;}
 const body=await r.text();if(body.length>4000000)throw Error('Steam response too large');
 const d=JSON.parse(body)?.[String(appid)];return d?.success===true&&d.data?.steam_appid===appid?m.gameName(d.data.name):'';
}
// Persist bounded retry state between scheduled runs. Never discard a good name
// just because Steam is temporarily unavailable or one language fails.
function retryState(raw,now){
 const out=new Map();
 for(const r of Array.isArray(raw?.retries)?raw.retries.slice(0,20000):[]){
  if(Number.isInteger(r?.appid)&&r.appid>0&&r.appid<=4294967295&&Number.isInteger(r.failures)&&r.failures>=1&&r.failures<=10&&Number.isFinite(r.next)&&r.next>0&&r.next<=now+TTL&&['temporary','unavailable','limited'].includes(r.reason))out.set(r.appid,r);
 }
 return {retries:out,cooldown:Number.isFinite(raw?.cooldown)&&raw.cooldown>now&&raw.cooldown<=now+2*HOUR?raw.cooldown:0,lastAttempt:Number.isFinite(raw?.lastAttempt)&&raw.lastAttempt>0&&raw.lastAttempt<=now?raw.lastAttempt:0};
}
async function buildMetadata(snapshot,old,fetchName=storeName,wait=ms=>new Promise(r=>setTimeout(r,ms)),now=Date.now(),state={}){
 const ids=[...new Set(snapshot.rows.map(r=>r.appid))],next=new Map(),pending=[],retry=new Map();
 for(const id of ids){
  const p=old.get(id),r=state.retries?.get(id);
  if(p)next.set(id,p);
  if(r)retry.set(id,r);
  if((r||!p||now-p.checked>=TTL)&&(!r||r.next<=now))pending.push(id);
 }
 pending.sort((a,b)=>Number(old.has(a))-Number(old.has(b))||(retry.get(a)?.next||0)-(retry.get(b)?.next||0)||(old.get(a)?.checked||0)-(old.get(b)?.checked||0)||a-b);
 let fetched=0,errors=0,attempted=0,cooldown=state.cooldown||0,lastAttempt=state.lastAttempt||0;
 const started=Date.now();
 if(cooldown<=now){
  cooldown=0;
  for(const id of pending.slice(0,LIMIT)){
   if(Date.now()-started>=BUDGET)break;
   attempted++;lastAttempt=now;
   const p=next.get(id);let en='',zh='',reason='',limited=false;
   for(const lang of ['english','schinese']){
    try{
     const value=await fetchName(id,lang);
     if(lang==='english')en=value;else zh=value;
     await wait(1400);
    }catch(e){
     if([429,403].includes(e?.status)){reason='limited';limited=true;cooldown=now+(e.status===403?2:1)*HOUR;break;}
     reason='temporary';await wait(2500);
    }
   }
   if(en||zh){
    const name=en||(reason?p?.name:'')||zh;
    const alt=zh&&zh!==name?zh:(reason?p?.alt||'':'');
    next.set(id,{appid:id,name,alt:alt===name?'':alt,checked:reason?(p?.checked||now):now});
    fetched++;
   }
   if(!reason&&!en&&!zh)reason='unavailable';
   if(reason){
    errors++;
    const failures=Math.min(10,(retry.get(id)?.failures||0)+1);
    const delay=reason==='limited'?cooldown-now:reason==='unavailable'?Math.min(TTL,6*HOUR*2**(failures-1)):Math.min(6*HOUR,HOUR/2*2**(failures-1));
    retry.set(id,{appid:id,failures,next:now+delay,reason});
   }else retry.delete(id);
   if(limited)break;
  }
 }
 return {games:[...next.values()].sort((a,b)=>a.appid-b.appid),retries:[...retry.values()].sort((a,b)=>a.appid-b.appid),cooldown,lastAttempt,total:ids.length,fetched,errors,attempted,pending:pending.length};
}
function forceRefreshAppId(snapshot,old,raw,state={},now=Date.now()){
 const value=String(raw??'').trim();
 if(!value)return null;
 if(!/^\d{1,10}$/.test(value))throw Error('FORCE_APPID must be a numeric Steam AppID');
 const id=Number(value);
 if(!Number.isSafeInteger(id)||id<1||id>4294967295||!snapshot.rows.some(r=>r.appid===id))throw Error('FORCE_APPID is not in the current public catalog');
 if(state.cooldown>now)throw Error('Steam rate-limit cooldown is active; forced refresh is paused');
 if(old.has(id))old.set(id,{...old.get(id),checked:0});
 state.retries?.delete(id);
 return id;
}
async function main(){
 let old=new Map(),raw={};try{raw=JSON.parse(await fs.readFile(FILE,'utf8'));old=m.cleanGameMetadata(raw);}catch{}
 const snap=await m.catFetchSnapshot(p=>m.request('slf_catalog_page',p),null);
 const now=Date.now(),state=retryState(raw,now),forceId=forceRefreshAppId(snap,old,process.env.FORCE_APPID,state,now);
 if(forceId)console.log('Forced one-time Steam name refresh for public AppID:',forceId);
 const result=await buildMetadata(snap,old,storeName,undefined,now,state);
 const lastUpdated=result.games.reduce((max,g)=>Math.max(max,g.checked||0),0);\n const data={schema:1,games:result.games,retries:result.retries,cooldown:result.cooldown,lastAttempt:result.lastAttempt,lastRun:now,lastUpdated};m.cleanGameMetadata(data);
 // Keep retries even if none of the newly registered games can be named yet.
 // Existing names of still-public games are preserved by buildMetadata.
 const temp=FILE+'.tmp';await fs.writeFile(temp,JSON.stringify(data,null,2)+'\n');await fs.rename(temp,FILE);
 console.log('Public games:',result.total,'named:',result.games.length,'updated:',result.fetched,'failed:',result.errors,'attempted:',result.attempted,'pending before run:',result.pending,'cooldown:',result.cooldown);
}
module.exports={storeName,buildMetadata,retryState,forceRefreshAppId};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
