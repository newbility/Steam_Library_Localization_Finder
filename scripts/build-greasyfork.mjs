// Build the Greasy Fork channel from the canonical, released userscript.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import prettier from 'prettier';
import { parse } from 'acorn';

const input=process.argv[2] || 'steam-library-localization-finder.user.js';
const output=process.argv[3] || 'dist/steam-localization-hub.user.js';
const src=(await readFile(input,'utf8')).replace(/\r\n/g,'\n');
const end='// ==/UserScript==';
const split=src.indexOf(end);
assert(split>=0 && src.startsWith('// ==UserScript==\n'),'userscript metadata missing');
let header=src.slice(0,split+end.length);
let body=src.slice(split+end.length);
function once(s,re,replacement){
  const matches=s.match(new RegExp(re.source,re.flags.includes('g')?re.flags:re.flags+'g'));
  assert.equal(matches?.length,1,'expected exactly one source match: '+re);
  return s.replace(re,()=>replacement);
}
header=once(header,/^\/\/ @name +Steam 游戏库汉化筛选助手$/m,'// @name         Steam 游戏汉化综合助手\n// @name:en      Steam Localization Hub');
header=once(header,/^\/\/ @updateURL +[^\n]+\n/m,'');
header=once(header,/^\/\/ @downloadURL +[^\n]+\n/m,'');
header=once(header,/^\/\/ @description +[^\n]+$/m,'// @description  合并 Steam 个人及家庭游戏库，筛选无中文游戏、查询汉化补丁、管理汉化项目并自愿参与社区共享。可选 GitHub 私人备份。\n// @description:en Merge personal and family Steam libraries, find games without Chinese support, browse translation patches, manage localization projects, and optionally share progress or back up privately to GitHub.');
for(const match of header.matchAll(/^\/\/ @name:([\w-]+) +\S[^\n]*$/gm)){
  const prefix='// @description:'+match[1]+' ';
  assert(header.split('\n').some(line=>line.startsWith(prefix)&&line.slice(prefix.length).trim()),'missing localized description: '+match[1]);
}
const version=header.match(/^\/\/ @version +(\d+\.\d+\.\d+)$/m)?.[1];
assert(version,'only formal three-part versions can be distributed');
assert(body.includes("VERSION='"+version+"'"),'internal version mismatch');
body=once(body,/^const RELEASE_META=[^\n]+$/m,"const RELEASE_LOG='https://github.com/newbility/Steam_Library_Localization_Finder/blob/main/CHANGELOG.md';");
body=once(body,/^function versionDialog\(\)\{[^\n]+\}$/m,
 "function versionDialog(){modal('脚本版本 / 更新','<p>当前版本：V'+VERSION+'（Greasy Fork 版）</p><p>请在 Tampermonkey 管理面板启用或手动检查脚本更新。更新由脚本管理器及 Greasy Fork 提供，本脚本不自行检查或下载新版本。</p><p>'+links(RELEASE_LOG,'查看更新日志')+'</p>');}");
assert(!/\bRELEASE_(?:META|SCRIPT)\b/.test(body),'external update reference remains');
assert(!/^\/\/\s*@(updateURL|downloadURL|installURL|require|resource)\b/m.test(header),'unexpected external metadata');
assert(!/raw\.githubusercontent\.com\/newbility\/Steam_Library_Localization_Finder\/[^'"\s]+\.user\.js/.test(body),'alternate installation URL remains');
assert(!/\beval\s*\(|\bnew Function\s*\(/.test(body),'dynamic execution requires review');
const formatted=await prettier.format(body,{parser:'babel',printWidth:110,singleQuote:true,semi:true,quoteProps:'preserve'});
// Compare parsed semantics before/after formatting. Locations and literal spelling are not semantic.
function ast(s){
  return JSON.stringify(parse(s,{ecmaVersion:'latest',sourceType:'script'}),(k,v)=>['start','end','raw'].includes(k)?undefined:typeof v==='bigint'?{bigint:v.toString()}:v);
}
const before=ast(body), after=ast(formatted);
if(before!==after){let i=0;while(i<Math.min(before.length,after.length)&&before[i]===after[i])i++;throw Error('Formatter AST mismatch at '+i+': '+before.slice(Math.max(0,i-80),i+140)+' vs '+after.slice(Math.max(0,i-80),i+140));}
const result=header+'\n'+formatted;
await mkdir(dirname(output),{recursive:true});
await writeFile(output,result,'utf8');
console.log('PASS: Greasy Fork '+version+', exact channel transformations, formatted AST equivalent, SHA256 '+createHash('sha256').update(result).digest('hex'));
