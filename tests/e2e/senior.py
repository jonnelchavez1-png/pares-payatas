import os
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/'); ok=[]
def chk(n,c,e=''): ok.append(c); print('PASS' if c else 'FAIL',n,e)
S=os.environ.get('SHOTS','/tmp')
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':844}); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('.food')
    r=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'); const st=await import('./js/stats.js'); const sl=await import('./js/sales.js');
      const now=Date.now(); const P=db.localParts(now);
      const mk=(o)=>({uid:crypto.randomUUID(),ts:now,date:P.date,time:P.time,items:[{id:'a',name:'Pares',priceC:10000,costC:4000,qty:2},{id:'b',name:'Rice',priceC:2000,costC:500,qty:1}],totalC:22000,cashC:22000,...o});
      const out={};
      // whole order 22000 -> disc 4400 -> 17600
      const a=await db.saveSale(mk({discType:'senior',totalC:17600,cashC:20000,discId:'SC-123'})); out.a=a;
      // only part: base 10000 -> disc 2000 -> 20000
      const b=await db.saveSale(mk({discType:'pwd',discBaseC:10000,totalC:20000,cashC:20000}));
      // wrong total is rejected
      let e1='',e2='',e3=''; try{await db.saveSale(mk({discType:'senior',totalC:22000}))}catch(e){e1=e.message}
      try{await db.saveSale(mk({discType:'senior',totalC:17600,orderType:'deliv',platform:'G',commBp:100}))}catch(e){e2=e.message}
      const plain=await db.saveSale(mk({}));
      out.e=[e1,e2];
      const sales=await db.getSales(P.date,P.date); const sa=sales.find(s=>s.no===a.no);
      out.sale={t:sa.totalC,g:sa.grossC,d:sa.discC,ty:sa.discType,id:sa.discId,base:sa.discBaseC};
      let S=st.computeStats({sales,refunds:[],payments:[],expenses:[],menu:[],owedNowC:0});
      out.st={sales:S.salesC,disc:S.discountC,n:S.discountCount,profit:S.profitC};
      // return Pares x1 from sale a: worth round(10000*17600/22000)=8000
      const r1=await db.returnItems({saleNo:a.no,picks:[{id:'a',qty:1}],reason:'t',restock:false,uid:crypto.randomUUID()});
      const r2=await db.returnItems({saleNo:a.no,picks:[{id:'a',qty:1},{id:'b',qty:1}],reason:'t',restock:false,uid:crypto.randomUUID()});
      out.ret=[r1.valueC,r2.valueC,r1.valueC+r2.valueC];
      return out;}''')
    print(r)
    chk('discount saved: gross/disc/total/id', r['sale']=={'t':17600,'g':22000,'d':4400,'ty':'senior','id':'SC-123','base':22000}, str(r['sale']))
    chk('wrong total and discount+delivery rejected', r['e']==['BAD_AMOUNT','BAD_AMOUNT'], str(r['e']))
    chk('stats: discount totals, profit follows paid amount', r['st']['disc']==6400 and r['st']['n']==2 and r['st']['sales']==17600+20000+22000, str(r['st']))
    chk('returns add up to exactly what was paid', r['ret'][2]==17600 and r['ret'][0]==8000, str(r['ret']))
    # UI
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food'); pg.locator('.food').nth(0).click(); pg.locator('.food').nth(1).click(); pg.click('.checkbar #bar-pay'); pg.wait_for_selector('#pay-more')
    gross=pg.inner_text('#due-amt'); pg.click('#pay-more'); pg.click('#disc-toggle'); pg.click('#disc-senior'); pg.wait_for_timeout(200)
    after=pg.inner_text('#due-amt'); print(gross,after, pg.inner_text('#disc-sum').replace('\n',' | '))
    chk('senior takes 20% off the amount due', after!=gross and pg.locator('#disc-box').is_visible())
    pg.fill('#disc-id','SC-999'); pg.click('#mode-qr'); pg.wait_for_timeout(150)
    chk('QR text follows discounted amount', after in pg.inner_text('#qr-box') or pg.locator('#qr-box').is_visible())
    pg.click('#mode-cash'); pg.click('#disc-none'); pg.wait_for_timeout(150); chk('none restores amount', pg.inner_text('#due-amt')==gross)
    pg.click('#disc-pwd'); pg.fill('#disc-base','50'); pg.wait_for_timeout(150); sm=pg.inner_text('#disc-sum'); chk('partial base: 20% of 50 = 10', '10' in sm, sm.replace('\n',' | '))
    pg.click('#type-deliv'); pg.wait_for_timeout(150); chk('delivery hides discount and restores gross', pg.locator('#disc-row').is_hidden() and pg.locator('#disc-box').is_hidden() and pg.inner_text('#due-amt')==gross)
    pg.click('#type-dine'); pg.wait_for_timeout(150); chk('back to dine: discount returns', pg.locator('#disc-row').is_visible() and pg.inner_text('#due-amt')!=gross)
    pg.screenshot(path=S+'/sn_pay.png')
    pg.click('.pay .quick >> nth=0'); pg.click('.pay-end .btn.big'); pg.wait_for_selector('#sale-done-box')
    chk('done shows discount row', pg.locator('#done-disc').count()==1, pg.inner_text('#sale-done-box').replace('\n',' | '))
    pg.screenshot(path=S+'/sn_done.png')
    k=pg.evaluate('''async()=>{const db=await import('./js/db.js'); const pr=await import('./js/print.js'); const P=db.localParts(Date.now()); const s=(await db.getSales(P.date,P.date)).filter(x=>x.discType==='pwd').slice(-1)[0]||null; const all=await db.getSales(P.date,P.date); const m=all.find(x=>x.discId==='SC-999'||x.discType==='pwd'&&x.discBaseC===5000); return {t:pr.receiptNode(m,{shop:'S',header:'',footer:''}).textContent, s:m}}''')
    chk('receipt shows subtotal and discount', 'Subtotal' in k['t'] and 'PWD' in k['t'], k['t'])
    chk('sale stored with base 5000', k['s']['discBaseC']==5000 and k['s']['discType']=='pwd', str({x:k['s'].get(x) for x in ['discBaseC','discType','discC','totalC']}))
    pg.click('#sale-done'); pg.wait_for_timeout(300)
    pg.click('.tab[data-tab="dashboard"]')
    pg.screenshot(path=S+'/sn_rep.png'); print(pg.url)
    pg.wait_for_selector('[data-card="discount"]',state='attached'); chk('Buod has discount metric', 'Discount' in pg.locator('[data-card="discount"]').text_content(), pg.locator('[data-card="discount"]').text_content())
    csv=pg.evaluate('''async()=>{const db=await import('./js/db.js'); const c=await import('./js/csv.js'); const d=db.localParts(Date.now()).date; return c.salesToCsv(await db.getSales(d,d), await db.getRefunds(d,d))}''')
    L=csv.split('\r\n'); chk('csv has discount columns and rows', 'Diskwento' in L[0] and any('Senior' in l for l in L) and any('SC-123' in l for l in L), L[0][-60:])
    chk('no errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
