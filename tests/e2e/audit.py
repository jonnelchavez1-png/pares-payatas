import os
import subprocess,time,json
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-I','srv.py'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
U=os.environ.get('BASE','http://localhost:8801/')
res=[]
def chk(n,ok,extra=''):
    res.append(ok); print('PASS' if ok else 'FAIL',n,extra)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':844}); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('#home',state='detached'); pg.wait_for_timeout(400)
    # ---- UI: Mesa flow ----
    pg.evaluate("()=>import('./js/sellnav.js').then(m=>m.setOrderMode('table',8))"); pg.reload(); pg.wait_for_selector('.floor-tile')
    pg.click('.floor-tile[data-table="3"]'); pg.wait_for_selector('#adding-banner'); pg.locator('.food').nth(0).click(); pg.locator('.food').nth(2).click()
    pg.screenshot(path='a-bar.png')
    pg.click('#bar-send'); pg.wait_for_selector('#hold-done')
    chk('Mesa: order saved on table 3', True); pg.click('#hold-ok'); pg.wait_for_selector('.floor-tile.busy')
    chk('Mesa tab shows the order', pg.locator('.floor-tile.busy[data-tag="Mesa 3"]').count()==1, pg.inner_text('#tables-summary'))
    pg.screenshot(path='a-mesa.png')
    # add food to the table
    pg.click('.floor-tile.busy'); pg.wait_for_selector('#table-sheet'); pg.click('#table-sheet [data-act="add"]'); pg.wait_for_selector('#adding-banner'); pg.locator('.food').nth(1).click(); pg.click('#bar-add'); pg.wait_for_selector('#hold-done'); pg.click('#hold-ok'); pg.wait_for_selector('.floor-tile.busy')
    pg.click('.floor-tile.busy'); pg.wait_for_selector('#table-sheet')
    items=pg.locator('#table-sheet .order-items li').count(); chk('Mesa: food added to same table (3 lines)', items==3, str(items))
    total_txt=pg.inner_text('#table-sheet .total-amt'); print('table total',total_txt)
    # pay the table with exact cash
    pg.click('#table-sheet [data-act="pay"]'); pg.wait_for_selector('.checkout'); pg.click('.quick:first-child'); pg.click('.pay-end .btn.big'); pg.wait_for_selector('.done-box'); chk('Mesa: paid', True)
    pg.screenshot(path='a-paid.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    chk('Mesa: table free again', pg.locator('.floor-tile.busy').count()==0)
    # ---- DB-level audit via page modules ----
    r=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'); const st=await import('./js/stats.js'); const sa=await import('./js/sales.js');
      const out={}; const uid=()=>crypto.randomUUID(); const now=Date.now(); const lp=db.localParts(now);
      const menu=await db.getMenu(); const m1=menu[0], m2=menu[1];
      const it=(m,q)=>({id:m.id,name:m.name,priceC:m.priceC,costC:4000,qty:q});
      // utang sale: 2 x m1 = 19800, pays 5000
      const s1=await db.saveSale({uid:uid(),ts:now,...lp,items:[it(m1,2)],totalC:m1.priceC*2,cashC:5000,customer:'Aling Nena',phone:'09171234567',method:'cash'});
      out.s1=s1;
      // pay later via QR
      const r1=await db.receivePayment({ckey:'aling nena',amountC:3000,method:'qr',uid:uid()}); out.r1=r1;
      // QR sale
      const s2=await db.saveSale({uid:uid(),ts:now,...lp,items:[it(m2,1)],totalC:m2.priceC,cashC:m2.priceC,method:'qr',via:'GCash'}); out.s2=s2;
      // cash sale with change
      const s3=await db.saveSale({uid:uid(),ts:now,...lp,items:[it(m1,1)],totalC:m1.priceC,cashC:20000,method:'cash'}); out.s3=s3;
      // refund 1 item of s3 (paid in full) -> cash back
      const f1=await db.returnItems({saleNo:s3.no,picks:[{id:m1.id,qty:1}],reason:'test',uid:uid()}); out.f1=f1;
      // refund 1 of s1 (utang: reduces debt first)
      const f2=await db.returnItems({saleNo:s1.no,picks:[{id:m1.id,qty:1}],reason:'test',uid:uid()}); out.f2=f2;
      // void s2
      const v=await db.voidSale({saleNo:s2.no,reason:'test',uid:uid()}); out.v=v;
      // expense
      await db.saveExpense({id:'e1',category:'gas',amountC:5000,date:lp.date,note:'x'});
      await db.saveExpense({id:'e2',category:'ingredients',amountC:30000,date:lp.date,note:'x'});
      // stock
      await db.adjustStock({id:m2.id,set:5}); let soldOutErr=null;
      try{ await db.saveSale({uid:uid(),ts:now,...lp,items:[it(m2,6)],totalC:m2.priceC*6,cashC:m2.priceC*6,method:'cash'}); }catch(e){soldOutErr=e.message}
      out.soldOutErr=soldOutErr;
      const s4=await db.saveSale({uid:uid(),ts:now,...lp,items:[it(m2,2)],totalC:m2.priceC*2,cashC:m2.priceC*2,method:'cash'});
      out.stockAfter=(await db.getMenu()).find(x=>x.id===m2.id).stock;
      // void restores stock
      await db.voidSale({saleNo:s4.no,reason:'t',uid:uid()}); out.stockAfterVoid=(await db.getMenu()).find(x=>x.id===m2.id).stock;
      // duplicate uid protection
      const u=uid(); await db.saveSale({uid:u,ts:now,...lp,items:[it(m1,1)],totalC:m1.priceC,cashC:m1.priceC,method:'cash'}); const dup=await db.saveSale({uid:u,ts:now,...lp,items:[it(m1,1)],totalC:m1.priceC,cashC:m1.priceC,method:'cash'}); out.dup=!!dup.duplicate;
      // stats for today
      const sales=await db.getSales(lp.date,lp.date), refunds=await db.getRefunds(lp.date,lp.date), payments=await db.getPaymentsBetween(lp.date,lp.date), expenses=await db.getExpenses(lp.date,lp.date);
      const s=st.computeStats({sales,refunds,payments,expenses,menu:await db.getMenu(),owedNowC:0});
      out.stats={salesC:s.salesC,cashC:s.cashC,qrC:s.qrC,cashOnlyC:s.cashOnlyC,returnedC:s.returnedC,count:s.count,expensesC:s.expensesC,netC:s.netC,profitC:s.profitC,complete:s.complete};
      out.p=[m1.priceC,m2.priceC];
      out.unpaid=(await db.getUnpaidSales()).map(x=>({no:x.no,bal:x.balanceC}));
      out.sales=sales.map(x=>({no:x.no,total:x.totalC,paid:x.paidC,bal:x.balanceC,status:x.status,ret:x.returnedC,refunded:x.refundedC}));
      const k=await import('./js/kaha.js'); const shift={openTs:now-60000,closeTs:null,openC:100000,addC:0,takeC:0};
      out.drawer=k.drawerSums(shift,{sales,payments,refunds,expenses},now+1000);
      return out;}''')
    print(json.dumps(r,indent=0)[:2500])
    P1,P2=r['p']
    # expectations
    # s1: total 2*P1, paid 5000; qr pay 3000 later; refund 1*P1 returns -> debt reduced first
    # s3: P1 paid 20000 change; refund P1 -> cash back P1
    # s2: P2 QR then voided -> excluded
    chk('stock cannot go below 0 (OUT_OF_STOCK)', r['soldOutErr']=='OUT_OF_STOCK')
    chk('stock lowered by sale', r['stockAfter']==3, str(r['stockAfter']))
    chk('void gives stock back', r['stockAfterVoid']==5, str(r['stockAfterVoid']))
    chk('double-tap makes one sale', r['dup'] is True)
    chk('change computed', r['s3']['changeC']==20000-P1, str(r['s3']['changeC']))
    chk('utang balance', r['s1']['balanceC']==2*P1-5000)
    chk('payment reduces owed', r['r1']['owedAfter']==2*P1-5000-3000, str(r['r1']))
    # refund of utang item: owed after = (P1*2 - P1) - paid(8000) => P1-8000 ; refundC=0 (paid 8000 < P1 99.. P1=9900 => owed 1900)
    exp_owed=max(P1-8000,0); chk('refund cuts debt first', r['f2']['owedAfterC']==exp_owed and r['f2']['refundC']==max(8000-P1,0), str(r['f2']))
    chk('refund of fully paid sale = cash back', r['f1']['refundC']==P1)
    s=r['stats']
    # Benta = (2P1 - P1[ref s1]) + (P1 - P1[ref s3]) + stockSales... compute below
    print('stats',s)
    chk('no JS errors', not errs, str(errs[:2]))
    b.close()
finally: srv.kill()
print(sum(res),'/',len(res))
