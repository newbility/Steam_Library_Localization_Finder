const assert=require('node:assert/strict');
const userscript=require('../steam-library-localization-finder.user.js');
const catalog=require('../docs/community/catalog.js');
for(const [name,m] of [['userscript',userscript],['standalone catalog',catalog]]){
const rules=m.cleanLinkRules([{domain:'github.com',state:'allow'},{domain:'pan.baidu.com',state:'risk'},{domain:'bit.ly',state:'blocked'}]);
assert.equal(m.linkHost('https://GitHub.com:443/a/b'),'github.com');
for(const u of ['http://github.com/a','https://github.com@evil.example','https://github.com:444/x','https://github.com./x','https://127.0.0.1/','https://github.com\\@evil.example/a','https://github.com/%20 x','https://github.com/中'])assert.equal(m.linkHost(u),'',u);
assert.equal(m.linkClass('https://github.com.evil.example/x',rules).state,'pending');assert.equal(m.linkClass('https://github.com/a',rules).state,'allow');assert.equal(m.linkClass('https://pan.baidu.com/s/test',rules).state,'risk');assert.equal(m.linkClass('https://bit.ly/x',rules).state,'blocked');assert.equal(m.linkClass('https://github.com/a',null).state,'pending');
assert.throws(()=>m.cleanLinkRules([{domain:'github.com',state:'allow'},{domain:'github.com',state:'risk'}]));
const ref='00000000-0000-0000-0000-000000000123',r={language:'zh-CN',status:'published',public_name:null,has_link:true,confirmed_at:new Date().toISOString(),link_state:'allow',link_domain:'github.com',link_ref:ref},d={version:'1',more:false,rows:[r]};
assert.equal(m.catLinkDetails(d).rows[0].link_ref,ref);assert.throws(()=>m.catLinkDetails({...d,rows:[{...r,link_state:'pending'}]}));assert.throws(()=>m.catLinkDetails({...d,rows:[{...r,release_url:'https://github.com/x'}]}));
assert.equal(m.resolvedLink({url:'https://github.com/a',state:'allow',domain:'github.com'}).domain,'github.com');assert.throws(()=>m.resolvedLink({url:'https://evil.example/a',state:'allow',domain:'github.com'}));assert.throws(()=>m.resolvedLink({url:'https://github.com/a',state:'blocked',domain:'github.com'}));
const risk={state:'risk',domain:'pan.baidu.com'};assert(m.visitorNeedsWarning(risk,m.cleanVisitorPref(null)));assert(!m.visitorNeedsWarning(risk,m.cleanVisitorPref({mode:'once',seen:['pan.baidu.com']})));assert(m.visitorNeedsWarning(risk,m.cleanVisitorPref({mode:'once',seen:['mega.nz']})));assert(!m.visitorNeedsWarning(risk,m.cleanVisitorPref({mode:'never'})));
if(name==='userscript'){assert(m.communityRoute('/rest/v1/rpc/slf_catalog_open_link','POST'));assert(m.communityRoute('/rest/v1/rpc/slf_link_rules','POST'));}
for(const state of ['pending','blocked','none']){
 const row={...r,has_link:state!=='none',link_state:state,link_domain:null,link_ref:null};
 assert.equal(m.catLinkDetails({...d,rows:[row]}).rows[0].link_ref,null);
 assert.throws(()=>m.catLinkDetails({...d,rows:[{...row,link_domain:'github.com'}]}));
 assert.throws(()=>m.catLinkDetails({...d,rows:[{...row,link_ref:ref}]}));
}
for(const state of ['allow','risk']){
 assert.throws(()=>m.catLinkDetails({...d,rows:[{...r,link_state:state,link_ref:null}]}));
 assert.throws(()=>m.catLinkDetails({...d,rows:[{...r,link_state:state,link_domain:'https://github.com'}]}));
}
console.log('PASS: '+name+' exact domain policy, blocked/pending projection, URL revalidation, visitor warning preferences');
}


for(const [name,m] of [['userscript',userscript],['standalone catalog',catalog]]){
 const ref='00000000-0000-0000-0000-000000000123';
 const row={language:'zh-CN',status:'published',public_name:null,has_link:true,confirmed_at:new Date().toISOString(),link_state:'risk',link_domain:'github.com',link_ref:ref,link_kind:'download',link_summary:'/user/repo/releases/download/v1/patch.exe',has_release_page:true};
 const data={version:'1',more:false,rows:[row]};
 assert.equal(m.catLinkDetailsV2(data).rows[0].link_kind,'download');
 for(const state of ['pending','blocked','none']){
  const hidden={...row,has_link:state!=='none',link_state:state,link_domain:null,link_ref:null,link_kind:null,link_summary:null,has_release_page:false};
  assert.equal(m.catLinkDetailsV2({...data,rows:[hidden]}).rows[0].link_summary,null);
  assert.throws(()=>m.catLinkDetailsV2({...data,rows:[{...hidden,link_summary:'secret'}]}));
 }
 assert.throws(()=>m.catLinkDetailsV2({...data,rows:[{...row,link_kind:'unexpected'}]}));
 assert.throws(()=>m.catLinkDetailsV2({...data,rows:[{...row,link_summary:'x'.repeat(98)}]}));
 for(const kind of ['download','unknown'])for(const mode of ['always','once','never']){
  const link=m.resolvedLinkV2({domain:'github.com',state:'risk',url:'https://github.com/u/r/releases/download/v1/file.exe',kind});
  assert(m.visitorNeedsWarning(link,m.cleanVisitorPref({mode,seen:['github.com']})));
 }
 for(const n of ['小明汉化组','newbility','汉化组_01','官方中文汉化组'])assert(m.nicknameValid(n),n);
 for(const n of ['','https://example.com','example.com','www.example.com','管理员','官方管理员','Ａｄｍｉｎ','a\u200bb','<script>','x'.repeat(31)])assert(!m.nicknameValid(n),n);
 console.log('PASS: '+name+' Preview 2 summary validation, forced warnings and nickname rules');
}

