# Real-shop situations: no internet, reload, Back button, double tap, all four order modes.
import os
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/'); res=[]
def chk(n,c,e=''): res.append(c); print('PASS' if c else 'FAIL',n,'' if c else e)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':844}); pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.set_default_timeout(8000)
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('.food')
    pg.evaluate('()=>navigator.serviceWorker.ready.then(()=>1)'); pg.wait_for_timeout(1500)
    cnt=lambda store: pg.evaluate(f"async()=>{{const db=await import('./js/db.js');return (await db.{store}).length}}")
    def relogin():
        pg.wait_for_timeout(700)
        if pg.locator('#sign-in').count(): pg.click('#sign-in'); pg.wait_for_selector('.keypad')
        if pg.locator('.keypad').count():
            for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(900)
    def mode(m):
        pg.evaluate(f"()=>import('./js/sellnav.js').then(x=>x.setOrderMode('{m}',8))"); pg.wait_for_timeout(200)
        pg.evaluate("()=>{location.hash='#/sell'}"); pg.reload(); relogin()
    def pick(n=2):
        for i in range(n): pg.locator('.food').nth(i).click()
    def payexact(double=False):
        pg.wait_for_selector('.pay-end .btn.big'); pg.click('.pay .quick >> nth=0')
        if double: pg.evaluate("()=>{const b=document.querySelector('.pay-end .btn.big'); b.click(); b.click(); b.click()}")
        else: pg.click('.pay-end .btn.big')
        pg.wait_for_selector('#sale-done-box'); pg.click('#sale-done'); pg.wait_for_timeout(400)

    # ---- offline ----
    ctx.set_offline(True); pg.reload(); relogin()
    chk('opens with no internet', pg.locator('.food').count()>0, pg.inner_text('body')[:200])
    for tab in ('foods','dashboard','settings','sell'):
        pg.click(f'.tab[data-tab="{tab}"]'); pg.wait_for_timeout(600)
        if pg.locator('.keypad').count():
            for d in '1357': pg.keyboard.press(d)
            pg.wait_for_timeout(700)
    pg.wait_for_selector('.food')
    pick(); pg.click('#bar-pay'); payexact()
    chk('sale saved offline', cnt('getSales()')==1)
    missing=pg.evaluate('''async()=>{const sw=await (await fetch('sw.js')).text();const out=[];for(const f of sw.match(/'[^'\\n]+\\.(js|css|png|jpg|webp|svg|woff2|webmanifest|json|html)'/g)||[]){const u=f.slice(1,-1);if(!(await caches.match(u)))out.push(u)}return out}''')
    chk('every file in the offline list is cached', not missing, str(missing))

    # ---- reload in the middle of an order ----
    pick(); total=pg.inner_text('.checkbar'); pg.reload(); relogin()
    chk('unpaid picks survive a reload', pg.locator('.checkbar').is_visible() and pg.inner_text('.checkbar')==total, total)
    # ---- double tap ----
    before=cnt('getSales()'); pg.click('#bar-pay'); payexact(double=True)
    chk('tapping Confirm three times saves one sale', cnt('getSales()')==before+1, str(cnt('getSales()')-before))
    # ---- Back button ----
    pick(); pg.click('#bar-pay'); pg.wait_for_selector('#pay-more'); pg.go_back(); pg.wait_for_timeout(500)
    chk('Back closes the payment window, order kept', pg.locator('#pay-more').count()==0 and pg.locator('.checkbar').is_visible())
    pg.click('#view-order'); pg.wait_for_timeout(400); pg.go_back(); pg.wait_for_timeout(500)
    chk('Back closes the order list', pg.locator('.sheet').count()==0)
    pg.click('#bar-pay'); payexact()
    pg.go_back(); pg.wait_for_timeout(700)
    chk('Back after a sale does not reopen a window', pg.locator('.sheet').count()==0)
    pg.evaluate("()=>{location.hash='#/sell'}"); pg.wait_for_timeout(500)

    # ---- mode: pay first, served to a table ----
    mode('number'); before=cnt('getSales()'); pick(1); pg.click('#bar-pay'); pg.wait_for_selector('#table-no')
    pg.select_option('#table-no', index=2); payexact()
    last=pg.evaluate("async()=>(await (await import('./js/db.js')).getSales())[0]")
    chk('pay-first with table number', cnt('getSales()')==before+1 and '2' in (last['tag'] or ''), str(last.get('tag')))
    # ---- mode: eat first, no tables ----
    mode('later'); pick(2); pg.click('#bar-hold'); pg.wait_for_selector('#hold-save')
    pg.evaluate("()=>{const b=document.querySelector('#hold-save'); b.click(); b.click()}"); pg.wait_for_timeout(900)
    if pg.locator('#alert-ok').count(): pg.click('#alert-ok')
    chk('pay-later: double tap saves one open order', cnt('getOrders()')==1, str(cnt('getOrders()')))
    ctx.set_offline(True); pg.reload(); relogin()
    chk('open order survives reload offline', cnt('getOrders()')==1)
    pg.evaluate("()=>import('./js/ui.js').then(m=>m.closeAllSheets())"); pg.wait_for_timeout(300)
    pg.click('a[data-view="tables"]'); pg.wait_for_selector('.order-card'); before=cnt('getSales()')
    pg.locator('.order-card .btn:has-text("Bayad"), .order-card [data-act="pay"]').first.click(); payexact(double=True)
    chk('pay-later: paid once, order gone', cnt('getSales()')==before+1 and cnt('getOrders()')==0, f"{cnt('getSales()')-before} {cnt('getOrders()')}")
    # ---- mode: restaurant ----
    mode('table'); pg.wait_for_selector('.floor-tile'); pg.click('.floor-tile[data-table="4"]'); pg.wait_for_selector('#adding-banner'); pick(2)
    pg.evaluate("()=>{const b=document.querySelector('#bar-send, .checkbar .btn.big'); b.click(); b.click()}"); pg.wait_for_timeout(1200)
    if pg.locator('#alert-ok').count(): pg.click('#alert-ok')
    o=pg.evaluate("async()=>(await (await import('./js/db.js')).getOrders())")
    chk('restaurant: double tap sends one order', len(o)==1 and sum(i['qty'] for i in o[0]['items'])==2, str(o)[:200])
    pg.evaluate("()=>import('./js/ui.js').then(m=>m.closeAllSheets())"); pg.wait_for_timeout(500)
    pg.wait_for_selector('.floor-tile.busy'); pg.click('.floor-tile.busy'); pg.wait_for_selector('#table-sheet'); pg.go_back(); pg.wait_for_timeout(500)
    chk('Back closes the table window', pg.locator('#table-sheet').count()==0)
    pg.click('.floor-tile.busy'); pg.wait_for_selector('#table-sheet'); before=cnt('getSales()')
    pg.click('#table-sheet button:has-text("Bayad")'); payexact()
    chk('restaurant: paid, table free again', cnt('getSales()')==before+1 and cnt('getOrders()')==0 and pg.locator('.floor-tile.busy').count()==0)
    ctx.set_offline(False)
    # ---- PIN typed on a real keyboard over the expense editor ----
    pg.evaluate("async()=>{const db=await import('./js/db.js');await db.saveExpense({id:'e1',category:'gas',amountC:15000,date:db.localParts(Date.now()).date});const x=await import('./js/expenses.js');x.openExpenseEditor({expense:(await db.getExpenses())[0]})}")
    pg.wait_for_selector('.cash-amt'); shown=pg.inner_text('.cash-amt'); pg.click('.pbtn.danger-text'); pg.wait_for_timeout(500)
    if pg.locator('.sheet-back .keypad').count()>1:
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(900)
    if pg.locator('.sheet-body.ask').count(): pg.click('.sheet-body.ask .btn.secondary'); pg.wait_for_timeout(500)
    chk('typing the PIN leaves the expense amount alone', pg.inner_text('.cash-amt')==shown, f'{shown} -> {pg.inner_text(".cash-amt")}')
    pg.evaluate("()=>import('./js/ui.js').then(m=>m.closeAllSheets())"); pg.wait_for_timeout(500)
    # ---- number of tables is kept while "eat first, no tables" is used ----
    n=pg.evaluate("async()=>{const s=await import('./js/sellnav.js'),m=await import('./js/mode.js');await s.setOrderMode('table',8);await s.setOrderMode('later',8);const sel=m.tableSelect();await s.setOrderMode('table',Number(sel.value));return s.tableCount()}")
    chk('8 tables stay 8 after switching modes and back', n==8, str(n))
    # ---- unsent food for "Mesa 1", then the table is called "Table 1" (language changed) ----
    mode('table'); pg.wait_for_selector('.floor-tile'); pg.click('.floor-tile[data-table="1"]'); pg.wait_for_selector('#adding-banner'); pick(1)
    pg.evaluate("async()=>{const s=await import('./js/sell.js'); s.startTable('Table 1'); return 1}"); pg.wait_for_timeout(600)
    chk('same table in the other language keeps the food, no question', pg.locator('.sheet-body.ask').count()==0 and pg.locator('.checkbar').is_visible())
    chk('no errors', not errs, str(errs[:5]))
print(sum(res),'/',len(res))
