import os
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/'); ok=[]
def chk(n,c,e=''): ok.append(c); print('PASS' if c else 'FAIL',n,e)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_selector('#sign-in')
    pg.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(()=>true)")
    pg.evaluate("navigator.serviceWorker.ready.then(()=>true)"); pg.wait_for_timeout(1500)
    pg.goto(U+'privacy.html'); pg.wait_for_timeout(300)
    chk('privacy page opens as itself (not the app)', 'Privacy Policy' in pg.title() and pg.locator('#sign-in').count()==0, pg.title())
    chk('privacy page says data stays on the device', 'stays on your own device' in pg.inner_text('main'))
    ctx.set_offline(True)
    pg.goto(U+'privacy.html'); pg.wait_for_timeout(300)
    chk('privacy page works offline', 'Privacy Policy' in pg.title(), pg.title())
    pg.goto(U); pg.wait_for_selector('#sign-in'); chk('the app opens offline', True)
    chk('no page errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
