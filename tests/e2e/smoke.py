import os
import subprocess,time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-I','srv.py'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
def pin_gate(pg):  # Settings asks for the PIN again after signing in
    pg.wait_for_timeout(400)
    if pg.locator('.lock-page .keypad').count():
        for d in '1357': pg.keyboard.press(d)

U=os.environ.get('BASE','http://localhost:8801/'); res=[]
def chk(n,ok,x=''):
    res.append(ok); print('PASS' if ok else 'FAIL',n,x)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':360,'height':740}); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.wait_for_selector('#home',state='detached'); pg.wait_for_timeout(400)
    # Benta at 360 wide
    pg.locator('.food').nth(0).click(); pg.wait_for_timeout(200); pg.screenshot(path='s-bar360.png')
    pg.locator('.food').nth(0).click(); chk('tap same food again does not add twice', pg.inner_text('.bar-count').startswith('1'), pg.inner_text('.bar-count'))
    chk('pay-first default: no Mesa button, no Mesa tab', pg.locator('#bar-hold').count()==0 and pg.locator('a[data-view="tables"]').count()==0)
    pg.evaluate("import('./js/sellnav.js').then(m=>m.setTablesFlag(true))"); pg.wait_for_timeout(200); pg.click('.tab[data-tab="foods"]'); pg.wait_for_timeout(300); pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food'); pg.locator('.food').nth(0).click(); pg.wait_for_timeout(200)
    chk('Mesa on: Mesa button + tab appear', pg.locator('#bar-hold').count()==1 and pg.locator('a[data-view="tables"]').count()==1)
    pg.click('#view-order'); pg.wait_for_selector('#sheet-pay'); pg.screenshot(path='s-sheet.png'); chk('order sheet has Mesa + Bayad', pg.locator('#sheet-hold').count()==1 and pg.locator('#sheet-pay').count()==1)
    pg.click('#sheet-hold'); pg.wait_for_selector('#hold-save'); pg.click('#hold-save'); pg.wait_for_timeout(300); chk('needs a table or name', 'Pumili' in pg.inner_text('.pin-msg'))
    pg.click('[data-table="1"]'); pg.click('#hold-dine'); pg.click('#hold-save'); pg.wait_for_selector('#hold-done'); pg.click('#hold-ok'); pg.wait_for_timeout(300)
    chk('order cleared after saving to table', pg.locator('.food.picked').count()==0)
    # Kaha
    pg.click('a[data-view="cash"]'); pg.wait_for_selector('#kaha-open'); pg.click('#kaha-open'); pg.wait_for_selector('#amount-in'); pg.fill('#amount-in','1000'); pg.click('#amount-ok'); pg.wait_for_selector('#kaha-expected'); chk('kaha opened with 1000', '1,000' in pg.inner_text('#kaha-expected'), pg.inner_text('#kaha-expected'))
    chk('kaha warns about open table', 'order' in pg.inner_text('.page').lower())
    pg.screenshot(path='s-kaha.png')
    # Paninda
    pg.click('.tab[data-tab="foods"]'); pg.wait_for_selector('.menu-row2'); pg.screenshot(path='s-paninda.png')
    pg.locator('.menu-row2').nth(0).click(); pg.wait_for_selector('#food-actions'); pg.screenshot(path='s-actions.png')
    pg.click('#food-actions [data-act="stock"]'); pg.wait_for_selector('#s-add'); pg.click('[data-add="10"]'); pg.click('#s-add-go'); pg.wait_for_timeout(500)
    chk('add stock works', 'Natitira' in pg.inner_text('.menu-row2:first-child') or '10' in pg.inner_text('.menu-row2:first-child'), pg.inner_text('.menu-row2:first-child').replace('\n',' | '))
    pg.locator('.menu-row2').nth(0).click(); pg.click('#food-actions [data-act="out"]'); pg.wait_for_timeout(500)
    chk('mark sold out works', 'Sold out' in pg.inner_text('.menu-row2:first-child') or 'Ubos' in pg.inner_text('.menu-row2:first-child'), pg.inner_text('.menu-row2:first-child').replace('\n',' | '))
    # Reports 4 parts
    pg.click('.tab[data-tab="dashboard"]'); pg.wait_for_timeout(500)
    pg.screenshot(path='s-reports.png')
    for k in ('records','expenses','utang','dashboard'):
        pg.click(f'.report-switch a[data-view="{k}"]'); pg.wait_for_timeout(500)
        chk('reports part '+k, pg.locator('.report-switch a.on').get_attribute('data-view')==k)
    # Settings sections
    pg.click('.tab[data-tab="settings"]'); pin_gate(pg); pg.wait_for_selector('#sec-backup')
    for sid in ('backup','printer','qr','pin','lang','install','data'):
        pg.click(f'#sec-{sid} > summary'); pg.wait_for_timeout(120)
    chk('all settings sections open', pg.locator('details.set-sec[open]').count()==7)
    pg.screenshot(path='s-settings.png', full_page=False)
    chk('no console/JS errors', not errs, str(errs[:3]))
    b.close()
finally: srv.kill()
print(sum(res),'/',len(res))