for(const [name,m] of [['userscript',userscript],['standalone catalog',catalog]]){
 const valid={domain:'github.com',state:'allow',kind:'page',url:'https://github.com/user/project/releases/tag/v1.0'};
 assert.equal(m.resolvedReleasePage(valid).url,valid.url);
 for(const url of ['https://github.com.evil.example/user/project/releases/tag/v1','https://github.com/user/project/releases/download/v1/file.exe','https://github.com/user/project/releases/tag/v1?next=x','https://github.com/user/project/releases/tag/v1#x','https://github.com/user/../releases/tag/v1','https://github.com/user/project/releases/tag/%2e%2e'])assert.throws(()=>m.resolvedReleasePage({...valid,url}),url);
 assert.throws(()=>m.resolvedReleasePage({...valid,state:'blocked'}));
 assert.throws(()=>m.resolvedReleasePage({...valid,kind:'download'}));
 const row={language:'zh-CN',status:'published',public_name:null,has_link:true,confirmed_at:new Date().toISOString(),link_state:'risk',link_domain:'github.com',link_ref:'00000000-0000-0000-0000-000000000123',link_kind:'download',link_summary:'/user/project/releases/download/v1/patch.exe',has_release_page:true};
 const data={version:'1',more:false,rows:[row]};
 assert(m.catLinkDetailsV2(data).rows[0].has_release_page);
 for(const bad of [{has_release_page:'true'},{link_kind:'page'},{link_domain:'gitlab.com'},{link_state:'pending',link_domain:null,link_ref:null,link_kind:null,link_summary:null}])assert.throws(()=>m.catLinkDetailsV2({...data,rows:[{...row,...bad}]}));
 if(name==='userscript')assert(m.communityRoute('/rest/v1/rpc/slf_catalog_release_page_v2','POST'));
 console.log('PASS: '+name+' validates derived release page and shortcut metadata');
}


for(const [name,m] of [['userscript',userscript],['standalone catalog',catalog]]){
 const ref='00000000-0000-0000-0000-000000000321';
 const row={language:'zh-CN',status:'published',public_name:null,has_link:true,confirmed_at:new Date().toISOString(),link_state:'risk',link_domain:'github.com',link_ref:ref,link_kind:'download',link_summary:'查看完整地址',has_release_page:true,report_ref:ref,link_display:{domain_policy:'allow',extension:'ZIP',platform:'GitHub',subject:'newbility/Disney_Epic_Mickey_2_CN',type:'download',version:'v0.1.4-dev'}};
 const d={version:'1',more:false,rows:[row]};
 const parsed=m.catLinkDetailsV3(d).rows[0];assert.equal(parsed.report_ref,ref);
 const lines=m.linkDisplayLines(parsed).join('\n');assert(lines.includes('允许平台'));assert(lines.includes('仓库：newbility/Disney_Epic_Mickey_2_CN'));assert(lines.includes('版本：v0.1.4-dev'));assert(lines.includes('ZIP 文件'));assert(lines.includes('强制提醒'));assert(!lines.includes('/releases/download/'));
 const hidden={...row,has_link:false,link_state:'none',link_domain:null,link_ref:null,link_kind:null,link_summary:null,has_release_page:false,link_display:null};
 assert.equal(m.catLinkDetailsV3({...d,rows:[hidden]}).rows[0].report_ref,ref);
 assert.throws(()=>m.catLinkDetailsV3({...d,rows:[{...hidden,link_display:row.link_display}]}));
 for(const bad of [{extension:'<script>'},{platform:'x'.repeat(51)},{subject:'bad\ntext'},{type:'page'},{domain_policy:'blocked'}])assert.throws(()=>m.catLinkDetailsV3({...d,rows:[{...row,link_display:{...row.link_display,...bad}}]}));
 assert.throws(()=>m.catLinkDetailsV3({...d,rows:[{...row,report_ref:null}]}));
 assert.deepEqual(m.reportPayload(ref,'malware',' evidence '),{p_ref:ref,p_reason:'malware',p_description:'evidence'});
 for(const args of [[ref,'invalid','x'],[ref,'other',''],[ref,'malware','a'.repeat(1001)],[ref,'malware','a\tb'],['invalid','malware','x']])assert.throws(()=>m.reportPayload(...args));
 assert.equal(m.reportPayload(ref,'other','line one\r\nline two').p_description,'line one\nline two');assert(m.reportAccepted({accepted:true}));assert.throws(()=>m.reportAccepted({accepted:true,case_id:ref}));
 if(name==='userscript'){assert(m.communityRoute('/rest/v1/rpc/slf_report_submit','POST'));assert(m.communityRoute('/rest/v1/rpc/slf_catalog_link_details_v3','POST'));}
 console.log('PASS: '+name+' structured summary, independent report reference and strict payload');
}


