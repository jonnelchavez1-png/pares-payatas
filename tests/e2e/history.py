# Who voided / refunded / collected, the stock and price history, the total check, and that both travel in a backup.
import os
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/'); res=[]
def chk(n,c,e=''): res.append(c); print('PASS' if c else 'FAIL',n,'' if c else e)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':844},service_workers='block'); pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None); pg.set_default_timeout(8000)
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('.food')
    pg.evaluate("async()=>{const s=await import('./js/sellnav.js');await s.setCashiers(['Ana','Ben']);await s.setCurrentCashier('Ben')}")
    r=pg.evaluate('''async()=>{const db=await import('./js/db.js');const P=db.localParts(Date.now());
      const sale=(x)=>db.saveSale({uid:crypto.randomUUID(),ts:Date.now(),...P,items:[{id:'a',name:'Pares',priceC:10000,qty:2}],totalC:20000,cashC:20000,cashier:'Ana',...x});
      let wrong='accepted'; try{await sale({totalC:100,cashC:100})}catch(e){wrong=e.message}
      const v=await sale({}); await db.voidSale({saleNo:v.no,reason:'mali',uid:'v1'});
      const f=await sale({}); await db.returnItems({saleNo:f.no,picks:[{id:'a',qty:1}],reason:'ayaw',uid:'r1'});
      const u=await sale({cashC:0,customer:'Jun'}); await db.receivePayment({saleNo:u.no,amountC:5000,uid:'p1'});
      const refunds=await db.getRefunds(P.date,P.date), pays=await db.getPaymentsBetween(P.date,P.date);
      return {wrong,n:(await db.getSales(P.date,P.date)).length,voidBy:(await db.getSale(v.no)).voidBy,by:refunds.map(x=>x.by),seller:refunds.map(x=>x.cashier),pay:pays.map(x=>x.by),ret:(await db.getSale(f.no)).returns[0].by,paid:(await db.getSale(u.no)).payments[0].by,f:f.no}}''')
    chk('a total that does not match the items is refused', r['wrong']=='BAD_AMOUNT' and r['n']==3, str(r))
    chk('void, refund and utang payment keep who did them', r['voidBy']=='Ben' and r['by']==['Ben','Ben'] and r['pay']==['Ben'] and r['ret']=='Ben' and r['paid']=='Ben', str(r))
    chk('the seller is still recorded as the seller', r['seller']==['Ana','Ana'], str(r['seller']))
    # lower a count on screen: a reason is asked, then it is in the history
    first=pg.evaluate("async()=>{const db=await import('./js/db.js');const m=(await db.getMenu())[0];await db.adjustStock({id:m.id,set:10});return m}")
    pg.click('.tab[data-tab="foods"]'); pg.wait_for_selector('.menu-row2')
    def openstock():
        pg.click(f'.menu-row2[data-id="{first["id"]}"]'); pg.click('[data-act="stock"]'); pg.wait_for_selector('#s-set')
    openstock(); pg.fill('#s-set','4'); pg.click('#s-set-go'); pg.wait_for_selector('#reason')
    if os.environ.get('SHOT'): pg.wait_for_timeout(700); pg.screenshot(path=os.environ['SHOT']+'-reason.png')
    pg.select_option('#reason',index=1); pg.click('.sheet-body .row.end .btn.big >> nth=-1'); pg.wait_for_timeout(900)
    chk('both windows close after saving', pg.locator('.sheet').count()==0, str(pg.locator('.sheet').count()))
    openstock(); pg.fill('#s-set','9'); pg.click('#s-set-go'); pg.wait_for_timeout(700)
    chk('raising the count asks nothing', pg.locator('#reason').count()==0 and pg.locator('.sheet').count()==0)
    openstock(); pg.fill('#s-set','1'); pg.click('#s-set-go'); pg.wait_for_selector('#reason'); pg.go_back(); pg.wait_for_timeout(600)
    stock=lambda: pg.evaluate("async(i)=>(await (await import('./js/db.js')).getMenu()).find(m=>m.id===i).stock",first['id'])
    chk('Back on the reason window changes nothing', stock()==9, str(stock()))
    pg.evaluate("()=>import('./js/ui.js').then(m=>m.closeAllSheets())"); pg.wait_for_timeout(500)
    pg.evaluate("async(m)=>{const db=await import('./js/db.js');const now=(await db.getMenu()).find(x=>x.id===m.id);await db.saveMenuItem({...now,priceC:now.priceC+500})}",first)
    pg.click('#open-history'); pg.wait_for_selector('#history'); text=pg.inner_text('#history')
    chk('history shows the count, the reason, the price and who', all(x in text for x in ('10 → 4','4 → 9','→','Ben',first['name'])) and pg.locator('#history .refund-item').count()>=4, text[:300])
    if os.environ.get('SHOT'): pg.wait_for_timeout(700); pg.screenshot(path=os.environ['SHOT']+'-history.png')
    pg.evaluate("()=>import('./js/ui.js').then(m=>m.closeAllSheets())"); pg.wait_for_timeout(500)
    # backup round trip keeps the history and the names
    n=pg.evaluate('''async()=>{const f=await (await import('./js/backupflow.js')).makeBackupFile();const bk=await import('./js/backup.js');const db=await import('./js/db.js');
      const c=bk.checkBackup(await f.text()); const before=(await db.getChanges()).length; await db.resetAll(); const empty=(await db.getChanges()).length;
      await db.importAll(c); const d=db.localParts(Date.now()).date; return {ok:c.ok,before,empty,after:(await db.getChanges()).length,by:(await db.getRefunds(d,d)).map(x=>x.by)}}''')
    chk('history and names survive backup and restore', n['ok'] and n['before']==n['after']>0 and n['empty']==0 and n['by']==['Ben','Ben'], str(n))
    chk('no errors', not errs, str(errs[:4]))
print(sum(res),'/',len(res))
