# Kahera mode, fingerprint unlock (virtual authenticator), dark mode and text size.
import os
from playwright.sync_api import sync_playwright
U = os.environ['BASE'].replace('127.0.0.1', 'localhost')  # fingerprint (WebAuthn) does not work on a bare IP address
SHOTS = os.environ.get('SHOTS', '/tmp')
errs = []
def check(name, ok): print(('PASS ' if ok else 'FAIL ') + name)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 360, 'height': 640}); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(pg)
    cdp.send('WebAuthn.enable')
    auth = cdp.send('WebAuthn.addVirtualAuthenticator', {'options': {'protocol': 'ctap2', 'transport': 'internal', 'hasResidentKey': True,
        'hasUserVerification': True, 'isUserVerified': True, 'automaticPresenceSimulation': True}})['authenticatorId']
    def pin(digits='1357'):
        for d in digits: pg.keyboard.press(d)
        pg.wait_for_timeout(800)
    def hashnow(): return pg.evaluate('location.hash')
    def close(): pg.evaluate("()=>import('./js/ui.js').then(m=>m.closeTopSheet())"); pg.wait_for_timeout(400)
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    pin(); pin(); pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('.food')

    # turn on Kahera mode and the fingerprint in Settings
    pg.click('.tab[data-tab="settings"]'); pg.wait_for_selector('#view .keypad'); pin(); pg.wait_for_selector('#sec-pin')
    pg.click('#sec-pin summary'); pg.check('#counter-mode'); pg.wait_for_selector('#bio-toggle'); pg.click('#bio-toggle'); pg.wait_for_timeout(1200)
    check('fingerprint turned on', 'I-off' in pg.inner_text('#bio-toggle'))
    pg.screenshot(path=f'{SHOTS}/counter-settings.png')

    # back to selling: locked tabs show a lock, and ask for the PIN
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food'); pg.wait_for_timeout(400)
    check('lock shown on the owner tabs', pg.locator('.tab-lock:visible').count() == 3)
    pg.screenshot(path=f'{SHOTS}/counter-sell.png')
    for tab in ('foods', 'dashboard', 'settings'):
        pg.click(f'.tab[data-tab="{tab}"]'); pg.wait_for_selector('.sheet .pin-page')
        check(f'{tab}: PIN asked', pg.locator('.sheet .pin-page').count() == 1)
        close()
        check(f'{tab}: cancel stays on Benta', hashnow() == '#/sell' and pg.locator('.food').count() > 0 and pg.locator('.sheet').count() == 0)
    pg.evaluate("location.hash='#/cash'"); pg.wait_for_selector('.sheet .pin-page'); close()
    check('cash drawer locked too', hashnow() == '#/sell')

    # fingerprint opens it
    pg.click('.tab[data-tab="dashboard"]'); pg.wait_for_selector('#bio-go:visible'); pg.wait_for_timeout(700); pg.screenshot(path=f'{SHOTS}/counter-pin.png')
    pg.click('#bio-go'); pg.wait_for_selector('.report-switch'); pg.wait_for_timeout(500)
    check('fingerprint unlocks the report', hashnow() == '#/dashboard' and pg.locator('.sheet').count() == 0)
    check('no lock icons while unlocked', pg.locator('.tab-lock:visible').count() == 0)

    # a finger that is not confirmed does not get in
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food')
    cdp.send('WebAuthn.setUserVerified', {'authenticatorId': auth, 'isUserVerified': False})
    pg.click('.tab[data-tab="dashboard"]'); pg.wait_for_selector('#bio-go:visible'); pg.click('#bio-go'); pg.wait_for_timeout(1500)
    check('wrong finger stays locked', pg.locator('.sheet .pin-page').count() == 1 and pg.locator('.report-switch').count() == 0)
    pin(); pg.wait_for_selector('.report-switch')
    check('PIN still works', hashnow() == '#/dashboard')

    # reopened app: no sign-in in Kahera mode, straight to selling
    pg.goto(U + '#/sell'); pg.evaluate('sessionStorage.clear()'); pg.reload(); pg.wait_for_selector('.food')
    check('opens straight to Benta', pg.locator('#sign-in').count() == 0)

    # dark mode and big letters: from the menu, no PIN
    pg.click('#app-more'); pg.click('#menu-look'); pg.wait_for_selector('[data-theme-pick="dark"]')
    pg.click('[data-theme-pick="dark"]'); pg.click('[data-size-pick="xl"]'); pg.wait_for_timeout(300)
    check('dark applied', pg.evaluate("document.documentElement.dataset.theme") == 'dark')
    check('larger letters', pg.evaluate("parseFloat(getComputedStyle(document.documentElement).fontSize)") == 20)
    pg.screenshot(path=f'{SHOTS}/counter-look.png')
    pg.click('#look-done'); pg.wait_for_timeout(400); pg.reload(); pg.wait_for_selector('.food')
    check('look is remembered', pg.evaluate("document.documentElement.dataset.theme + document.documentElement.dataset.text") == 'darkxl')
    pg.locator('.food').first.click(); pg.wait_for_timeout(300); pg.screenshot(path=f'{SHOTS}/counter-dark-xl.png')
    check('no sideways scroll with big letters', pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
    pg.click('.checkbar #bar-pay'); pg.wait_for_selector('#pay-more'); pg.wait_for_timeout(400); pg.screenshot(path=f'{SHOTS}/counter-dark-xl-pay.png')
    b.close()
check('no page errors' + (': ' + errs[0] if errs else ''), not errs)
