import os
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/'); ok=[]
def chk(n,c): ok.append(c); print('PASS' if c else 'FAIL',n)
def pin_gate(pg):  # Settings asks for the PIN again after signing in
    pg.wait_for_timeout(400)
    if pg.locator('.lock-page .keypad').count():
        for d in '1357': pg.keyboard.press(d)

with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':844}); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('#home',state='detached'); pg.wait_for_selector('.food')
    pg.click('.tab[data-tab="settings"]'); pin_gate(pg); pg.wait_for_selector('#sec-store'); pg.click('#sec-store summary'); pg.select_option('#sell-mode','table'); pg.wait_for_timeout(500)
    print('label:', pg.inner_text('#sec-store summary').replace('\n',' | '))
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_timeout(500)
    chk('restaurant: tables shown first after toggle on', pg.locator('a[data-view="tables"]').count()==1 and pg.locator('.floor-tile').count()>0)
    pg.reload(); pg.wait_for_selector('.floor-tile'); pg.wait_for_timeout(500)
    chk('flag persists after reload', pg.locator('a[data-view="tables"]').count()==1)
    chk('no errors', not errs)