{
 const m=userscript,id='00000000-0000-0000-0000-000000000321',time='2026-12-15T02:00:00Z';
 const sanction={sanction_id:id,scope:'link',reason:'测试',state:'active',issued_at:time,ends_at:'2026-12-22T02:00:00Z',lifted_at:null,lift_reason:null,appeal_id:null,appeal_state:null,appeal_statement:null,decision_reason:null,decided_at:null};
 const data={unread:1,active:[{scope:'link',ends_at:sanction.ends_at}],sanctions:[sanction],notices:[{notice_id:id,sanction_id:id,kind:'issued',message:'测试',created_at:time,read_at:null}]};
 assert.deepEqual(m.governanceData(data),data);
 for(const bad of [{...data,unread:-1},{...data,active:[{scope:'warning',ends_at:null}]},{...data,sanctions:[{...sanction,scope:'invalid'}]},{...data,sanctions:[{...sanction,issued_at:'invalid'}]},{...data,notices:[{...data.notices[0],notice_id:'bad'}]}])assert.throws(()=>m.governanceData(bad));
 assert.deepEqual(m.appealPayload(id,' line one\r\nline two '),{p_sanction:id,p_statement:'line one\nline two'});
 for(const args of [[id,''],[id,'a'.repeat(1001)],['bad','reason'],[id,'a\tb']])assert.throws(()=>m.appealPayload(...args));
 assert(m.governanceAccepted({ok:true}));assert.throws(()=>m.governanceAccepted({ok:false}));
 for(const endpoint of ['slf_my_governance','slf_my_notice_read','slf_my_appeal'])assert(m.communityRoute('/rest/v1/rpc/'+endpoint,'POST'));
 assert(!m.communityRoute('/rest/v1/rpc/slf_admin_sanction_issue','POST'));
 console.log('PASS: private governance inbox and appeal validation; user client has no administrator RPCs');
}


{
 const m=userscript,id='00000000-0000-0000-0000-000000000321',time='2026-12-15T02:00:00Z',due='2026-12-22T02:00:00Z',suspend='2026-12-29T02:00:00Z';
 const data={unread:1,active_games:49,notices:[{notice_id:id,kind:'issued',created_at:time}],progress:[{appid:123,language:'zh-CN',status:'planned',state:'soon',due_at:due,suspend_at:suspend}]};
 assert.deepEqual(m.noticeSummary(data),data);const first=m.noticeEventDelta([],data);assert.equal(first.fresh.length,2);
 assert.deepEqual(m.noticeEventDelta(first.seen,data).fresh,[]);
 const later={...data,progress:[{...data.progress[0],state:'due'}]};assert.equal(m.noticeEventDelta(first.seen,later).fresh.length,1);
 const same={...data,progress:[{...data.progress[0],due_at:'2026-12-22T10:00:00+08:00'}]};assert.deepEqual(m.noticeEventDelta(first.seen,same).fresh,[]);
 assert.equal(m.progressActiveGames([{appid:1,visible:true,status:'planned'},{appid:1,visible:true,status:'testing'},{appid:2,visible:true,status:'published'},{appid:3,visible:false,status:'planned'}]),1);
 for(const bad of [{...data,unread:-1},{...data,progress:[{...data.progress[0],state:'invalid'}]},{...data,notices:[{...data.notices[0],notice_id:'bad'}]}])assert.throws(()=>m.noticeSummary(bad));
 for(const endpoint of ['slf_my_notice_summary','slf_progress_confirm','slf_sharing_apply_v2'])assert(m.communityRoute('/rest/v1/rpc/'+endpoint,'POST'));
 const state={mode:'auto',statuses:['planned','translating'],link_policy:'none',projects:[{appid:123,language:'zh-CN',status:'planned',choice:'inherit',visible:false,progress_state:'suspended'}]};
 assert.deepEqual(m.sharingAutoEntries(state,['123'],{'123':{status:'汉化中'}},'zh-CN'),[]);
 assert.deepEqual(m.sharingPreview({'123':{status:'汉化中'}},state,{mode:'auto',statuses:['planned','translating'],link_policy:'none'},'zh-CN'),[]);
 console.log('PASS: private notification summary, deduplicated progress events and no automatic restoration');
}
