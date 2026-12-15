'use strict';
// Build a names-only metadata file using the existing anonymous public catalog.
// No authentication tokens, private libraries, or user-provided URLs.
const fs=require('node:fs/promises');
const path=require('node:path');
const m=require('../docs/community/catalog.js');
const FILE=path.join(__dirname,'../docs/community/game-metadata.json');
const TTL=7*86400000, LIMIT=40;
async function storeName(appid,language,fetcher=fetch){
 if(!Number.isInteger(appid)||appid<1||appid>4294967295||!['english','schinese'].includes(language))throw Error('Invalid metadata request');
 const u=new URL('https://store.steampowered.com/api/appdetails');u.searchParams.set('appids',String(appid));u.searchParams.set('l',language);
 const r=await fetcher(u,{headers:{Accept:'application/json'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok){const e=Error('Steam metadata HTTP '+r.status);e.status=r.status;throw e;}
 const body=await r.text();if(body.length>4000000)throw Error('Steam response too large');
 const d=JSON.parse(body)?.[String(appid)];return d?.success===true&&d.data?.steam_appid===appid?m.gameName(d.data.name):'';
}
async function buildMetadata(snapshot,old,fetchName=storeName,wait=ms=>new Promise(r=>setTimeout(r,ms)),now=Date.now()){
 const ids=[...new Set(snapshot.rows.map(r=>r.appid))],next=new Map(),pending=[];
 for(const id of ids){const p=old.get(id);if(p)next.set(id,p);if(!p||now-p.checked>=TTL)pending.push(id);}
 pending.sort((a,b)=>(old.get(a)?.checked||0)-(old.get(b)?.checked||0)||a-b);
 let fetched=0,errors=0;
 for(const id of pending.slice(0,LIMIT)){
  try{
   const en=await fetchName(id,'english');await wait(1400);
   const zh=await fetchName(id,'schinese');await wait(1400);
   const name=en||zh;if(name){next.set(id,{appid:id,name,alt:zh&&zh!==name?zh:'',checked:now});fetched++;}else errors++;
  }catch(e){errors++;if([429,403].includes(e.status))break;await wait(2500);}
 }
 return {games:[...next.values()].sort((a,b)=>a.appid-b.appid),total:ids.length,fetched,errors,pending:pending.length};
}
async function main(){
 let old=new Map();try{old=m.cleanGameMetadata(JSON.parse(await fs.readFile(FILE,'utf8')));}catch{}
 const snap=await m.catFetchSnapshot(p=>m.request('slf_catalog_page',p),null);
 const result=await buildMetadata(snap,old);
 const data={schema:1,games:result.games};m.cleanGameMetadata(data);
 if(result.total>0&&!result.games.length)throw Error('No Steam names obtained; preserve previous metadata rather than publish empty results');
 const temp=FILE+'.tmp';await fs.writeFile(temp,JSON.stringify(data,null,2)+'\n');await fs.rename(temp,FILE);
 console.log('Public games:',result.total,'named:',result.games.length,'updated:',result.fetched,'failed:',result.errors,'pending before run:',result.pending);
}
module.exports={storeName,buildMetadata};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
