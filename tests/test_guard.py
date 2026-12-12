from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).parent.parent
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1440,'height':900});page=ctx.new_page()
    page.route('**/*',lambda r:r.fulfill(status=200,content_type='text/html',body='<html><body>Steam family fixture</body></html>') if r.request.is_navigation_request() else r.abort())
    page.set_content('<html><body>Steam family fixture</body></html>')
    page.evaluate('''() => {const storage=new Map();const store={get(k){const r={};setTimeout(()=>{r.result=storage.get(k);r.onsuccess?.()},0);return r;}};const db={transaction(){const tx={objectStore(){return {...store,put(v,k){storage.set(k,structuredClone(v));setTimeout(()=>tx.oncomplete?.(),0)}}}};return tx;}};Object.defineProperty(window,'indexedDB',{value:{open(){const r={result:db};setTimeout(()=>r.onsuccess?.(),0);return r;}}});const ls=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>ls.get(k)||null,setItem:(k,v)=>ls.set(k,v)}});window.g_steamID='76561198000000001';window.unsafeWindow=window;window.GM_registerMenuCommand=()=>{};window.calls=[];window.fetch=async u=>{const path=new URL(u).pathname;window.calls.push({path,at:Date.now()});if(path.includes('dynamicstore'))return new Response(JSON.stringify({rgOwnedApps:[101]}));return new Response('<html>您最近作出的请求太多了</html>',{status:200,headers:{'content-type':'text/html','retry-after':'7200'}});};window.GM_xmlhttpRequest=o=>{let u=new URL(o.url);if(u.hostname.endsWith('steampowered.com'))window.calls.push({path:u.pathname,at:Date.now()});setTimeout(()=>o.onload({status:200,responseText:'{}'}),5);};}''')
    page.add_script_tag(path=str(root/'steam-library-localization-finder.user.js'))
    page.locator('#launch').click()
    page.wait_for_function('document.querySelector("#slf-root").shadowRoot.querySelector("#report").textContent.includes("限流冷却中")',timeout=18000)
    calls=page.evaluate('calls');assert len(calls)==2,calls
    assert calls[1]['at']-calls[0]['at']>=4950,calls
    gate=page.evaluate('JSON.parse(localStorage.getItem("slf:steam-request-gate:v1"))');assert gate['until']-calls[1]['at']>=7199000,gate
    page.locator('#close').click();page.locator('#launch').click();page.wait_for_timeout(500);assert page.evaluate('calls.length')==2
    page.locator('#sync').click();page.wait_for_timeout(300);assert page.evaluate('calls.length')==2
    print('PASS: production 5-second interval, HTML 200 throttle, 2h Retry-After, no subsequent Steam calls on reopening/manual sync')
    # A second tab sees the same origin cooldown.
    second=page.context.new_page();second.route('**/*',lambda r:r.fulfill(status=200,content_type='text/html',body='<html><body>Steam family fixture</body></html>') if r.request.is_navigation_request() else r.abort());second.set_content('<html><body>Steam family fixture</body></html>');second.evaluate('''() => {const storage=new Map();const store={get(k){const r={};setTimeout(()=>{r.result=storage.get(k);r.onsuccess?.()},0);return r;}};const db={transaction(){const tx={objectStore(){return {...store,put(v,k){storage.set(k,structuredClone(v));setTimeout(()=>tx.oncomplete?.(),0)}}}};return tx;}};Object.defineProperty(window,'indexedDB',{value:{open(){const r={result:db};setTimeout(()=>r.onsuccess?.(),0);return r;}}});const ls=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>ls.get(k)||null,setItem:(k,v)=>ls.set(k,v)}});window.g_steamID='76561198000000001';window.unsafeWindow=window;window.GM_registerMenuCommand=()=>{};window.calls=0;window.fetch=async u=>{window.calls++;throw Error('should not fetch Steam')};window.GM_xmlhttpRequest=o=>{if(new URL(o.url).hostname.endsWith('steampowered.com'))window.calls++;setTimeout(()=>o.onload({status:200,responseText:'{}'}),5);};}''');second.evaluate('(g)=>localStorage.setItem("slf:steam-request-gate:v1",JSON.stringify(g))',gate);second.add_script_tag(path=str(root/'steam-library-localization-finder.user.js'));second.locator('#launch').click();second.wait_for_function('document.querySelector("#slf-root").shadowRoot.querySelector("#report").textContent.includes("限流冷却中")');assert second.evaluate('calls')==0
    print('PASS: second simulated page honors persisted origin cooldown')
    b.close()
