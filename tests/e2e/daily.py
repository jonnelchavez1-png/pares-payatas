import os
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/')
res=[]
def chk(n,ok,extra=''):
    res.append(ok); print('PASS' if ok else 'FAIL',n,extra)
UNLOCKED="import('./js/pin.js').then(m=>m.isUnlocked())"
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_context(viewport={'width':360,'height':740}).new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('.food')
    chk('signing in does not leave protected actions open', pg.evaluate(UNLOCKED) is False)
    card=pg.locator('.food').nth(0); minus=pg.locator('.food-minus').nth(0)
    chk('no minus before the food is picked', not minus.is_visible())
    card.click(); pg.wait_for_timeout(450); card.click()
    chk('a second tap adds one more', card.get_attribute('data-qty')=='2', card.get_attribute('data-qty'))
    pg.wait_for_timeout(450); card.dblclick()
    chk('a double tap counts once', card.get_attribute('data-qty')=='3', card.get_attribute('data-qty'))
    minus.click(); chk('the minus on the card takes one back', card.get_attribute('data-qty')=='2')
    pg.click('#bar-pay'); pg.wait_for_selector('.checkout')
    names=[t for t in pg.locator('.checkout .ico-seg .seg-btn .lbl').all() if t.is_visible()]
    chk('every serving and payment choice shows its name', len(names)==6, str(len(names)))
    pg.click('.quick:first-child'); pg.click('.pay-end .btn.big'); pg.wait_for_selector('#done-big'); pg.locator('.sheet-back .btn.big').last.click(); pg.wait_for_selector('.sheet-back', state='detached'); pg.wait_for_selector('#last-sale')
    chk('the last sale shows on Benta', '#1' in pg.inner_text('#last-sale'), pg.inner_text('#last-sale').replace('\n',' '))
    pg.click('#last-fix'); pg.wait_for_selector('#sale-more'); pg.click('#sale-more'); pg.click('[data-act="void"]'); pg.wait_for_timeout(600)
    chk('voiding it from Benta asks for the PIN', pg.locator('.keypad').count()>0)
    for _ in range(4):
        if pg.locator('.sheet-back').count()==0: break
        pg.evaluate("import('./js/ui.js').then(m=>m.closeTopSheet())"); pg.wait_for_timeout(400)
    pg.click('#last-hide'); chk('the last sale can be hidden', pg.locator('#last-sale').count()==0)
    pg.click('.tab[data-tab="settings"]'); pg.wait_for_selector('.lock-page .keypad')
    for d in '1357': pg.keyboard.press(d)
    pg.wait_for_selector('#sec-backup'); chk('Settings opens with the PIN', pg.evaluate(UNLOCKED) is True)
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food'); chk('back on Benta it is locked again', pg.evaluate(UNLOCKED) is False)
    pg.screenshot(path='d-daily.png')
    chk('no page errors', not errs, str(errs))
    b.close()
