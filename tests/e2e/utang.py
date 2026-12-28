import os
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/')
def chk(n,ok,extra=''):
    print('PASS' if ok else 'FAIL',n,extra)
def keys(pg,d):
    for c in d: pg.keyboard.press(c)
def sell(pg, items=1, name=None):
    for i in range(items):
        pg.locator('.food').nth(i).click(); pg.wait_for_timeout(120)
    pg.click('#bar-pay'); pg.wait_for_selector('.checkout')
    if name:
        pg.click('#mode-utang'); pg.fill('#cust-name', name); pg.wait_for_timeout(200)
    else:
        pg.click('.quick:first-child')
def done(pg):
    pg.wait_for_selector('#sale-done'); pg.click('#sale-done'); pg.wait_for_selector('.sheet-back', state='detached'); pg.wait_for_timeout(300)
def close_all(pg):
    for _ in range(5):
        if pg.locator('.sheet-back').count()==0: break
        pg.evaluate("import('./js/ui.js').then(m=>m.closeTopSheet())"); pg.wait_for_timeout(350)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':360,'height':740}, service_workers='block')
    ctx.add_init_script("navigator.share = async (d) => { window.__shared = d.text; };")
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2): keys(pg,'1357'); pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('.food')

    sell(pg, 1, 'Mang Ben'); chk('no limit warning for a new person', not pg.locator('#limit-warn').is_visible())
    pg.click('.pay-end .btn.big'); done(pg)

    pg.evaluate("location.hash='#/utang'"); pg.wait_for_selector('.debt-row')
    pg.click('.debt-main'); pg.click('#terms summary'); pg.fill('#term-limit','150'); pg.fill('#term-date','2020-01-05'); pg.click('#term-save')
    pg.wait_for_selector('.keypad'); keys(pg,'1357'); pg.wait_for_timeout(1200); close_all(pg)
    pg.wait_for_selector('.debt-row .pay-state')
    chk('a passed promise date is flagged', 'Lampas sa pangako' in pg.inner_text('.debt-row'), pg.inner_text('.debt-row').replace('\n',' '))
    pg.screenshot(path='u-utang.png')

    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food')
    sell(pg, 2, 'mang ben'); pg.wait_for_selector('#limit-warn:not([hidden])')
    chk('going past the limit is warned', 'limit' in pg.inner_text('#limit-warn').lower(), pg.inner_text('#limit-warn'))
    pg.screenshot(path='u-limit.png')
    pg.click('.pay-end .btn.big'); pg.wait_for_timeout(700)
    chk('and needs the PIN', pg.locator('#sale-done').count()==0 and pg.locator('.pin-page, .pin-msg').count()>0)
    keys(pg,'1357'); done(pg)
    chk('the PIN digits are not taken as money', pg.evaluate("import('./js/db.js').then(m=>m.getSale(2)).then(s=>[s.customer,s.balanceC,s.cashC])")==['mang ben',19800,0], str(pg.evaluate("import('./js/db.js').then(m=>m.getSale(2)).then(s=>[s.customer,s.balanceC,s.cashC])")))
    pg.evaluate("location.hash='#/utang'"); pg.wait_for_selector('.debt-row'); pg.click('.debt-main'); pg.click('#terms summary')
    chk('limit is kept after the next utang', pg.input_value('#term-limit')=='150', pg.input_value('#term-limit')); close_all(pg)

    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food')
    pg.evaluate("import('./js/pin.js').then(m=>m.lockNow())")
    sell(pg, 1); pg.click('.pay-end .btn.big'); pg.wait_for_selector('#sale-share'); pg.click('#sale-share'); pg.wait_for_timeout(400)
    t=pg.evaluate('window.__shared || ""'); chk('the receipt is shared with its number and total', '#3' in t and '₱99' in t, repr(t[:120]))
    pg.screenshot(path='u-done.png'); done(pg)
    pg.click('#last-fix'); pg.click('#sale-more'); pg.click('[data-act="tender"]'); pg.wait_for_selector('.keypad'); keys(pg,'1357'); pg.wait_for_timeout(1000)
    pg.locator('.sheet-back .row.end .btn').last.click(); pg.wait_for_timeout(1200); close_all(pg)
    s=pg.evaluate("import('./js/db.js').then(m=>m.getSale(3)).then(s=>[s.method,s.cashC,s.changeC,s.balanceC])")
    chk('a Cash sale can be corrected to QR', s==['qr',9900,0,0], str(s))
    chk('no page errors', not errs, str(errs))
    b.close()
