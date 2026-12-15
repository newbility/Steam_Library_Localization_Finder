'use strict';
const URL_BASE='https://kiwzqsxlcfjucrygmooc.supabase.co',KEY='sb_publishable_k6LWm66cOfDMeTI-A7jazA_VaHUkQqD';
const CALLBACKS=['https://newbility.github.io/Steam_Library_Localization_Finder/admin/','http://localhost:18765/admin/'];
function callbackURL(origin,pathname){const url=origin+pathname;if(!CALLBACKS.includes(url))throw Error('请使用正式配置或固定本机预览的管理后台路径');return url;}
const PENDING='slf-admin-pkce-v1';
const ROLES={superadmin:'超级管理员',admin:'管理员',reviewer:'审核员'};
const RPCS=['me','overview','cases','case_detail','case_review','unknown','rules','rule_preview','rule_set','roles','role_set','identity_lookup','audit','sanction_target','sanction_issue','sanctions','sanction_lift','appeals','appeal_decide'];
const REASONS={malware:'疑似恶意程序',phishing:'钓鱼诈骗',impersonation:'冒充盗用',broken:'失效或不符',false_progress:'虚假进度或占坑',advertising:'广告',violation:'违规内容',other:'其他'};
const isObj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
function b64(bytes){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function adminRoute(path){return ['/auth/v1/token?grant_type=pkce','/auth/v1/logout?scope=local',...RPCS.map(x=>'/rest/v1/rpc/slf_admin_'+x)].includes(path);}
function identityNames(raw){const u=raw?.github_username,n=raw?.github_display_name;return {github_username:typeof u==='string'&&/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(u)?u:null,github_display_name:typeof n==='string'&&[...n.trim()].length>0&&[...n.trim()].length<=100&&!/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(n)?n.trim():null};}
function identityLabel(id,raw){const n=identityNames(raw),names=[];if(n.github_username)names.push('@'+n.github_username);if(n.github_display_name&&n.github_display_name.toLowerCase()!==n.github_username?.toLowerCase())names.push(n.github_display_name);return (names.length?names.join(' · ')+' · ':'')+'GitHub ID '+id;}
function readIdentity(raw){if(!isObj(raw)||!Object.hasOwn(ROLES,raw.role)||typeof raw.github_id!=='string'||!/^[1-9][0-9]{0,19}$/.test(raw.github_id))throw Error('管理权限响应无效');return {github_id:raw.github_id,role:raw.role,...identityNames(raw)};}
function readIdentityLookup(raw,id){if(!isObj(raw)||raw.github_id!==id||(raw.role!==null&&!Object.hasOwn(ROLES,raw.role)))throw Error('账号核对响应无效');return {github_id:id,role:raw.role,...identityNames(raw)};}
function can(role,tab){return Object.hasOwn(ROLES,role)&&(['cases','unknown','sanctions','appeals'].includes(tab)||(['rules'].includes(tab)&&role!=='reviewer')||(['roles','audit'].includes(tab)&&role==='superadmin'));}
function rulePayload(domain,scope,target,shape,state){domain=String(domain).trim().toLowerCase();target=String(target).trim();if(!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(domain)||!['domain','path','exact'].includes(scope)||!['prefix','bilibili_video'].includes(shape)||!['allow','risk','blocked','remove'].includes(state))throw Error('链接规则参数无效');if(scope==='domain'){target=domain;shape='prefix';}if(scope==='path'&&(!/^\/[A-Za-z0-9_/-]+\/$/.test(target)||target.includes('//')))throw Error('路径必须以 / 开头和结尾');if(scope==='path'&&shape==='bilibili_video'&&!supportsVideoShape(domain,scope,target))throw Error('B站视频标识仅适用于 www.bilibili.com 的 /video/ 路径');if(scope==='exact'){let u;try{u=new URL(target);}catch{throw Error('请输入完整 HTTPS 地址');}if(u.protocol!=='https:'||u.hostname!==domain||u.username||u.password||u.port||u.hash)throw Error('完整地址须为指定域名的 HTTPS 地址，不含片段');target=u.href;shape='prefix';}return {p_domain:domain,p_scope:scope,p_target:target,p_shape:shape,p_state:state};}

const RULE_STATES={allow:'允许',risk:'风险提醒',blocked:'禁止'};
const RULE_SCOPES={domain:'整个域名',path:'指定路径',exact:'单个链接'};
const PLATFORM_NAMES={'github.com':'GitHub','gitlab.com':'GitLab','keylol.com':'其乐论坛','steamcommunity.com':'Steam 社区','nexusmods.com':'Nexus Mods','www.nexusmods.com':'Nexus Mods','itch.io':'itch.io','www.itch.io':'itch.io','moddb.com':'Mod DB','www.moddb.com':'Mod DB','www.bilibili.com':'哔哩哔哩 B站','pan.baidu.com':'百度网盘','yun.baidu.com':'百度网盘','pan.quark.cn':'夸克网盘','drive.google.com':'Google Drive','docs.google.com':'Google Docs','mega.nz':'MEGA','mediafire.com':'MediaFire','www.mediafire.com':'MediaFire','dropbox.com':'Dropbox','www.dropbox.com':'Dropbox','onedrive.live.com':'OneDrive','115.com':'115网盘','123pan.com':'123云盘','www.123pan.com':'123云盘','alipan.com':'阿里云盘','www.alipan.com':'阿里云盘','aliyundrive.com':'阿里云盘','www.aliyundrive.com':'阿里云盘','ctfile.com':'城通网盘','lanzou.com':'蓝奏云','lanzoux.com':'蓝奏云','moyu.moe':'Moyu','www.moyu.moe':'Moyu','kaguraserver.com':'KaguraServer','patch.moe':'Patch.moe','localhost':'本地地址','1drv.ms':'OneDrive 短网址'};
function ruleRows(raw){if(!Array.isArray(raw)||raw.length>100)throw Error('规则列表响应无效');for(const r of raw){if(!isObj(r)||!Object.hasOwn(RULE_STATES,r.state)||!Object.hasOwn(RULE_SCOPES,r.scope)||typeof r.domain!=='string'||typeof r.target!=='string'||!['prefix','bilibili_video'].includes(r.shape))throw Error('规则列表条目无效');}return raw;}
function platformName(domain){return Object.hasOwn(PLATFORM_NAMES,domain)?PLATFORM_NAMES[domain]:'';}
function filterRules(rows,query='',state='all',scope='all'){const q=query.trim().toLowerCase();return rows.filter(r=>(state==='all'||r.state===state)&&(scope==='all'||r.scope===scope)&&(!q||[r.domain,r.target,platformName(r.domain),RULE_SCOPES[r.scope],RULE_STATES[r.state]].some(t=>t.toLowerCase().includes(q)))).sort((a,b)=>a.domain.localeCompare(b.domain)||Object.keys(RULE_SCOPES).indexOf(a.scope)-Object.keys(RULE_SCOPES).indexOf(b.scope)||a.target.localeCompare(b.target));}
function ruleCounts(rows){return {all:rows.length,allow:rows.filter(r=>r.state==='allow').length,risk:rows.filter(r=>r.state==='risk').length,blocked:rows.filter(r=>r.state==='blocked').length};}
async function loadRuleBatch(request,start=0,maxPages=10){const rows=[];let offset=start;for(let i=0;i<maxPages&&offset<=10000;i++){const page=ruleRows(await request({p_offset:offset}));rows.push(...page);offset+=page.length;if(page.length<100)return {rows,next:null,truncated:false};}return {rows,next:offset<=10000?offset:null,truncated:offset>10000};}


const TIME_FORMAT=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function beijingTime(value){if(typeof value!=='string'||!value||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value))return '时间未知';const d=new Date(value);if(!Number.isFinite(d.getTime()))return '时间未知';const p=Object.fromEntries(TIME_FORMAT.formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day+' '+p.hour+':'+p.minute+':'+p.second+'（北京时间）';}
const AUDIT_ACTIONS={bootstrap:'初始化超级管理员',rule_allow:'设置允许规则',rule_risk:'设置风险提醒规则',rule_blocked:'设置禁止规则',rule_remove:'删除链接规则',emergency_block:'紧急禁止链接',case_resolve:'举报结案',case_dismiss:'驳回举报',case_block_link:'屏蔽链接并结案',role_set:'调整管理员权限',sanction_issue:'作出社区处罚',sanction_lift:'解除社区处罚',appeal_decide:'处理申诉'};
const CASE_STATES={pending:'待处理',resolved:'已结案',dismissed:'已驳回'};
function auditSummary(r){const before=isObj(r.before_data)?r.before_data:null,after=isObj(r.after_data)?r.after_data:null,d=after||before||{},action=AUDIT_ACTIONS[r.action]||r.action,lines=[];
 if(d.domain)lines.push('平台 / 域名：'+(platformName(d.domain)?platformName(d.domain)+' · ':'')+d.domain);
 if(d.scope)lines.push(Object.hasOwn(SANCTION_SCOPES,d.scope)?'处罚类型：'+SANCTION_SCOPES[d.scope]:'规则范围：'+(RULE_SCOPES[d.scope]||d.scope));if(d.github_id)lines.push('对象 GitHub ID：'+d.github_id);if(Object.hasOwn(d,'ends_at'))lines.push('期限：'+(d.ends_at?beijingTime(d.ends_at):d.scope==='warning'?'无功能限制':'永久'));
 if(d.shape&&d.scope==='path')lines.push('路径类型：'+(d.shape==='bilibili_video'?'B站有效视频标识':'普通路径前缀'));
 if(d.state!==undefined){const label=v=>RULE_STATES[v]||CASE_STATES[v]||SANCTION_STATES[v]||(v==='remove'?'已删除规则':v==null?'无原规则':String(v));lines.push('状态变更：'+label(before?.state)+' → '+label(after?.state));}
 if(d.role!==undefined){const label=v=>ROLES[v]||(v==='remove'?'已移除':v==null?'无原角色':String(v));lines.push('角色变更：'+label(before?.role)+' → '+label(after?.role));}
 return {title:action+' · '+r.target,lines,reason:r.action==='bootstrap'&&r.reason==='Explicit initial SQL Editor bootstrap'?'通过 SQL Editor 手动初始化第一位超级管理员':r.reason};
}
function supportsVideoShape(domain,scope,target){return String(domain).trim().toLowerCase()==='www.bilibili.com'&&scope==='path'&&String(target).trim()==='/video/';}


function checkedRuleImpact(raw){if(!isObj(raw)||!Number.isSafeInteger(raw.candidate_count)||raw.candidate_count<0)throw Error('影响范围响应无效，请重新核对。');return raw.candidate_count;}
function checkedRuleReason(raw){const r=String(raw??'').replace(/\r\n?/g,'\n').trim();if(!r)throw Error('请填写操作理由后再保存。');if([...r].length>1000||/[\x00-\x09\x0b-\x1f\x7f-\x9f]/.test(r))throw Error('操作理由最多1000字，且不能含异常控制字符。');return r;}
async function prepareRuleSave(v,reason,preview,check){const r=checkedRuleReason(reason),key=JSON.stringify(v);const count=preview?.key===key?checkedRuleImpact({candidate_count:preview.count}):checkedRuleImpact(await check(v));return {payload:{...v,p_reason:r},preview:{key,count}};}


const SANCTION_SCOPES={warning:'违规警告',report:'限制举报',link:'限制公开链接',registration:'限制新登记及重新公开',community:'暂停全部社区共享及举报'};
const SANCTION_STATES={warning:'警告',active:'生效中',expired:'已到期',lifted:'已解除',pending:'待处理',accepted:'申诉通过',rejected:'申诉驳回'};
function sanctionOptions(role,linked){if(!Object.hasOwn(ROLES,role)||role==='reviewer'&&!linked)return [];return Object.entries(SANCTION_SCOPES).filter(([k])=>role!=='reviewer'||['warning','report','link'].includes(k));}
function sanctionPayload(role,caseId,githubId,scope,days,reason){const linked=!!caseId;if(linked===!!githubId||linked&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(caseId)||!linked&&!/^[1-9][0-9]{0,19}$/.test(githubId||'')||!sanctionOptions(role,linked).some(([k])=>k===scope))throw Error('处罚对象或类型无效');const limit=role==='reviewer'?1:role==='admin'?30:365;let n=null;if(scope!=='warning'){if(days==='permanent'){if(role!=='superadmin'||scope!=='community')throw Error('仅超级管理员可永久暂停社区功能');}else{if(!/^[1-9]\d*$/.test(String(days))||Number(days)>limit)throw Error('当前角色允许的期限为1–'+limit+'天');n=Number(days);}}return {p_case:caseId||null,p_github_id:githubId||null,p_scope:scope,p_days:n,p_reason:checkedRuleReason(reason)};}
function sanctionEffect(k){return ({warning:'只通知，不限制社区功能。',report:'禁止提交新举报，仍可撤销登记和申诉。',link:'移除该账号现有公开链接，保留汉化状态。解除后须重新明确授权链接。',registration:'禁止新增及重新公开登记，已有公开状态可以更新或撤销。',community:'暂停共享和举报，隐藏该账号全部登记并清除公开链接；解除后需重新授权。私人记录及备份不受影响。'})[k]||'';}


const ADMIN_ERROR_ZH=Object.freeze({
 "Stable GitHub identity required": "无法核实稳定的 GitHub 数字身份，请重新登录。",
 "Administrator permission required": "当前账号没有执行此操作的管理员权限。",
 "Management reason required": "请填写有效的操作理由（1–1000字）。",
 "Invalid case query": "案件查询条件无效，请重新选择。",
 "Case not found": "案件不存在或已不可用。",
 "Conflict of interest": "此案件涉及本人登记或举报，请由其他管理员处理。",
 "Invalid review action": "审核操作无效。",
 "Case already closed": "案件已经结案，请刷新列表。",
 "Higher or equal administrator requires independent review": "涉及同级或更高级管理员，须由符合权限的独立管理员复核。",
 "Original link no longer current": "原举报链接已修改或撤销，请重新核对案件。",
 "Invalid link": "链接格式无效。",
 "Invalid page": "分页参数无效，请刷新列表。",
 "Invalid link rule": "链接规则参数无效，请核对域名、范围及策略。",
 "Invalid role request": "管理员角色调整参数无效。",
 "Cannot change own role": "不能调整自己的管理员权限。",
 "Last superadministrator": "必须保留至少一名超级管理员。",
 "GitHub account must sign in first": "未找到该 GitHub 账号的社区登录记录，请核对数字 ID。该账号须至少登录过一次社区服务。",
 "Invalid GitHub ID": "请输入有效的 GitHub 数字 ID。",
 "Community publication restricted": "该账号的社区共享功能受限。",
 "New community registration restricted": "该账号暂时不能新增或重新公开社区登记。",
 "Community links restricted": "该账号暂时不能发布公开链接。",
 "Community reporting restricted": "该账号暂时不能提交举报。",
 "Independent higher administrator required": "不能处罚本人、同级或更高级管理员；请由符合权限的独立管理员处理。",
 "Invalid sanction scope": "处罚类型无效。",
 "Warning has no duration": "警告不设置期限。",
 "Permanent community suspension requires superadministrator": "只有超级管理员可以永久暂停全部社区功能。",
 "Invalid sanction duration": "处罚期限无效，请核对天数。",
 "Reviewer sanction limit": "审核员只能依据待处理案件发警告或执行最多1天的举报、链接限制。",
 "Administrator sanction limit": "管理员的限期处罚最多30天。",
 "Select one sanction target": "请选择一个处罚对象：举报案件或 GitHub 数字 ID。",
 "Case identity changed": "案件关联的身份已变化，请重新核对。",
 "Matching active sanction already exists": "该账号已有同类型生效处罚，请先核对处罚记录。",
 "Invalid inbox request": "通知查询参数无效。",
 "Notice unavailable": "通知不存在或无权访问。",
 "Sanction unavailable": "处罚记录不存在或无权访问。",
 "Sanction already lifted": "该处罚已解除，请刷新记录。",
 "Appeal already submitted": "该处罚已经提交过申诉。",
 "Conflict of interest or higher administrator required": "存在利益冲突或权限不足，请由符合权限的独立管理员处理。",
 "Independent appeal reviewer required": "原处罚人不能驳回针对自己决定的申诉，请由其他具备权限的管理员复核。",
 "Reviewer cannot review this sanction": "审核员无权处理此项处罚或申诉。",
 "Superadministrator required": "此操作须由超级管理员执行。",
 "Invalid appeal decision": "申诉处理决定无效。",
 "Appeal unavailable": "申诉不存在或无权访问。",
 "Appeal already decided": "该申诉已处理，请刷新列表。",
 "Community request limit reached; retry in 60 seconds": "社区服务请求过于频繁，请60秒后重试。",
 "authentication required": "登录状态无效，请重新登录。",
 "GitHub authentication required": "请先通过 GitHub 登录社区账号。",
 "Invalid sharing request": "社区共享请求无效。",
 "Sharing revision changed; review again": "社区授权已变化，请重新核对。",
 "Invalid sharing settings": "社区共享设置无效。",
 "GitHub public username unavailable": "暂时无法读取 GitHub 用户名。",
 "Invalid project entry": "登记项目参数无效。",
 "Invalid project fields": "登记项目字段无效。",
 "Sharing record capacity reached": "社区登记数量已达到容量上限。"
});
function adminErrorMessage(status,raw){if(typeof raw==='string'&&Object.hasOwn(ADMIN_ERROR_ZH,raw))return ADMIN_ERROR_ZH[raw];if(status===401)return '管理会话已失效，请重新登录。';if(status===403)return '当前操作未获授权，请核对管理权限。';if(status===404)return '请求的资源不存在或当前不可用。';if(status===409)return '记录状态已变化或操作重复，请刷新后核对。';if(status===429)return '请求过于频繁，请稍后重试。';if(status>=500)return '社区服务暂时异常，请稍后重试。';return '社区请求失败（HTTP '+status+'），请核对输入或刷新页面。';}
function adminSessionError(e){return e.status===401||(e.status===403&&['Administrator permission required','GitHub authentication required','Stable GitHub identity required','authentication required'].includes(e.serverMessage));}

async function request(path,body,access,fetcher=fetch){if(!adminRoute(path))throw Error('拒绝未授权接口');const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const headers={apikey:KEY,'Content-Type':'application/json',Accept:'application/json'};if(access)headers.Authorization='Bearer '+access;const res=await fetcher(URL_BASE+path,{method:'POST',headers,body:JSON.stringify(body),credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});if(!res.ok){let raw='';try{const e=await res.json();if(typeof e.message==='string')raw=e.message.slice(0,300);}catch{}const e=Error(adminErrorMessage(res.status,raw));e.status=res.status;e.serverMessage=raw;throw e;}if(res.status===204)return null;const t=await res.text();if(t.length>2000000)throw Error('响应超过限制');return t?JSON.parse(t):null;}finally{clearTimeout(timer);}}
if(typeof module==='object'&&module.exports){module.exports={adminRoute,readIdentity,can,rulePayload,request,callbackURL,filterRules,ruleCounts,loadRuleBatch,ruleRows,beijingTime,auditSummary,supportsVideoShape,checkedRuleImpact,checkedRuleReason,prepareRuleSave,identityNames,identityLabel,readIdentityLookup,sanctionPayload,sanctionOptions,sanctionEffect,adminErrorMessage,adminSessionError};}else{
const $=id=>document.getElementById(id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;};
let session=null,identity=null,epoch=0,tab='cases',busy=false;
let ruleView={query:'',state:'all',scope:'all'};
function message(t){$('status').textContent=t;}
function renderRole(){ $('identity').textContent=ROLES[identity.role]+' · '+identityLabel(identity.github_id,identity);for(const b of $('tabs').querySelectorAll('button'))b.hidden=!can(identity.role,b.dataset.tab);}
function clear(){epoch++;session=null;identity=null;ruleView={query:'',state:'all',scope:'all'};$('dashboard').hidden=true;$('panel').replaceChildren();$('stats').replaceChildren();$('identity').textContent='';$('login').hidden=false;$('logout').hidden=true;sessionStorage.removeItem(PENDING);}
function button(text,action,cls){const b=node('button',text);if(cls)b.className=cls;b.onclick=async e=>{if(!e.isTrusted||b.disabled||busy)return;busy=true;b.disabled=true;try{await action();}catch(err){if(adminSessionError(err)){clear();message('管理权限失效或不足，请重新登录：'+err.message);}else message(err.message);}finally{busy=false;b.disabled=false;}};return b;}
function field(parent,label,control){const l=node('label',label);l.append(control);parent.append(l);return control;}
function input(parent,label,value=''){const n=node('input');n.value=value;return field(parent,label,n);}
function select(parent,label,values,initial){const n=node('select');for(const [v,t] of values){const o=node('option',t);o.value=v;n.append(o);}if(initial)n.value=initial;return field(parent,label,n);}
function box(parent,title){const e=node('div');e.className='entry';if(title)e.append(node('strong',title));parent.append(e);return e;}
function reason(parent){const t=node('textarea');t.maxLength=1000;return field(parent,'操作理由（必填）',t);}
function list(raw,max){if(!Array.isArray(raw)||raw.length>max||raw.some(x=>!isObj(x)))throw Error('管理列表响应无效');return raw;}
async function rpc(name,body={}){if(!session||session.exp<=Date.now())throw Object.assign(Error('管理会话已过期'),{status:401});const current=epoch,raw=await request('/rest/v1/rpc/slf_admin_'+name,body,session.token);if(current!==epoch)throw Error('管理会话已变化');return raw;}
async function login(){const callback=callbackURL(location.origin,location.pathname);const verifier=b64(crypto.getRandomValues(new Uint8Array(48))),challenge=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));sessionStorage.setItem(PENDING,JSON.stringify({verifier,created:Date.now()}));const u=new URL(URL_BASE+'/auth/v1/authorize');u.searchParams.set('provider','github');u.searchParams.set('redirect_to',callback);u.searchParams.set('code_challenge',challenge);u.searchParams.set('code_challenge_method','s256');location.assign(u.href);}
async function callback(){const params=new URLSearchParams(location.search),code=params.get('code'),hasError=params.has('error')||params.has('error_description');if(!code&&!hasError){if(location.hash)history.replaceState(null,'',location.pathname);return;}history.replaceState(null,'',location.pathname);let p;try{p=JSON.parse(sessionStorage.getItem(PENDING)||'null');}catch{}sessionStorage.removeItem(PENDING);if(hasError||!code||!p||!(/^[A-Za-z0-9_-]{64}$/.test(p.verifier))||Date.now()-p.created>600000||p.created>Date.now() )throw Error('登录回调无效，请重新登录');callbackURL(location.origin,location.pathname);const raw=await request('/auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:p.verifier});if(!isObj(raw)||typeof raw.access_token!=='string'||!/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(raw.access_token)||raw.access_token.length>16000)throw Error('登录响应无效');const exp=Math.min(Number(raw.expires_at)*1000||Date.now()+Number(raw.expires_in)*1000,Date.now()+3600000);if(!Number.isFinite(exp)||exp<=Date.now())throw Error('登录已过期');session={token:raw.access_token,exp};identity=readIdentity(await rpc('me'));renderRole();$('dashboard').hidden=false;$('login').hidden=true;$('logout').hidden=false;await overview();await show('cases');message('管理权限已核验。');}
async function overview(){const d=await rpc('overview');$('stats').replaceChildren();for(const [k,t] of [['high','高风险待处理'],['normal','普通待处理'],['closed','已结案'],['unknown_domains','未收录/待处理域名'],['pending_appeals','待处理申诉']]){if(!Number.isSafeInteger(d[k])||d[k]<0)throw Error('统计响应无效');const e=node('div');e.className='stat';e.append(node('span',t),node('strong',d[k]));$('stats').append(e);}}
function pages(parent,offset,size,rows,load){const line=node('div');line.className='line';if(offset)line.append(button('上一页',()=>load(offset-size)));if(rows.length===size&&offset<10000)line.append(button('下一页',()=>load(offset+size)));parent.append(line);}
async function show(name,offset=0,state='pending'){if(!identity||!can(identity.role,name))throw Error('当前角色无权访问');tab=name;const panel=$('panel');panel.replaceChildren();for(const b of $('tabs').querySelectorAll('button'))b.setAttribute('aria-current',String(b.dataset.tab===name));panel.append(node('h2',({cases:'举报案件',unknown:'未收录域名统计',rules:'三级链接规则',roles:'管理员权限',audit:'操作审计',sanctions:'处罚记录',appeals:'申诉处理'})[name]));
if(name==='cases'){const st=select(panel,'案件状态',[['pending','待处理'],['resolved','已结案'],['dismissed','已驳回']],state);st.onchange=e=>{if(e.isTrusted&&!busy)void safe(()=>show(name,0,st.value));};const rows=list(await rpc('cases',{p_state:state,p_offset:offset}),50);if(!rows.length)panel.append(node('p','暂无案件。'));for(const c of rows){const e=box(panel,'AppID '+c.appid+' · '+c.language+' · '+(c.target_public_name||'匿名汉化者'));e.append(node('p','优先级 '+c.priority+' · '+c.report_count+' 条举报 · 最近举报 '+beijingTime(c.last_report_at)));if(c.conflict)e.append(node('p','涉及本人登记或举报，不可审核。'));else e.append(button('查看案件',()=>detail(c.case_id,state,offset)));}pages(panel,offset,50,rows,n=>show(name,n,state));}
if(name==='unknown'){panel.append(node('p','仅按域名汇总当前待审核候选，不生成强制待办；无完整 URL 或用户身份。'));const rows=list(await rpc('unknown',{p_offset:offset}),50);for(const r of rows){const e=box(panel,r.domain);e.append(node('p',r.registrations+' 条登记 · '+r.users+' 位用户'));if(can(identity.role,'rules'))e.append(button('配置规则',()=>showRulesForm(r.domain)));}if(!rows.length)panel.append(node('p','暂无待收录域名。'));pages(panel,offset,50,rows,n=>show(name,n));}
if(name==='rules'){await showRuleList(panel);}
if(name==='sanctions'){await showSanctions(panel,offset);}
if(name==='appeals'){await showAppeals(panel,offset);}
if(name==='roles'){
 panel.append(node('p','显示最近一次 GitHub 授权记录中的用户名与个人显示名称；权限始终绑定数字 ID，不受改名影响。不可更改自身角色。'));
 const id=input(panel,'GitHub 数字 ID'),role=select(panel,'角色',[...Object.entries(ROLES),['remove','移除']],'reviewer'),why=reason(panel);
 id.inputMode='numeric';id.placeholder='输入已登录过社区的 GitHub 数字 ID';
 const out=node('p','输入 ID 后核对账号，避免授权给错误的人。');out.className='rule-feedback';out.setAttribute('role','status');out.setAttribute('aria-live','polite');panel.append(out);
 let matched=null;
 function feedback(t,kind='info'){out.textContent=t;out.dataset.kind=kind;}
 id.addEventListener('input',()=>{matched=null;feedback('账号 ID 已修改，请重新核对。');});
 async function lookup(){const v=id.value.trim();if(!/^[1-9][0-9]{0,19}$/.test(v))throw Error('请输入有效的 GitHub 数字 ID。');feedback('正在核对 GitHub 账号…');const a=readIdentityLookup(await rpc('identity_lookup',{p_github_id:v}),v);matched=a;feedback(identityLabel(a.github_id,a)+' · 当前角色：'+(a.role?ROLES[a.role]:'普通用户')+(!a.github_username&&!a.github_display_name?'（授权记录暂未提供名称，请核对数字 ID）':''),'success');return a;}
 async function manage(fn){const fields=[id,role,why];for(const f of fields)f.disabled=true;try{await fn();}catch(e){if(adminSessionError(e))throw e;feedback(e.message,'error');}finally{for(const f of fields)f.disabled=false;}}
 const actions=node('div');actions.className='line';actions.append(button('核对 GitHub 账号',()=>manage(lookup)),button('确认权限调整',()=>manage(async()=>{
   const v=id.value.trim(),r=checkedRuleReason(why.value);if(v===identity.github_id)throw Error('不能调整自己的管理员权限。');
   const a=await lookup();if(!confirm('确认调整以下账号权限？\n'+identityLabel(a.github_id,a)+'\n当前：'+(a.role?ROLES[a.role]:'普通用户')+'\n调整为：'+(ROLES[role.value]||'移除管理权限'))) {feedback('已取消，权限未修改。');return;}
   const raw=await rpc('role_set',{p_github_id:a.github_id,p_role:role.value,p_reason:r});if(!isObj(raw)||raw.ok!==true)throw Error('服务器未确认结果，请核对管理员列表及日志。');message('权限调整已记录。');await show(name);
 })));panel.append(actions);
 const heading=node('h3','现有管理员');panel.append(heading);
 for(const r of list(await rpc('roles'),500)){const a=readIdentity(r),e=box(panel,identityLabel(a.github_id,a)+' · '+ROLES[a.role]);e.append(node('p','权限更新时间：'+beijingTime(r.updated_at)));if(a.github_id===identity.github_id)e.append(node('p','当前登录账号'));else e.append(button('调整权限',()=>{id.value=a.github_id;role.value=a.role;matched=a;feedback(identityLabel(a.github_id,a)+' · 当前角色：'+ROLES[a.role]);id.focus();}));}
}
if(name==='audit'){const rows=list(await rpc('audit',{p_offset:offset}),50);for(const r of rows){const summary=auditSummary(r),e=box(panel,(['role_set','bootstrap'].includes(r.action)?(AUDIT_ACTIONS[r.action]+' · '+identityLabel(r.target,r.target_identity)):summary.title)),meta=node('p',beijingTime(r.created_at)+' · 操作者 '+identityLabel(r.actor_github_id,r.actor_identity));meta.className='muted';e.append(meta,node('p','操作理由：'+summary.reason));for(const line of summary.lines){const p=node('p',line);p.className='audit-line';e.append(p);}const details=node('details');details.className='audit-raw';details.append(node('summary','查看原始审计数据（UTC）'),node('pre',JSON.stringify({action:r.action,target:r.target,actor_github_id:r.actor_github_id,created_at:r.created_at,reason:r.reason,before:r.before_data,after:r.after_data},null,2)));e.append(details);}pages(panel,offset,50,rows,n=>show(name,n));}}

async function showRuleList(panel){
 const toolbar=node('div');toolbar.className='rule-toolbar';toolbar.append(button('新增 / 修改规则',()=>showRulesForm('')));
 const q=node('input');q.type='search';q.placeholder='搜索平台、域名、路径…';q.value=ruleView.query;field(toolbar,'搜索规则',q);
 const scope=select(toolbar,'规则范围',[['all','全部范围'],...Object.entries(RULE_SCOPES)],ruleView.scope);
 panel.append(toolbar);
 const filters=node('div');filters.className='rule-filters';filters.setAttribute('aria-label','按策略分类');panel.append(filters);
 const info=node('p');info.className='muted';info.setAttribute('role','status');panel.append(info);
 const result=node('div');result.className='rule-results';panel.append(result);
 const moreArea=node('div');panel.append(moreArea);
 let rows=[],next=0,truncated=false;
 function render(){
  const counts=ruleCounts(rows),filtered=filterRules(rows,ruleView.query,ruleView.state,ruleView.scope);
  for(const b of filters.querySelectorAll('button')){const k=b.dataset.state;b.textContent=(k==='all'?'全部规则':RULE_STATES[k])+' ('+counts[k]+')';b.setAttribute('aria-pressed',String(k===ruleView.state));}
  info.textContent='显示 '+filtered.length+' / '+rows.length+' 条规则'+(next!==null?'（已加载部分，继续加载后可搜索更多）':truncated?'（已达到服务器分页上限）':'')+'。规则数量不等于平台数量；禁止优先、下载强制提醒仍生效。';
  result.replaceChildren();
  if(!filtered.length){result.append(node('p','没有符合条件的规则。'));return;}
  for(const k of Object.keys(RULE_STATES)){
   const group=filtered.filter(r=>r.state===k);if(!group.length)continue;
   const heading=node('h3',RULE_STATES[k]+' · '+group.length+' 条');heading.className='rule-group-title rule-'+k;result.append(heading);
   const wrap=node('div');wrap.className='rule-table-wrap';const table=node('table');table.className='rule-table';
   const head=node('thead'),hr=node('tr');for(const h of ['平台 / 域名','范围','目标 / 限制','操作']){const th=node('th',h);th.scope='col';hr.append(th);}head.append(hr);table.append(head);
   const body=node('tbody');for(const r of group){const tr=node('tr'),domain=node('td'),name=platformName(r.domain);if(name&&name.toLowerCase()!==r.domain.toLowerCase()){domain.append(node('strong',name));const sub=node('div',r.domain);sub.className='muted';domain.append(sub);}else domain.textContent=r.domain;
    const range=node('td',RULE_SCOPES[r.scope]),target=node('td',r.scope==='domain'?'整个域名':r.target);
    if(r.shape==='bilibili_video'){const d=node('div','仅有效 BV / av 视频标识');d.className='muted';target.append(d);}
    const action=node('td');action.append(button('编辑',()=>showRulesForm(r.domain,r)));
    tr.append(domain,range,target,action);body.append(tr);
   }table.append(body);wrap.append(table);result.append(wrap);
  }
 }
 for(const k of ['all',...Object.keys(RULE_STATES)]){const b=node('button');b.dataset.state=k;b.className='rule-filter rule-'+k;b.onclick=e=>{if(e.isTrusted&&!busy){ruleView.state=k;render();}};filters.append(b);}
 q.oninput=e=>{if(e.isTrusted){ruleView.query=q.value;render();}};scope.onchange=e=>{if(e.isTrusted){ruleView.scope=scope.value;render();}};
 toolbar.append(button('清除筛选',()=>{ruleView={query:'',state:'all',scope:'all'};q.value='';scope.value='all';render();}));
 async function load(){const batch=await loadRuleBatch(p=>rpc('rules',p),next);rows.push(...batch.rows);next=batch.next;truncated=batch.truncated;moreArea.replaceChildren();if(next!==null)moreArea.append(button('继续加载更多规则',load));render();}
 info.textContent='正在加载规则…';await load();
}


function actionFeedback(parent){const out=node('p');out.className='rule-feedback';out.setAttribute('role','status');out.setAttribute('aria-live','polite');parent.append(out);return (t,kind='info')=>{out.textContent=t;out.dataset.kind=kind;};}
async function actionLocal(fn,feedback){try{await fn();}catch(e){if(adminSessionError(e))throw e;feedback(e.message||'操作失败','error');}}
function sanctionForm(caseId=null,targetTitle=''){
 const p=$('panel');p.replaceChildren(node('h2',caseId?'依据举报案件处罚':'发出社区处罚'),button('返回',()=>show(caseId?'cases':'sanctions')));
 if(caseId)p.append(node('p','案件对象：'+targetTitle+'；提交处罚将结案。'));
 const id=caseId?null:input(p,'目标 GitHub 数字 ID');
 const scope=select(p,'处罚类型',sanctionOptions(identity.role,!!caseId),'warning'),days=input(p,'期限（天；超级管理员永久封禁填写 permanent）','7'),hint=node('p');hint.className='muted';p.append(hint);
 const why=reason(p),feedback=actionFeedback(p);why.placeholder='将通知给当事人；请勿包含举报人身份、私人信息或未经核实的事实。';
 function sync(){days.disabled=scope.value==='warning';days.closest('label').hidden=days.disabled;days.value=identity.role==='reviewer'?'1':days.value;hint.textContent=sanctionEffect(scope.value)+' '+(identity.role==='reviewer'?'审核员最多1天。':identity.role==='admin'?'管理员最多30天。':'限期最多365天；仅全部社区封禁可选永久。');}
 scope.onchange=sync;sync();if(id)p.append(button('核对目标账号',()=>actionLocal(async()=>{const v=id.value.trim();if(!/^[1-9][0-9]{0,19}$/.test(v))throw Error('输入有效 GitHub 数字 ID');const a=readIdentityLookup(await rpc('sanction_target',{p_github_id:v}),v);feedback(identityLabel(v,a)+' · '+(a.role?ROLES[a.role]:'普通用户'),'success');},feedback)));
 p.append(button('确认处罚',()=>actionLocal(async()=>{const v=sanctionPayload(identity.role,caseId,id?.value.trim()||null,scope.value,days.value,why.value);let who=targetTitle;if(!caseId){const a=readIdentityLookup(await rpc('sanction_target',{p_github_id:v.p_github_id}),v.p_github_id);who=identityLabel(a.github_id,a);}const duration=v.p_scope==='warning'?'无功能限制':v.p_days===null?'永久':v.p_days+'天';
 if(!confirm('确认处罚 '+who+'？\n'+SANCTION_SCOPES[v.p_scope]+' · '+duration+'\n'+sanctionEffect(v.p_scope)+'\n理由：'+v.p_reason))return;
 feedback('正在提交处罚…');const r=await rpc('sanction_issue',v);if(!isObj(r)||r.ok!==true)throw Error('服务器未确认，请核对处罚记录，勿重复提交');message('处罚已提交，通知已记录。');await overview();await show('sanctions');},feedback),'danger'));
}
async function showSanctions(p,offset){
 p.append(node('p','处罚仅作用于社区。到期自动解除限制，不恢复已撤销或屏蔽的内容。无自动按举报量处罚。'));
 if(identity.role!=='reviewer')p.append(button('按 GitHub ID 发出处罚',()=>sanctionForm()));
 const rows=list(await rpc('sanctions',{p_offset:offset}),50);
 for(const r of rows){const e=box(p,identityLabel(r.github_id,r)+' · '+(SANCTION_SCOPES[r.scope]||r.scope));e.append(node('p',(SANCTION_STATES[r.state]||r.state)+' · '+beijingTime(r.issued_at)),node('p','期限：'+(r.ends_at?beijingTime(r.ends_at):r.scope==='warning'?'无功能限制':'永久')),node('p','理由：'+r.reason),node('p','申诉：'+(SANCTION_STATES[r.appeal_state]||'未提交')));if(r.lifted_at)e.append(node('p','解除：'+beijingTime(r.lifted_at)+' · '+(r.lift_reason||'')));else if(r.can_lift===true){const why=reason(e),feedback=actionFeedback(e);e.append(button('解除处罚',()=>actionLocal(async()=>{const reason=checkedRuleReason(why.value);if(!confirm('确认解除？已撤销内容不会自动恢复。'))return;const a=await rpc('sanction_lift',{p_sanction:r.sanction_id,p_reason:reason});if(a?.ok!==true)throw Error('未确认解除结果');message('已解除处罚。');await overview();await show('sanctions',offset);},feedback)));}}
 if(!rows.length)p.append(node('p','暂无处罚记录。'));pages(p,offset,50,rows,n=>show('sanctions',n));
}
async function showAppeals(p,offset){
 p.append(node('p','原处罚人可以纠正并解除处罚，但不能驳回自己的处罚申诉；驳回须由符合权限的独立管理员复核。'));
 const rows=list(await rpc('appeals',{p_offset:offset}),50);
 for(const a of rows){const e=box(p,identityLabel(a.github_id,a)+' · '+(SANCTION_SCOPES[a.scope]||a.scope));e.append(node('p',beijingTime(a.created_at)),node('p','原处罚理由：'+a.reason),node('pre',a.statement));if(!a.can_accept&&!a.can_independent_review){e.append(node('p','须由符合权限的其他管理人员复核。'));continue;}const why=reason(e),feedback=actionFeedback(e);
 for(const accept of [true,false]){if(accept?a.can_accept!==true:a.can_independent_review!==true)continue;e.append(button(accept?'申诉通过并解除处罚':'驳回申诉',()=>actionLocal(async()=>{const r=checkedRuleReason(why.value);if(!confirm(accept?'确认纠正并解除处罚？':'确认驳回申诉？'))return;const raw=await rpc('appeal_decide',{p_appeal:a.appeal_id,p_accept:accept,p_reason:r});if(raw?.ok!==true)throw Error('服务器未确认结果');message('申诉结果已记录并通知用户。');await overview();await show('appeals',offset);},feedback),accept?'':'danger'));}}
 if(!rows.length)p.append(node('p','暂无待处理申诉。'));pages(p,offset,50,rows,n=>show('appeals',n));
}

async function detail(id,state,offset){const d=await rpc('case_detail',{p_case:id}),p=$('panel'),c=d.case;p.replaceChildren(node('h2','案件详情 · AppID '+c.appid),button('返回案件列表',()=>show('cases',offset,state)));const e=box(p,(c.target_public_name||'匿名汉化者')+' · '+c.language);e.append(node('p','当时状态：'+c.target_status+' · 当前版本：'+(d.current_version?'仍有效':'已变化或撤销')),node('p',c.target_release_url||'无当时获准公开地址'),node('p','案件建立：'+beijingTime(c.created_at)),node('p','最近举报：'+beijingTime(c.last_report_at)));for(const r of list(d.reports,10000)){const a=box(p,REASONS[r.reason]||r.reason);a.append(node('pre',r.description||'无补充说明'),node('p','举报时间：'+beijingTime(r.created_at)));}if(c.state!=='pending'){p.append(node('p','已处理：'+(c.review_reason||'')),node('p','处理时间：'+beijingTime(c.reviewed_at)));return;}p.append(button('发出警告 / 处罚',()=>sanctionForm(id,'AppID '+c.appid+' · '+(c.target_public_name||'匿名汉化者'))));const why=reason(p);for(const [action,label] of [['dismiss','驳回举报'],['resolve','结案（不处罚）'],['block_link','紧急禁止原链接并结案']]){if(action==='block_link'&&(identity.role==='reviewer'||!d.current_version||!c.target_release_url))continue;p.append(button(label,async()=>{if(!why.value.trim())throw Error('请填写审核理由');if(!confirm(action==='block_link'?'该规则会影响所有匹配的公开链接，确认屏蔽？':'确认提交审核结果？'))return;await rpc('case_review',{p_case:id,p_action:action,p_reason:why.value});await overview();await show('cases',0,state);message('审核操作已记录。');},action==='block_link'?'danger':''));}}
function showRulesForm(domain,r={}){const p=$('panel');p.replaceChildren(node('h2','配置链接规则'),button('返回规则列表',()=>show('rules')));const d=input(p,'精确域名',domain),s=select(p,'范围',[['path','指定路径'],['exact','单个链接'],['domain','整个域名']],r.scope||'path'),t=input(p,'目标路径或完整地址',r.target|| (domain==='www.bilibili.com'?'/video/':'')),shape=select(p,'路径类型',[['prefix','普通路径前缀'],['bilibili_video','B站有效视频标识']],r.shape||(domain==='www.bilibili.com'?'bilibili_video':'prefix')),st=select(p,'策略',[['allow','允许'],['risk','风险提醒'],['blocked','禁止'],['remove','删除此规则']],r.state||'allow'),why=reason(p),out=node('p');p.append(out);const hint=node('p');hint.className='muted';shape.closest('label').after(hint);
 function syncShape(){const supported=supportsVideoShape(d.value,s.value,t.value);shape.options[1].disabled=!supported;shape.disabled=s.value!=='path';if(!supported)shape.value='prefix';hint.textContent=s.value!=='path'?'路径类型仅适用于指定路径规则。':supported?'普通路径前缀：匹配 /video/ 下的路径；B站有效视频标识：仅匹配符合 BV/av 格式的视频页面（不核验视频内容）。推荐后者。禁止规则仍保守覆盖路径。':'普通路径前缀：匹配以指定路径开头的链接，最终访问仍受其他安全规则约束。';}
 d.addEventListener('input',syncShape);s.addEventListener('change',syncShape);t.addEventListener('input',syncShape);syncShape();
 let preview=null;const payload=()=>rulePayload(d.value,s.value,t.value,shape.value,st.value);
 out.className='rule-feedback';out.setAttribute('role','status');out.setAttribute('aria-live','polite');out.textContent='填写操作理由后可直接确认保存；如果尚未核对影响范围，系统会自动核对。';
 const fields=[d,s,t,shape,st,why];
 function feedback(text,kind='info'){out.textContent=text;out.dataset.kind=kind;}
 function showImpact(count){feedback('潜在匹配登记：'+count+' 条（保守估算，并非实际放行数量）。禁止优先及下载强制提醒仍生效。');}
 function changed(){preview=null;feedback('规则参数已修改，保存前将重新核对影响范围。');}
 for(const el of [d,s,t,shape,st]){el.addEventListener('input',changed);el.addEventListener('change',changed);}
 async function formAction(fn){const disabled=fields.map(el=>el.disabled);for(const el of fields)el.disabled=true;try{await fn();}catch(err){if(adminSessionError(err))throw err;feedback(err.message||'操作失败，请重新核对。','error');}finally{fields.forEach((el,i)=>el.disabled=disabled[i]);}}
 const actions=node('div');actions.className='line rule-form-actions';
 const checkBtn=button('核对影响范围',()=>formAction(async()=>{preview=null;const v=payload();feedback('正在核对影响范围…');const count=checkedRuleImpact(await rpc('rule_preview',v));preview={key:JSON.stringify(v),count};showImpact(count);}));
 const saveBtn=button('确认保存',()=>formAction(async()=>{
  let r;try{r=checkedRuleReason(why.value);}catch(e){feedback(e.message,'error');return;}
  const v=payload();feedback(preview?.key===JSON.stringify(v)?'正在确认保存参数…':'正在核对影响范围…');
  const prepared=await prepareRuleSave(v,r,preview,x=>rpc('rule_preview',x));preview=prepared.preview;showImpact(preview.count);
  const action=st.value==='remove'?'删除此规则':'保存规则';
  if(!confirm('确认'+action+'？\n域名：'+v.p_domain+'\n范围：'+RULE_SCOPES[v.p_scope]+'\n目标：'+v.p_target+'\n策略：'+(RULE_STATES[v.p_state]||'删除此规则')+'\n潜在匹配登记：'+preview.count+' 条（保守估算）\n规则可能影响其他用户的公开地址。')){feedback('已取消，规则未修改。');return;}
  feedback('正在保存规则…');
  let saved;try{saved=await rpc('rule_set',prepared.payload);}catch(e){preview=null;if(adminSessionError(e))throw e;feedback('未收到保存成功确认：'+e.message+'。请先核对规则列表及操作日志，再决定是否重试。','error');return;}
  if(!isObj(saved)||saved.ok!==true){preview=null;feedback('服务器未明确确认保存结果，请先核对规则列表及操作日志。','error');return;}
  feedback('规则已保存并记录审计。','success');message('规则已保存并记录审计。');
  try{await overview();await show('rules');message('规则已保存并记录审计。');}catch(e){if(adminSessionError(e))throw e;message('规则已保存，但刷新列表失败：'+e.message+'。请重新打开链接规则，不必重复保存。');}
 }));
 actions.append(checkBtn,saveBtn);p.append(actions);
}

async function safe(fn){if(busy)return;busy=true;try{await fn();}catch(e){if(adminSessionError(e))clear();message(e.message);}finally{busy=false;}}
$('login').onclick=e=>{if(e.isTrusted)void safe(login);};$('logout').onclick=e=>{if(e.isTrusted)void safe(async()=>{const token=session?.token;clear();if(token)try{await request('/auth/v1/logout?scope=local',{},token);}catch{}message('管理会话已清除。');});};$('refresh').onclick=e=>{if(e.isTrusted)void safe(async()=>{identity=readIdentity(await rpc('me'));renderRole();await overview();await show(can(identity.role,tab)?tab:'cases');});};for(const b of $('tabs').querySelectorAll('button'))b.onclick=e=>{if(e.isTrusted)void safe(()=>show(b.dataset.tab));};void safe(async()=>{try{await callback();}catch(e){clear();throw e;}});setInterval(()=>{if(session&&session.exp<=Date.now()){clear();message('管理会话已到期，请重新登录。');}},15000);window.addEventListener('pagehide',()=>{session=null;});window.addEventListener('pageshow',e=>{if(e.persisted){clear();message('页面已从历史缓存恢复，请重新登录。');}});
}
