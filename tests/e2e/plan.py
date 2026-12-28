# Daily goal, profit per plate, running-out forecast, shopping list and the first-day guide.
import os
from playwright.sync_api import sync_playwright
U = os.environ['BASE']; SHOTS = os.environ.get('SHOTS', '/tmp')
errs = []
def check(name, ok): print(('PASS ' if ok else 'FAIL ') + name)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_context(viewport={'width': 360, 'height': 640}).new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    def pin():
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(800)
    def close(): pg.evaluate("()=>import('./js/ui.js').then(m=>m.closeTopSheet())"); pg.wait_for_timeout(400)
    def tab(t): pg.click(f'.tab[data-tab="{t}"]'); pg.wait_for_timeout(500)
    def shot(n): pg.wait_for_timeout(450); pg.screenshot(path=f'{SHOTS}/plan-{n}.png')
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    pin(); pin(); pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('.food')

    # first day: the guide is offered, never forced
    check('guide offered on a new app', pg.locator('#guide-offer').count() == 1); shot('offer')
    pg.click('#guide-open'); pg.wait_for_selector('#guide-sheet'); shot('guide1')
    for _ in range(3): pg.click('#guide-next')
    check('checklist at the end', pg.locator('.guide-check li').count() == 5 and pg.locator('.guide-check li.done').count() == 1); shot('guide4')
    pg.locator('[data-check="cost"] button').click(); pg.wait_for_timeout(700)
    check('checklist takes you there', pg.evaluate('location.hash') == '#/foods' and pg.locator('.sheet').count() == 0)
    tab('sell'); check('offer gone after opening', pg.locator('#guide-offer').count() == 0)

    # profit while setting the price, and cost from a pack
    tab('foods'); pg.locator('.menu-row2').first.click(); pg.wait_for_selector('[data-act="edit"]'); pg.click('[data-act="edit"]'); pg.wait_for_selector('.sheet .pin-page .keypad'); pg.wait_for_timeout(300); pin()
    pg.wait_for_selector('#m-price')
    pg.fill('#m-price', '99'); pg.fill('#m-cost', '45')
    check('profit per plate shown', '₱54' in pg.inner_text('#margin-line') and '55%' in pg.inner_text('#margin-line'))
    pg.fill('#m-cost', '120'); check('loss is called out', 'Lugi' in pg.inner_text('#margin-line'))
    pg.click('#pack-box summary'); pg.fill('#pack-price', '450'); pg.fill('#pack-count', '10')
    check('cost from a pack', pg.input_value('#m-cost') == '45' and '₱54' in pg.inner_text('#margin-line'))
    pg.locator('#margin-line').scroll_into_view_if_needed(); shot('margin')
    close()

    # goal in Settings, then on Benta and on the summary
    tab('settings')
    pg.wait_for_timeout(300)
    if pg.locator('#view .keypad').count(): pin()
    pg.wait_for_selector('#sec-store'); pg.click('#sec-store summary'); pg.fill('#goal-in', '1000'); pg.click('#goal-save'); pg.wait_for_timeout(300)
    tab('sell'); pg.wait_for_selector('.food')
    check('Benta stays clean: no goal bar', pg.locator('#goal-bar').count() == 0)
    def goal_note():
        pg.click('#bell'); pg.wait_for_selector('[data-notice="goal"]'); text = pg.inner_text('[data-notice="goal"]'); pg.go_back(); pg.wait_for_timeout(500); return text
    check('goal is in the reminders', '₱1,000' in goal_note())
    pg.evaluate('''async()=>{const db=await import('./js/db.js');const now=Date.now();
      const id=(await db.getMenu()).sort((a,b)=>a.sort-b.sort)[0].id; await db.adjustStock({id,set:50});
      const mk=(uid,ts,qty)=>db.saveSale({uid,ts,...db.localParts(ts),items:[{id,name:'x',priceC:9900,costC:4500,qty:1}],totalC:9900,cashC:9900});
      await db.saveSale({uid:'y1',ts:now-86400000,...db.localParts(now-86400000),items:[{id,name:'x',priceC:9900,costC:4500,qty:1}],totalC:9900,cashC:9900});
      await mk('t1',now,1); await mk('t2',now,1);
      await db.saveSale({uid:'y2',ts:now-86400000,...db.localParts(now-86400000),items:[{id,name:'x',priceC:9900,costC:4500,qty:9}],totalC:89100,cashC:89100}); await db.adjustStock({id,set:3});}''')
    pg.reload(); pg.wait_for_selector('.food')
    check('orders still needed', '9 order pa' in goal_note()); shot('benta')
    tab('dashboard'); pg.wait_for_selector('#goal-bar')
    check('goal on the summary', '₱198' in pg.inner_text('#goal-bar'))
    check('forecast on the running-out card', 'mauubos ngayong araw' in pg.inner_text('#stock-alert')); shot('buod')

    # shopping list: add, arrive -> stock and expense
    tab('foods'); pg.click('#open-shop'); pg.wait_for_selector('#shop-sheet')
    name = pg.locator('[data-low]').first.inner_text().replace('+ ', '')
    pg.locator('[data-low]').first.click(); pg.fill('#shop-qty', '10'); pg.fill('#shop-price', '45'); pg.click('#shop-add'); pg.wait_for_timeout(300)
    pg.fill('#shop-name', 'Sibuyas'); pg.fill('#shop-qty', '2'); pg.fill('#shop-price', '60'); pg.click('#shop-add'); pg.wait_for_timeout(300)
    check('list with total', pg.locator('.shop-row').count() == 2 and pg.inner_text('#shop-total') == '₱570'); shot('shop')
    pg.locator(f'.shop-row[data-shop="{name}"] [data-act="arrived"]').click(); pg.wait_for_timeout(700)
    got = pg.evaluate('''async(n)=>{const db=await import('./js/db.js');const m=(await db.getMenu()).find(x=>x.name===n);const t=db.localParts(Date.now()).date;
      const e=await db.getExpenses(t,t);return [m.stock,e.length,e[0]&&e[0].amountC]}''', name)
    check('arrived: stock added and written in Gastos', got == [13, 1, 45000] and pg.locator('.shop-row').count() == 1)
    close(); pg.wait_for_timeout(400)
    check('button counts what is left', '(1)' in pg.inner_text('#open-shop'))
    check('no sideways scroll', pg.evaluate('document.documentElement.scrollWidth <= innerWidth')); pg.wait_for_timeout(3500); shot('foods')
    b.close()
check('no page errors' + (': ' + errs[0] if errs else ''), not errs)
