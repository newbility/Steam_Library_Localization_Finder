"""Chromium UI integration test with separately persisted IndexedDB and GM mocks; no live Steam requests. Sequential stale-tab edits exercise merge rules."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json
ROOT=Path(__file__).parent.parent
A='76561198000000001'; B='76561198000000002'; key='slf:private:v2:'+A
SCRIPT=ROOT/'steam-library-localization-finder.user.js'
base={'games':[{'id':123,'name':'Fixture','type':0,'own':True,'langs':[{'id':0,'interface':True}],'project':{'status':'汉化中','note':'旧版备注','manual':'https://example.com/patch','repo':'https://github.com/example/x','changed':'2026-12-01T00:00:00Z'}},{'id':124,'name':'Second','type':0,'own':True,'project':{'status':'未处理','note':'只有备注'}}], 'records':{'123':{'status':'汉化中','note':'旧版备注','manual':'https://example.com/patch','repo':'https://github.com/example/x','changed':'2026-12-01T00:00:00Z'}},'filters':{'cn':'all','patch':'all','status':'all','genre':'9','q':''},'prefs':{'delay':500},'migration':3,'lastSync':'fixture','syncComplete':True}
GM={}; IDB={}; faults={'read':False,'write':False}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);ctx=b.new_context(accept_downloads=True,viewport={'width':1440,'height':900})
    ctx.route('**/*',lambda r:r.fulfill(status=200,content_type='text/html',body='<html><body>Steam family fixture</body></html>') if r.request.is_navigation_request() else r.abort())
    def gm_get(_src,k,default):
        if faults['read']:raise RuntimeError('simulated GM read failure')
        return GM.get(k,default)
    def gm_set(_src,k,v):
        if faults['write']:raise RuntimeError('simulated GM write failure')
        GM[k]=v
    ctx.expose_binding('mockGMGet',gm_get);ctx.expose_binding('mockGMSet',gm_set);ctx.expose_binding('mockIDGet',lambda _src,k:IDB.get(k));ctx.expose_binding('mockIDPut',lambda _src,k,v:IDB.__setitem__(k,v))
    def new_page(account=A,seed=None):
        page=ctx.new_page();page.set_content('<html><body>fixture</body></html>')
        page.evaluate('''(me)=>{const ls=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>ls.get(k)||null,setItem:(k,v)=>ls.set(k,v)}});const db={transaction(){const tx={objectStore(){return {get(k){const r={};mockIDGet(k).then(v=>{r.result=v;r.onsuccess?.()}).catch(e=>{r.error=e;r.onerror?.()});return r},put(v,k){mockIDPut(k,structuredClone(v)).then(()=>tx.oncomplete?.()).catch(e=>{tx.error=e;tx.onerror?.()})}}}};return tx}};Object.defineProperty(window,'indexedDB',{value:{open(){const r={result:db};setTimeout(()=>r.onsuccess?.(),0);return r}}});window.g_steamID=me;window.unsafeWindow=window;window.GM_getValue=(k,d)=>mockGMGet(k,d);window.GM_setValue=(k,v)=>mockGMSet(k,v);window.listeners={};window.GM_addValueChangeListener=(k,fn)=>{listeners[k]=fn;return k};window.GM_removeValueChangeListener=k=>delete listeners[k];window.GM_registerMenuCommand=()=>{};window.GM_xmlhttpRequest=o=>setTimeout(()=>o.onload({status:200,responseText:'{}'}),5);window.fetch=async()=>{throw Error('unexpected live Steam request')};localStorage.setItem('slf:steam-request-gate:v1',JSON.stringify({last:Date.now(),until:Date.now()+3600000}));window.confirm=()=>true;}''',account)
        if seed is not None:IDB['account:'+account]=seed
        page.add_script_tag(path=str(SCRIPT));page.locator('#launch').click();page.wait_for_function('''()=>document.querySelector('#slf-root').shadowRoot.querySelector('#report').textContent.includes('限流冷却中')''');return page
    def db_account(page,me=A):return IDB['account:'+me]
    def wait_save(page):page.wait_for_function('''()=>document.querySelector('#slf-root').shadowRoot.querySelector('#storageStatus').textContent.includes('已保存')''')
    def clear_site():
        for pg in list(ctx.pages):pg.close()
        IDB.clear()
    def edit(pg,id,note):
        pg.locator(f'tr[data-id="{id}"] .edit').click();pg.locator('#note').fill(note);pg.locator('#editSave').click();pg.locator('#dialog').wait_for(state='hidden');wait_save(pg)
    pg=new_page(seed=base);wait_save(pg);assert GM[key]['records']['123']['note']=='旧版备注';assert GM[key]['records']['124']['note']=='只有备注';assert GM[key]['prefs']['delay']==500;assert db_account(pg)['protected']==GM[key];print('PASS: legacy account migration, notes on unprocessed records, filter/prefs preserved')
    edit(pg,123,'第一处修改');assert GM[key]['records']['123']['note']=='第一处修改'
    # Two tabs open the same project, A edits while B still has an old draft.
    other=new_page();other.locator('tr[data-id="123"] .edit').click();other.locator('#note').fill('第二标签页的修改');edit(pg,123,'第一标签页的新版本');other.locator('#editSave').click();other.locator('#dialog').wait_for(state='hidden');wait_save(other);assert GM[key]['records']['123']['note']=='第二标签页的修改';assert any(x['note']=='第一标签页的新版本' for x in GM[key]['conflicts']['123']);print('PASS: two browser tabs (simulated storage), divergent edit retained with conflict history')
    # The remaining note on another project should not be lost by stale-tab saves.
    edit(pg,124,'另一款游戏的修改');assert GM[key]['records']['123']['note']=='第二标签页的修改';assert GM[key]['records']['124']['note']=='另一款游戏的修改';print('PASS: distinct project updates merged without stale overwrite')
    pg.locator('#export').click();with_download=pg.expect_download()
    with with_download as dl:pg.locator('#projectOut').click()
    data=json.loads(Path(dl.value.path()).read_text());assert 'games' not in data and 'prefs' not in data and data['account']==A;pg.locator('#modalClose').click()
    # Clear every website database: mock GM storage still belongs to the extension.
    clear_site();pg=new_page();wait_save(pg);assert db_account(pg)['records']['123']['note']=='第二标签页的修改';assert db_account(pg)['records']['124']['note']=='另一款游戏的修改';assert db_account(pg)['prefs']['delay']==500;assert not db_account(pg)['games'];print('PASS: simulated complete IndexedDB deletion; projects and preferences recovered from separate GM store')
    # Rehydrate cache from legacy full backup without downgrading the project record.
    pg.locator('#export').click();old={'format':'slf-1','account':A,**base};pg.locator('#jsonIn').set_input_files({'name':'old.json','mimeType':'application/json','buffer':json.dumps(old,ensure_ascii=False).encode()});pg.locator('#import').click();pg.locator('#dataStatus').get_by_text('备份合并成功',exact=False).wait_for(timeout=10000);assert GM[key]['records']['123']['note']=='第二标签页的修改';pg.locator('#modalClose').click();print('PASS: old full backup restores cache but not outdated project text')
    # Delete record, then re-import older project-only backup; tombstone wins.
    pg.locator('tr[data-id="123"] .edit').click();pg.locator('#editReset').click();pg.locator('#dialog').wait_for(state='hidden');assert GM[key]['records']['123']['deleted'];pg.locator('#export').click();pg.locator('#jsonIn').set_input_files({'name':'old-projects.json','mimeType':'application/json','buffer':json.dumps(data,ensure_ascii=False).encode()});pg.locator('#import').click();pg.locator('#dataStatus').get_by_text('备份合并成功',exact=False).wait_for(timeout=10000);assert GM[key]['records']['123']['deleted'];pg.locator('#modalClose').click();print('PASS: deleted record not resurrected by old import')
    # Clear only game cache, keep user records and rate limit.
    pg.locator('#export').click();pg.locator('#clearGameCache').click();pg.locator('#dataStatus').get_by_text('游戏缓存已清理',exact=False).wait_for(timeout=10000);assert db_account(pg)['games']==[];assert GM[key]['records']['124']['note']=='另一款游戏的修改';pg.locator('#modalClose').click();print('PASS: clear current game cache only; records and cooldown retained')
    # Uninstall-style loss of GM mirror, restore from persistent IDB.
    pg.close();GM.clear();pg=new_page();wait_save(pg);assert GM[key]['records']['123']['deleted'];assert GM[key]['records']['124']['note']=='另一款游戏的修改';print('PASS: missing GM store reconstructed from IndexedDB')
    pg.close();other=new_page(B);wait_save(other);assert GM['slf:private:v2:'+B]['records']=={};assert db_account(other,B)['records']=={};assert GM[key]['records']['124']['note']=='另一款游戏的修改';print('PASS: second Steam account isolated')
    # A storage write failure should preserve the other copy and show degraded status.
    other.close();faults['write']=True;GM.clear();pg=new_page();assert '仅 IndexedDB 已保存' in pg.locator('#storageStatus').inner_text();assert db_account(pg)['records']['124']['note']=='另一款游戏的修改';faults['write']=False;pg.locator('#export').click();pg.locator('#storageRetry').click();pg.locator('#storageStatus').get_by_text('双重存储已保存').wait_for(timeout=10000);assert GM[key]['records']['124']['note']=='另一款游戏的修改';print('PASS: failed GM write degrades visibly; repair restores both copies')
    b.close()
