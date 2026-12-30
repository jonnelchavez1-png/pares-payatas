"""The ways of ordering: asked once on a new app, restaurant (table first), pay first with a table number, eat first."""
import os
from playwright.sync_api import sync_playwright

U = os.environ.get('BASE', 'http://localhost:8801/')
W, H = int(os.environ.get('VW', 390)), int(os.environ.get('VH', 844))
res = []


def chk(name, ok, extra=''):
    res.append(ok)
    print('PASS' if ok else 'FAIL', name, extra)


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': W, 'height': H})
    if os.environ.get('THEME'):
        ctx.add_init_script(f"localStorage.setItem('grace-paresan.theme','{os.environ['THEME']}')")
    if os.environ.get('SIZE'):
        ctx.add_init_script(f"localStorage.setItem('grace-paresan.textsize','{os.environ['SIZE']}')")
    pg = ctx.new_page()
    pg.set_default_timeout(15000)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)

    def shot(n):
        pg.wait_for_timeout(350)
        pg.screenshot(path=f'm-{n}.png')

    def fits(n):
        over = pg.evaluate("()=>document.documentElement.scrollWidth-innerWidth")
        chk(f'{n}: nothing sticks out sideways', over <= 0, str(over))

    pg.goto(U)
    pg.wait_for_selector('#sign-in')
    pg.click('#sign-in')
    pg.wait_for_selector('#login-box .keypad')
    pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357':
            pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box')
    pg.click('.recovery-page .btn.big')

    # ---- asked once on a new app
    pg.wait_for_selector('#mode-pick')
    chk('new app asks how orders go, 4 choices', pg.locator('.mode-card').count() == 4)
    chk('pay first is already chosen, no table count', pg.locator('#mode-pick-first').is_checked() and pg.locator('#table-count').is_hidden())
    shot('chooser')
    fits('chooser')
    pg.click('.mode-card:has(#mode-pick-table)')
    chk('restaurant asks how many tables', pg.locator('#table-count').is_visible())
    pg.select_option('#table-count', '8')
    shot('chooser-restaurant')
    pg.click('#mode-save')
    pg.wait_for_selector('.floor-tile')

    # ---- restaurant: table first
    chk('tables are the first screen, all free', pg.locator('.floor-tile').count() == 8 and pg.locator('.floor-tile.busy').count() == 0)
    chk('no separate Order part', pg.locator('.sw-link[data-view="sell"]').count() == 0)
    shot('floor-empty')
    fits('floor')
    pg.click('.floor-tile[data-table="3"]')
    pg.wait_for_selector('#adding-banner')
    chk('banner names the table', 'Mesa 3' in pg.inner_text('#adding-banner'))
    pg.locator('.food').nth(0).click()
    pg.locator('.food').nth(2).click()
    chk('waiter order: send to kitchen, no payment yet hidden', pg.locator('#bar-send').count() == 1)
    shot('table-order')
    fits('table order')
    pg.click('#adding-stop')
    pg.wait_for_selector('.sheet-body.ask')
    chk('leaving an unsent order asks first', True)
    pg.click('.sheet-body.ask .btn.secondary')
    pg.wait_for_selector('.sheet-body.ask', state='detached')
    pg.click('#bar-send')
    pg.wait_for_selector('#hold-done')
    shot('sent')
    pg.click('#hold-ok')
    pg.wait_for_selector('.floor-tile.busy')
    chk('table 3 is busy', pg.get_attribute('.floor-tile.busy', 'data-table') == '3')
    shot('floor-busy')

    pg.click('.floor-tile.busy')
    pg.wait_for_selector('#table-sheet')
    shot('table-open')
    pg.click('#table-sheet [data-act="add"]')
    pg.wait_for_selector('#adding-banner')
    pg.locator('.food').nth(1).click()
    pg.click('#bar-add')
    pg.wait_for_selector('#hold-done')
    pg.click('#hold-ok')
    pg.wait_for_selector('.floor-tile.busy')
    pg.click('.floor-tile.busy')
    pg.wait_for_selector('#table-sheet')
    chk('more food joins the same table', pg.locator('#table-sheet .order-items li').count() == 3)
    pg.click('#table-sheet .row .pbtn')
    pg.wait_for_selector('#table-sheet', state='detached')

    # ---- an order saved as "Mesa 3" stays on table 3 after changing the language
    def language(v):
        pg.evaluate(f"()=>import('./js/text.js').then(m=>m.setLang('{v}'))")
        pg.reload()
        pg.wait_for_selector('.floor-tile')
    language('en')
    chk('English: table 3 is still busy, nothing under other orders',
        pg.get_attribute('.floor-tile.busy', 'data-table') == '3' and pg.locator('.floor-grid.named').count() == 0)
    language('taglish')

    # ---- food picked but not sent is never dropped without asking
    def banner():
        pg.wait_for_selector('#adding-banner')
        return pg.inner_text('#adding-banner')

    def floor():
        pg.click('.sw-link[data-view="tables"]')
        pg.wait_for_selector('.floor-tile')

    def answer(yes):
        pg.click('.sheet-body.ask .btn:not(.secondary)' if yes else '.sheet-body.ask .btn.secondary')
        pg.wait_for_selector('.sheet-body.ask', state='detached')
        pg.wait_for_timeout(300)

    pg.click('.floor-tile[data-table="1"]')
    pg.wait_for_selector('#adding-banner')
    pg.locator('.food').nth(0).click()

    def reopen():
        pg.reload()
        pg.wait_for_selector('#adding-banner, .floor-tile')
        pg.wait_for_timeout(400)

    reopen()
    chk('app closed and opened again: the unsent food of a free table is still there', 'Mesa 1' in banner() and pg.locator('.food.picked').count() == 1)
    floor()
    pg.click('.floor-tile[data-table="2"]')
    pg.wait_for_selector('.sheet-body.ask')
    chk('another table: asks before dropping the unsent food', 'Mesa 1' in pg.inner_text('.sheet-body.ask'))
    answer(False)
    chk('"no" goes back to the picked food', 'Mesa 1' in banner() and pg.locator('.food.picked').count() == 1)
    floor()
    pg.click('.floor-tile[data-table="1"]')
    chk('same table again: food kept, no question', 'Mesa 1' in banner() and pg.locator('.food.picked').count() == 1 and pg.locator('.sheet-body.ask').count() == 0)
    floor()
    pg.click('#floor-takeout')
    pg.wait_for_selector('.sheet-body.ask')
    answer(True)
    chk('"yes" leaves it and goes on', 'Take-out' in banner() and pg.locator('.food.picked').count() == 0)
    pg.click('#adding-stop')
    pg.wait_for_selector('.floor-tile')
    pg.click('.floor-tile.busy')
    pg.wait_for_selector('#table-sheet')
    pg.click('#table-sheet [data-act="add"]')
    pg.wait_for_selector('#adding-banner')
    pg.locator('.food').nth(3).click()
    floor()
    pg.click('.floor-tile.busy')
    pg.wait_for_selector('#table-sheet')
    pg.click('#table-sheet [data-act="add"]')
    chk('"Dagdag" again keeps what was picked', 'Mesa 3' in banner() and pg.locator('.food.picked').count() == 1)
    reopen()
    chk('the same for food being added to a table', 'Mesa 3' in banner() and pg.locator('.food.picked').count() == 1)
    floor()
    pg.click('.floor-tile.busy')
    pg.wait_for_selector('#table-sheet')
    pg.click('#table-sheet [data-act="pay"]')
    pg.wait_for_selector('.sheet-body.ask')
    chk('paying while food is unsent asks first', True)
    answer(True)
    pg.wait_for_selector('.checkout')

    # ---- a tip is not part of an utang
    due = pg.inner_text('#due-amt')
    pg.click('#pay-more')
    pg.click('#tip-toggle')
    pg.click('#tip-tip')
    pg.fill('#tip-val', '20')
    with_tip = pg.inner_text('#due-amt')
    pg.click('#mode-utang')
    chk('utang shows the bill without the tip', with_tip != due and pg.inner_text('#due-amt') == due, f'{due} {with_tip} {pg.inner_text("#due-amt")}')
    pg.click('#mode-cash')
    pg.click('#tip-none')
    pg.click('.quick:first-child')
    pg.click('.pay-end .btn.big')
    pg.wait_for_selector('.done-box')
    chk('table paid', True)
    pg.click('#sale-done')
    pg.wait_for_timeout(400)
    chk('table is free again', pg.locator('.floor-tile.busy').count() == 0 and pg.locator('.floor-tile').count() == 8)

    # ---- yesterday's unsent food does not come back
    pg.click('.floor-tile[data-table="5"]')
    pg.wait_for_selector('#adding-banner')
    pg.locator('.food').nth(0).click()
    pg.evaluate("()=>{const k='grace-paresan.unsent'; const s=JSON.parse(localStorage.getItem(k)); s.at-=13*3600*1000; localStorage.setItem(k, JSON.stringify(s))}")
    pg.evaluate("()=>{ location.hash = '#/tables'; }")
    pg.reload()
    pg.wait_for_selector('.floor-tile')
    pg.click('.floor-tile[data-table="5"]')
    pg.wait_for_selector('#adding-banner')
    chk('unsent food older than 12 hours is forgotten', pg.locator('.food.picked').count() == 0)
    pg.click('#adding-stop')
    pg.wait_for_selector('.floor-tile')

    # ---- take-out inside a restaurant
    pg.click('#floor-takeout')
    pg.wait_for_selector('#adding-banner')
    pg.locator('.food').nth(0).click()
    chk('take-out can be paid now or later', pg.locator('#bar-hold').count() == 1 and pg.locator('#bar-pay').count() == 1)
    pg.click('#bar-pay')
    pg.wait_for_selector('.checkout')
    pg.click('.quick:first-child')
    pg.click('.pay-end .btn.big')
    pg.wait_for_selector('.done-box')
    pg.click('#sale-done')
    pg.wait_for_selector('.floor-tile')
    chk('after take-out, back to the tables', True)

    # ---- the choice stays after a reload
    pg.reload()
    pg.wait_for_selector('.floor-tile')
    pg.wait_for_timeout(500)
    chk('restaurant stays after reload, not asked again', pg.locator('#mode-pick').count() == 0)

    # ---- pay first, brought to a table number
    pg.evaluate("()=>import('./js/sellnav.js').then(m=>m.setOrderMode('number',8))")
    pg.evaluate("()=>{ location.hash = '#/sell'; }")
    pg.reload()
    pg.wait_for_selector('.food')
    pg.locator('.food').nth(0).click()
    chk('pay first: no Pay Later button', pg.locator('#bar-hold').count() == 0)
    pg.click('#bar-pay')
    pg.wait_for_selector('#table-no')
    pg.click('.quick:first-child')
    pg.click('.pay-end .btn.big')
    pg.wait_for_selector('.alert-card')
    chk('table number is required for dine-in', 'mesa' in pg.inner_text('.alert-card').lower())
    pg.click('#alert-ok')
    pg.select_option('#table-no', index=2)
    shot('table-number')
    fits('payment with table number')
    pg.click('.pay-end .btn.big')
    pg.wait_for_selector('.done-box')
    chk('paid with a table number', True)
    pg.click('#sale-done')
    pg.wait_for_timeout(400)

    # ---- eat first, no tables
    pg.evaluate("()=>import('./js/sellnav.js').then(m=>m.setOrderMode('later'))")
    pg.evaluate("()=>{ location.hash = '#/sell'; }")
    pg.reload()
    pg.wait_for_selector('.food')
    pg.locator('.food').nth(0).click()
    chk('eat first: Pay Later beside Pay', pg.locator('#bar-hold').count() == 1 and pg.locator('#bar-pay').count() == 1)
    shot('pay-later')
    pg.click('#bar-hold')
    pg.wait_for_selector('#hold-save')
    pg.click('#hold-save')
    pg.wait_for_selector('#hold-done')
    chk('saved without typing a name', True)
    pg.click('#hold-ok')
    pg.wait_for_timeout(400)
    pg.click('a[data-view="tables"]')
    pg.wait_for_selector('.order-card')
    chk('unpaid order is listed', pg.locator('.order-card').count() == 1)

    # ---- Settings shows the same four ways and what each one does
    pg.click('.tab[data-tab="settings"]')
    pg.wait_for_timeout(500)
    if pg.locator('.lock-page .keypad').count():
        for d in '1357':
            pg.keyboard.press(d)
    pg.wait_for_selector('#sec-store')
    pg.click('#sec-store summary')
    chk('Settings has the 4 ways', pg.locator('#sell-mode option').count() == 4)
    pg.select_option('#sell-mode', 'table')
    pg.wait_for_timeout(500)
    chk('flow line follows the choice', '→' in pg.inner_text('#mode-flow') and 'Kusina' in pg.inner_text('#mode-flow'))
    pg.locator('#sell-mode').scroll_into_view_if_needed()
    shot('settings')
    fits('settings')

    chk('no console/JS errors', not errs, str(errs[:3]))
    b.close()
print(sum(res), '/', len(res))
