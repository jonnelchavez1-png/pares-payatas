import os
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/'); ok=[]
def chk(n,c,e=''): ok.append(c); print('PASS' if c else 'FAIL',n,e)
S=os.environ.get('SHOTS','/tmp')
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
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('.food')
    chk('no cashier names: no chip bar on Sell', pg.locator('#cashier-bar').count()==0)
    # Settings: add two names
    pg.click('.tab[data-tab="settings"]'); pin_gate(pg); pg.wait_for_selector('#sec-cashier summary'); pg.click('#sec-cashier summary')
    pg.fill('#cs-name-0','Ana'); pg.click('#cs-save'); pg.wait_for_selector('#cs-name-1'); pg.wait_for_timeout(200)
    pg.fill('#cs-name-1','  Ben  '); pg.click('#cs-save'); pg.wait_for_selector('#cs-name-2'); pg.wait_for_timeout(200)
    chk('names saved and cleaned', pg.input_value('#cs-name-0')=='Ana' and pg.input_value('#cs-name-1')=='Ben')
    pg.screenshot(path=S+'/cs_settings.png')
    # Sell: chips
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('#cashier-bar')
    pg.click('#cashier-pick'); two=pg.locator('#cashier-pick-menu .pop-item').count()==2 and pg.locator('#cashier-pick-menu .pop-item.on').count()==0; chk('two names, none selected', two and pg.locator('.cashier-pick.on').count()==0)
    pg.click('#cashier-pick-menu [data-name="Ana"]'); pg.wait_for_selector('.cashier-pick.on')
    chk('Ana selected', pg.locator('.cashier-pick .cashier-name').text_content()=='Ana')
    pg.screenshot(path=S+'/cs_sell.png')
    # sell one item as Ana through the real UI
    pg.locator('.food').nth(0).click(); pg.click('.checkbar #bar-pay'); pg.wait_for_selector('.pay .quick'); pg.click('.pay .quick >> nth=0'); pg.click('.pay-end .btn.big'); pg.wait_for_selector('#sale-done-box'); pg.click('#sale-done'); pg.wait_for_timeout(300)
    r=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'); const st=await import('./js/stats.js'); const pr=await import('./js/print.js'); const c=await import('./js/csv.js');
      const now=Date.now(); const P=db.localParts(now);
      const first=(await db.getSales(P.date,P.date))[0];
      const mk=(o)=>({uid:crypto.randomUUID(),ts:now,date:P.date,time:P.time,items:[{id:'z',name:'Test',priceC:10000,costC:4000,qty:2}],totalC:20000,cashC:20000,...o});
      const b=await db.saveSale(mk({cashier:'Ben'}));
      const none=await db.saveSale(mk({}));
      const long=await db.saveSale(mk({cashier:'x'.repeat(60)}));
      await db.returnItems({saleNo:b.no,picks:[{id:'z',qty:1}],reason:'t',restock:false,uid:crypto.randomUUID()});
      const sales=await db.getSales(P.date,P.date); const refunds=await db.getRefunds(P.date,P.date);
      const S=st.computeStats({sales,refunds,payments:[],expenses:[],menu:[],owedNowC:0});
      const ben=sales.find(s=>s.no===b.no);
      return {first:first.cashier, ben:ben.cashier, none:sales.find(s=>s.no===none.no).cashier===undefined, longLen:sales.find(s=>s.no===long.no).cashier.length,
        refund:refunds.map(x=>x.cashier), by:S.byCashier.slice(0,2), receipt:pr.receiptNode(ben,{shop:'S',header:'',footer:''}).textContent,
        csv:c.salesToCsv(sales,refunds).split('\\r\\n')}}''')
    print(r)
    chk('sale made in the UI carries the picked cashier', r['first']=='Ana')
    chk('saveSale keeps name, drops empty, trims long', r['ben']=='Ben' and r['none'] and r['longLen']==20)
    chk('return record carries the seller', r['refund']==['Ben'], str(r['refund']))
    chk('per-cashier totals subtract the return', {x['name']:x['salesC'] for x in r['by']}.get('Ben')==10000, str(r['by']))
    chk('receipt shows cashier', 'Kahera: Ben' in r['receipt'] or 'Cashier: Ben' in r['receipt'], r['receipt'][-80:])
    chk('csv has Kahera column', '"Kahera"' in r['csv'][0] and any(',"Ana",' in l for l in r['csv']) and any(',"Ben",' in l for l in r['csv']), r['csv'][0][-30:])
    # Buod card and Records detail
    pg.click('.tab[data-tab="dashboard"]'); pg.wait_for_selector('#cashier-card'); chk('Buod shows cashier card', pg.locator('#cashier-card [data-cashier]').count()>=2)
    pg.screenshot(path=S+'/cs_buod.png', full_page=True)
    # backup round trip keeps the names
    k=pg.evaluate('''async()=>{const bk=await import('./js/backup.js'); const db=await import('./js/db.js'); return {m:await db.getMeta('cashiers'), c:await db.getMeta('cashier'), saved:bk.SAVED_META||null}}''')
    chk('meta stored', k['m']==['Ana','Ben'] and k['c']=='Ana', str(k))
    # clearing all names hides the bar
    pg.click('.tab[data-tab="settings"]'); pin_gate(pg); pg.wait_for_selector('#sec-cashier summary')
    if pg.locator('#sec-cashier[open]').count()==0: pg.click('#sec-cashier summary')
    pg.fill('#cs-name-0',''); pg.fill('#cs-name-1',''); pg.click('#cs-save'); pg.wait_for_timeout(300)
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food'); chk('no names: bar gone again', pg.locator('#cashier-bar').count()==0)
    chk('no errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
