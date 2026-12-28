import os
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/'); ok=[]
def chk(n,c,e=''): ok.append(c); print('PASS' if c else 'FAIL',n,e)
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
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('#home',state='detached'); pg.wait_for_selector('.food')
    # ---- data layer
    r=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'); const st=await import('./js/stats.js'); const sl=await import('./js/sales.js');
      const now=Date.now(); const mk=(o)=>({uid:crypto.randomUUID(),ts:now,...db.localParts(now),items:[{id:'x1',name:'Pares',priceC:10000,costC:4000,qty:o.qty||2}],totalC:10000*(o.qty||2),cashC:10000*(o.qty||2),...o});
      const out={};
      const a=await db.saveSale(mk({orderType:'deliv',platform:'GrabFood',commBp:2500,method:'qr',via:'GrabFood'}));
      const c=await db.saveSale(mk({orderType:'dine',method:'cash',qty:1}));
      out.a=a; let e1='',e2='',e3='';
      try{await db.saveSale(mk({orderType:'deliv',platform:'GrabFood',commBp:2500,cashC:5000,customer:'Ana'}))}catch(e){e1=e.message}
      try{await db.saveSale(mk({orderType:'deliv',platform:'',commBp:2500}))}catch(e){e2=e.message}
      out.e=[e1,e2];
      const sales=await db.getSales(db.localParts(now).date,db.localParts(now).date);
      const s0=sales.find(s=>s.no===a.no); out.sale={m:s0.method,via:s0.via,t:s0.orderType,p:s0.platform,bp:s0.commBp};
      let S=st.computeStats({sales,refunds:[],payments:[],expenses:[],menu:[],owedNowC:0});
      out.st1={sales:S.salesC,comm:S.commissionC,profit:S.profitC,net:S.netC,del:S.delivery,cash:S.cashOnlyC,qr:S.qrC,complete:S.complete};
      // return 1 of 2 portions
      await db.returnItems({saleNo:a.no,picks:[{id:'x1',qty:1}],reason:'test',restock:false,uid:crypto.randomUUID()}).catch(e=>out.retErr=e.message);
      const refunds=await db.getRefunds(db.localParts(now).date,db.localParts(now).date);
      const sales2=await db.getSales(db.localParts(now).date,db.localParts(now).date);
      S=st.computeStats({sales:sales2,refunds,payments:[],expenses:[],menu:[],owedNowC:0});
      out.refund=refunds.map(r=>({k:r.kind,bp:r.commBp,pl:r.platform}));
      out.st2={sales:S.salesC,comm:S.commissionC,del:S.delivery};
      out.saleComm=sl.saleCommissionC(sales2.find(s=>s.no===a.no));
      return out;}''')
    print(r)
    chk('delivery sale saved as qr/platform/commBp', r['sale']=={'m':'qr','via':'GrabFood','t':'deliv','p':'GrabFood','bp':2500}, str(r['sale']))
    chk('utang delivery and missing platform rejected', r['e']==['BAD_AMOUNT','BAD_AMOUNT'], str(r['e']))
    s1=r['st1']; chk('commission 25% of 200 = 50', s1['comm']==5000 and s1['del'][0]['commissionC']==5000, str(s1))
    chk('profit = sales - cost - commission', s1['sales']==30000 and s1['profit']==30000-(4000*2+4000)-5000, str(s1))
    chk('cash drawer unaffected by delivery', s1['cash']==10000, str(s1['cash']))
    chk('return gives back its share of commission', r['st2']['comm']==2500 and r['st2']['sales']==20000 and r['saleComm']==2500, str(r['st2'])+str(r['saleComm']))
    chk('return record keeps rate', any(x['k']=='return' and x['bp']==2500 and x['pl']=='GrabFood' for x in r['refund']), str(r['refund']))
    # ---- settings: set rate
    pg.click('.tab[data-tab="settings"]'); pin_gate(pg); pg.wait_for_selector('#sec-delivery'); pg.click('#sec-delivery summary')
    chk('settings shows default platforms', pg.input_value('#dv-name-0')=='GrabFood' and pg.input_value('#dv-name-1')=='Foodpanda')
    pg.fill('#dv-pct-0','20'); pg.fill('#dv-pct-1','abc'); pg.click('#dv-save'); pg.wait_for_timeout(300)
    chk('bad % is refused', pg.locator('.alert-card').count()==1 and pg.input_value('#dv-pct-0')=='20'); pg.click('#alert-ok'); chk('problem box closes', pg.locator('.alert-card').count()==0)
    pg.fill('#dv-pct-1','18.5'); pg.click('#dv-save'); pg.wait_for_timeout(600)
    pg.click('#sec-delivery summary') if not pg.locator('#sec-delivery').get_attribute('open') is not None else None
    v=pg.evaluate("async()=>{const m=await import('./js/db.js'); return await m.getMeta('delivery')}")
    chk('rates saved in meta', v[0]['bp']==2000 and v[1]['bp']==1850, str(v))
    # ---- sell flow
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food'); pg.locator('.food').nth(0).click(); pg.click('.checkbar #bar-pay'); pg.wait_for_selector('#type-deliv')
    chk('three order types', pg.locator('.order-type .seg-btn').count()==3)
    pg.click('#type-deliv'); pg.wait_for_timeout(200)
    chk('delivery hides modes + keypad, shows apps', pg.locator('#mode-cash').is_hidden() and pg.locator('#deliv-box').is_visible() and pg.locator('.pay .keypad').first.is_hidden())
    sm=pg.inner_text('#deliv-sum'); print(sm.replace('\n',' | '))
    chk('summary shows 20% commission', '20%' in sm)
    pg.click('#plat-1'); pg.wait_for_timeout(150); sm2=pg.inner_text('#deliv-sum'); chk('switch to Foodpanda 18.5%', '18.5%' in sm2, sm2)
    chk('confirm enabled', pg.locator('.pay-end .btn.big').is_enabled())
    pg.screenshot(path=os.environ.get('SHOTS','/tmp')+'/dv_pay.png')
    pg.fill('#order-tag','GF-1234'); pg.click('.pay-end .btn.big'); pg.wait_for_selector('#sale-done-box')
    chk('done screen shows delivery, commission, net', 'Foodpanda' in pg.inner_text('#sale-done-box') and pg.locator('#done-comm').count()==1 and pg.locator('#done-net').count()==1, pg.inner_text('#sale-done-box').replace('\n',' | '))
    pg.screenshot(path=os.environ.get('SHOTS','/tmp')+'/dv_done.png')
    kn=pg.evaluate('''async()=>{const db=await import('./js/db.js'); const pr=await import('./js/print.js'); const s=(await db.getSales(db.localParts(Date.now()).date,db.localParts(Date.now()).date)).find(x=>x.tag==='GF-1234');
      const cfg={shop:'S',header:'',footer:''}; return {k:pr.kitchenNode(s).textContent, r:pr.receiptNode(s,cfg).textContent, s}}''')
    chk('kitchen slip says Delivery + platform', 'Delivery' in kn['k'] and 'Foodpanda' in kn['k'], kn['k'])
    chk('receipt shows platform, no commission', 'Foodpanda' in kn['r'] and 'Komisyon' not in kn['r'], kn['r'])
    chk('sale stored with 1850', kn['s']['commBp']==1850 and kn['s']['tag']=='GF-1234')
    pg.click('#sale-done'); pg.wait_for_timeout(300)
    # ---- dine/take still work
    pg.locator('.food').nth(1).click(); pg.click('.checkbar #bar-pay'); pg.wait_for_selector('#type-take'); pg.click('#type-take')
    chk('take-out shows normal keypad', pg.locator('#deliv-box').is_hidden() and pg.locator('#mode-cash').is_visible())
    pg.click('#type-deliv'); pg.click('#type-dine'); chk('back to dine restores cash UI', pg.locator('#mode-cash').is_visible() and pg.locator('#deliv-box').is_hidden())
    pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
    # ---- reports
    pg.click('.tab[data-tab="dashboard"]')
    pg.wait_for_selector('#delivery-card'); chk('Buod has Delivery card', 'Foodpanda' in pg.inner_text('#delivery-card'), pg.inner_text('#delivery-card').replace('\n',' | '))
    pg.locator('#delivery-card').scroll_into_view_if_needed(); pg.locator('#delivery-card').screenshot(path=os.environ.get('SHOTS','/tmp')+'/dv_dash.png')
    # csv
    csv=pg.evaluate('''async()=>{const db=await import('./js/db.js'); const c=await import('./js/csv.js'); const d=db.localParts(Date.now()).date; return c.salesToCsv(await db.getSales(d,d), await db.getRefunds(d,d))}''')
    lines=csv.split('\r\n'); chk('csv has platform+commission cols', 'Delivery App' in lines[0] or 'Platform' in lines[0], lines[0][-80:]); chk('csv delivery row', any('Foodpanda' in l for l in lines), '')
    chk('no errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
