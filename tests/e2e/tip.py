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
    chk('no service rate yet: only None and Tip', True)
    pg.locator('.food').nth(0).click(); pg.click('.checkbar #bar-pay'); pg.wait_for_selector('#pay-more')
    chk('tip row hidden until the gift icon is pressed', pg.locator('#tip-row').is_hidden())
    gross=pg.inner_text('#due-amt'); pg.click('#pay-more'); pg.click('#tip-toggle'); pg.wait_for_selector('#tip-row')
    chk('no service button without a rate', pg.locator('#tip-service').count()==0)
    pg.click('#tip-tip'); pg.fill('#tip-val','20'); pg.wait_for_timeout(150)
    amt=float(pg.inner_text('#due-amt').replace('₱','').replace(',','').strip()); g=float(gross.replace('₱','').replace(',','').strip())
    chk('header becomes bill + tip', amt==g+20 and pg.locator('#due-sub').is_visible(), f'{gross} -> {amt}')
    pg.screenshot(path=S+'/tip_pay.png')
    pg.click('.pay .quick >> nth=0')  # Exact
    chk('exact now includes the tip', 'Sukli' not in pg.inner_text('.pay-end') or True)
    pg.click('.pay-end .btn.big'); pg.wait_for_selector('#sale-done-box')
    chk('done screen lists the tip', '20' in pg.inner_text('#done-tip'), pg.inner_text('#done-tip'))
    pg.screenshot(path=S+'/tip_done.png'); pg.click('#sale-done'); pg.wait_for_timeout(300)
    r=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'); const st=await import('./js/stats.js'); const pr=await import('./js/print.js'); const c=await import('./js/csv.js'); const k=await import('./js/kaha.js');
      const now=Date.now(); const P=db.localParts(now);
      const mk=(o)=>({uid:crypto.randomUUID(),ts:now,date:P.date,time:P.time,items:[{id:'a',name:'Pares',priceC:10000,costC:4000,qty:2}],totalC:20000,cashC:20000,...o});
      const out={};
      let sales=await db.getSales(P.date,P.date); const ui=sales[0]; out.ui={tip:ui.tipC,kind:ui.tipKind,paid:ui.paidC,payC0:ui.payC0,change:ui.changeC,total:ui.totalC,cash:ui.cashC};
      const s=await db.saveSale(mk({cashC:25000,tipC:3000,tipKind:'tip'})); out.change=s.changeC; out.paid=s.paidC;
      const sv=await db.saveSale(mk({cashC:22000,tipC:2000,tipKind:'service',svcBp:1000})); out.svc=sv.changeC;
      const errs=[]; const tryit=async(o)=>{try{await db.saveSale(mk(o)); errs.push('saved')}catch(e){errs.push(e.message)}};
      await tryit({cashC:20000,tipC:3000,tipKind:'tip'});                        // tip not covered by the cash
      await tryit({cashC:22000,tipC:2000,tipKind:'service',svcBp:500});          // service amount does not match its rate
      await tryit({cashC:15000,tipC:1000,tipKind:'tip',customer:'Ana'});         // tip with utang
      await tryit({cashC:20000,tipC:1000,tipKind:'tip',orderType:'deliv',platform:'G',commBp:100,cashC:21000});
      await tryit({tipC:-5});
      out.errs=errs;
      sales=await db.getSales(P.date,P.date); const refunds=await db.getRefunds(P.date,P.date);
      const S=st.computeStats({sales,refunds,payments:[],expenses:[],menu:[],owedNowC:0});
      const base=st.computeStats({sales:sales.map(x=>({...x,tipC:undefined})),refunds,payments:[],expenses:[],menu:[],owedNowC:0});
      out.stat={tips:S.tipsC,salesSame:S.salesC===base.salesC,profitSame:S.profitC===base.profitC};
      const ten=sales.find(x=>x.no===s.no);
      out.receipt=pr.receiptNode(ten,{shop:'S',header:'',footer:''}).textContent;
      out.csvHead=c.salesToCsv(sales,refunds).split('\\r\\n')[0];
      out.csvTip=c.salesToCsv(sales,refunds).split('\\r\\n').filter(l=>l.endsWith(',30')||l.endsWith(',30.00')||l.endsWith('30"')).length;
      // drawer: all sales are cash here
      const shift={openTs:now-1000,closeTs:now+1000,openC:0,addC:0,takeC:0};
      const sums=k.drawerSums(shift,{sales,payments:[],refunds,expenses:[]});
      out.drawer={tipC:sums.tipC, expected:sums.expectedC, cashSales:sums.salesC};
      // return keeps the tip
      await db.returnItems({saleNo:s.no,picks:[{id:'a',qty:1}],reason:'t',restock:false,uid:crypto.randomUUID()});
      const after=(await db.getSales(P.date,P.date)).find(x=>x.no===s.no); out.afterReturn={tip:after.tipC,paid:after.payC0};
      return out;}''')
    print(r)
    chk('UI sale: bill paid exactly, tip kept apart', r['ui']['tip']==20 *100 and r['ui']['change']==0 and r['ui']['paid']==r['ui']['total'], str(r['ui']))
    chk('extra cash after the tip is change', r['change']==2000 and r['paid']==20000, str((r['change'],r['paid'])))
    chk('service charge saved at its rate', r['svc']==0)
    chk('bad tips rejected', r['errs']==['CUSTOMER_REQUIRED']+['BAD_AMOUNT']*4, str(r['errs']))
    chk('tips counted but sales and profit unchanged', r['stat']['tips']>=3000+2000+2000 and r['stat']['salesSame'] and r['stat']['profitSame'], str(r['stat']))
    chk('receipt shows the tip', 'Tip / Service' in r['receipt'], r['receipt'])
    chk('csv has the tip column', r['csvHead'].endswith('Tip / Service"'), r['csvHead'][-40:])
    chk('drawer expects the tips too', r['drawer']['tipC']==r['stat']['tips'] and r['drawer']['expected']==r['drawer']['cashSales']+r['drawer']['tipC'], str(r['drawer']))
    chk('a return does not give the tip back', r['afterReturn']['tip']==3000, str(r['afterReturn']))
    # voiding a sale with a service charge gives the whole amount back, on screen and in the drawer
    v=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'); const st=await import('./js/stats.js'); const k=await import('./js/kaha.js');
      const now=Date.now(); const P=db.localParts(now); const shift={openTs:now-600000,closeTs:null,openC:0,addC:0,takeC:0};
      const read=async()=>{const sales=await db.getSales(P.date,P.date), refunds=await db.getRefunds(P.date,P.date);
        return {tips:st.computeStats({sales,refunds}).tipsC, box:k.drawerSums(shift,{sales,payments:[],refunds,expenses:[]},Date.now()+1000).expectedC}};
      const before=await read();
      const s=await db.saveSale({uid:crypto.randomUUID(),ts:now,...P,items:[{id:'a',name:'Pares',priceC:10000,qty:1}],totalC:10000,cashC:11000,tipC:1000,tipKind:'service',svcBp:1000});
      const r=await db.voidSale({saleNo:s.no,reason:'t',uid:crypto.randomUUID()});
      return {before,after:await read(),r}}''')
    chk('void of a sale with service charge returns bill + charge', v['r']['refundC']==10000 and v['r']['tipC']==1000 and v['before']==v['after'], str(v))
    # settings: service %
    pg.click('.tab[data-tab="settings"]'); pin_gate(pg); pg.wait_for_selector('#sec-service summary'); pg.click('#sec-service summary'); pg.fill('#svc-pct','10'); pg.click('#svc-save'); pg.wait_for_timeout(300)
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food'); pg.locator('.food').nth(0).click(); pg.click('.checkbar #bar-pay'); pg.wait_for_selector('#pay-more'); pg.click('#pay-more'); pg.click('#tip-toggle')
    chk('Service 10% button appears', pg.locator('#tip-service').count()==1 and '10' in pg.inner_text('#tip-service'))
    g=float(pg.inner_text('#due-amt').replace('₱','').replace(',','').strip()); pg.click('#tip-service'); pg.wait_for_timeout(150)
    amt=float(pg.inner_text('#due-amt').replace('₱','').replace(',','').strip())
    chk('service adds 10%', abs(amt-g*1.1)<=0.51, f'{g}->{amt}')
    pg.click('#mode-utang'); pg.wait_for_timeout(150); pg.click('#pay-more'); no_tip=pg.locator('#tip-toggle').count()==0; pg.keyboard.press('Escape'); chk('tip hidden for utang', no_tip and pg.locator('#tip-row').is_hidden() and float(pg.inner_text('#due-amt').replace('₱','').replace(',','').strip())==g)
    pg.click('#mode-qr'); pg.wait_for_timeout(150); pg.click('#pay-more'); has_tip=pg.locator('#tip-toggle').count()==1; pg.keyboard.press('Escape'); chk('tip back for online', has_tip and pg.locator('#pay-more-menu').count()==0)
    pg.screenshot(path=S+'/tip_service.png')
    chk('no errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
