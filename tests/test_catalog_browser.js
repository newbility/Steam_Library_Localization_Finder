'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../docs/community');
const server=http.createServer((req,res)=>{
 const files={'/':'index.html','/catalog.js':'catalog.js','/catalog.css':'catalog.css','/game-metadata.json':'game-metadata.json'};
 const name=files[req.url];if(!name){res.writeHead(404).end();return;}
 res.setHeader('Content-Type',name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.json')?'application/json':'text/html; charset=utf-8');res.end(fs.readFileSync(path.join(root,name)));
});
const appid=245300,version='1',base='https://github.com/example/repo',zip=base+'/releases/download/v1/file.zip',release=base+'/releases/tag/v1';
const refPage='00000000-0000-0000-0000-000000000101',refZip='00000000-0000-0000-0000-000000000102';
const row=(download)=>({language:'zh-CN',status:'published',public_name:download?'Download fixture':'Page fixture',confirmed_at:'2026-12-15T00:00:00Z',has_link:true,link_state:'allow',link_domain:'github.com',link_ref:download?refZip:refPage,link_kind:download?'download':'page',link_summary:'example/repo',has_release_page:download,report_ref:download?'00000000-0000-0000-0000-000000000202':'00000000-0000-0000-0000-000000000201',link_display:{platform:'GitHub',domain_policy:'allow',subject:'example/repo',type:download?'download':'repository',version:download?'v1':null,extension:download?'ZIP':null}});
(async()=>{
 let browser;
 try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 browser=await chromium.launch({channel:'chrome',headless:true,ignoreDefaultArgs:['--disable-popup-blocking']});
 const context=await browser.newContext({acceptDownloads:true});
 const requests=[],downloads=[],errors=[];
 const attach=p=>{p.on('download',d=>downloads.push(d));p.on('pageerror',e=>errors.push(String(e)));};
 context.on('page',attach);
 let slow=false;
 await context.route('https://kiwzqsxlcfjucrygmooc.supabase.co/**',async route=>{
  const cors={'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'apikey, content-type, accept'};
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors,body:''});return;}
  const op=new URL(route.request().url()).pathname.split('/').at(-1),body=route.request().postDataJSON();
  let data;
  if(op==='slf_catalog_page'){data=body.p_version===version?{version,unchanged:true,more:false,rows:[]}:{version,unchanged:false,more:false,rows:[{appid,language:'zh-CN',planned:0,translating:0,testing:0,completed:0,published:2}]};}
  else if(op==='slf_catalog_link_details_v3')data={version,more:false,rows:[row(false),row(true)]};
  else if(op==='slf_catalog_open_link_v2'||op==='slf_catalog_release_page_v2'){
   if(slow)await new Promise(r=>setTimeout(r,6000));
   const direct=op!=='slf_catalog_release_page_v2'&&body.p_ref===refZip;
   data={url:op==='slf_catalog_release_page_v2'?release:direct?zip:base,state:'allow',kind:direct?'download':'page',domain:'github.com'};
  }else throw Error('Unexpected RPC '+op);
  await route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(data)});
 });
 await context.route('https://shared.fastly.steamstatic.com/**',route=>route.fulfill({status:404,body:''}));
 await context.route(/^https:\/\/github\.com\/example\/repo(?:\/.*)?$/,async route=>{
  requests.push({url:route.request().url(),referer:route.request().headers().referer});
  if(route.request().url()===zip)await route.fulfill({status:200,headers:{'content-type':'application/zip','content-disposition':'attachment; filename="file.zip"'},body:Buffer.from('504b030474657374','hex')});
  else await route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><h1>Verified mock page</h1>'});
 });
 const page=await context.newPage(),url='http://127.0.0.1:'+server.address().port+'/';
 await page.goto(url);await page.getByRole('button',{name:'查看登记'}).click();await page.getByText('Page fixture',{exact:true}).waitFor();
 const intact=async()=>{assert.equal(page.url(),url);assert(await page.locator('#detail').evaluate(x=>x.open));};
 const popup=async(fn,expected)=>{const wait=context.waitForEvent('page',{timeout:15000});await fn();const target=await wait;await target.waitForURL(expected);await target.getByRole('heading',{name:'Verified mock page'}).waitFor();assert(await target.evaluate(()=>window.opener===null));await target.close();await intact();};
 await popup(()=>page.getByRole('button',{name:'访问发布链接',exact:true}).click(),base);console.log('PASS browser: ordinary page');
 await popup(()=>page.getByRole('button',{name:'先查看发布页面（推荐）'}).click(),release);console.log('PASS browser: recommended release page');
 const direct=page.getByRole('button',{name:'仍然访问下载链接'});
 await direct.click();await page.locator('#linkConfirm[open]').waitFor();assert.equal(context.pages().length,1);assert.equal(requests.length,2);
 await page.locator('#linkConfirmCancel').click();assert.equal(requests.length,2);await intact();
 await direct.click();await page.locator('#linkConfirm[open]').waitFor();assert.equal(context.pages().length,1);assert.equal(requests.length,2);
 await page.locator('#linkConfirmContinue').click();
 for(let i=0;i<100&&!downloads.length;i++)await page.waitForTimeout(100);
 assert.equal(downloads.length,1,'browser must receive actual download event');assert.equal(downloads[0].suggestedFilename(),'file.zip');assert.equal(await downloads[0].failure(),null);
 assert.equal(fs.readFileSync(await downloads[0].path()).toString('hex'),'504b030474657374');await intact();console.log('PASS browser: direct ZIP download');
 for(const p of context.pages())if(p!==page)await p.close();
 slow=true;await page.getByRole('button',{name:'访问发布链接',exact:true}).click();await page.locator('#linkConfirm[open]').waitFor({timeout:15000});assert.equal(await page.locator('#linkConfirmTitle').innerText(),'链接已核对');assert.equal(context.pages().length,1);
 await popup(()=>page.locator('#linkConfirmContinue').click(),base);
 assert(requests.every(r=>!r.referer));assert.deepEqual(errors,[]);
 console.log('PASS: real Chromium public catalog, ordinary/recommended new tabs, cancel without tab, confirmed ZIP download, slow activation fallback and preserved dialog');
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
