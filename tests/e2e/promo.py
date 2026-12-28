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
      const db=await import('./js/db.js'); const st=await import('./js/stats.js'); const pr=await import('./js/print.js'); const c=await import('./js/csv.js');
      const now=Date.now(); const P=db.localParts(now);
      const mk=(o)=>({uid:crypto.randomUUID(),ts:now,date:P.date,time:P.time,items:[{id:'a',name:'Pares',priceC:10000,costC:4000,qty:2},{id:'b',name:'Rice',priceC:2000,costC:500,qty:1}],totalC:22000,cashC:22000,...o});
      const out={};
      const a=await db.saveSale(mk({discType:'promo',discMode:'pct',discVal:1000,totalC:19800,cashC:20000,discId:'XMAS10'}));
      const f=await db.saveSale(mk({discType:'promo',discMode:'flat',discVal:5000,totalC:17000,cashC:17000}));
      const errs=[]; const tryit=async(o)=>{try{await db.saveSale(mk(o)); errs.push('saved')}catch(e){errs.push(e.message)}};
      await tryit({discType:'promo',discMode:'pct',discVal:1000,totalC:22000});          // total not matching
      await tryit({discType:'promo',discMode:'flat',discVal:22000,totalC:1});            // free order
      await tryit({discType:'promo',discMode:'pct',discVal:1000,totalC:19800,orderType:'deliv',platform:'G',commBp:100});
      await tryit({discType:'promo',discMode:'bogus',discVal:1000,totalC:19800});
      out.errs=errs;
      const sales=await db.getSales(P.date,P.date); const sa=sales.find(s=>s.no===a.no); const sf=sales.find(s=>s.no===f.no);
      out.a={t:sa.totalC,g:sa.grossC,d:sa.discC,m:sa.discMode,v:sa.discVal,id:sa.discId}; out.f={d:sf.discC,m:sf.discMode,v:sf.discVal};
      const r1=await db.returnItems({saleNo:a.no,picks:[{id:'a',qty:1}],reason:'t',restock:false,uid:crypto.randomUUID()});
      const r2=await db.returnItems({saleNo:a.no,picks:[{id:'a',qty:1},{id:'b',qty:1}],reason:'t',restock:false,uid:crypto.randomUUID()});
      out.ret=[r1.valueC,r2.valueC];
      const sales2=await db.getSales(P.date,P.date); const refunds=await db.getRefunds(P.date,P.date);
      const S=st.computeStats({sales:sales2,refunds,payments:[],expenses:[],menu:[],owedNowC:0});
      out.st={d:S.discountC,n:S.discountCount};
      out.receipt=pr.receiptNode(sales2.find(s=>s.no===a.no),{shop:'S',header:'',footer:''}).textContent;
      out.csv=c.salesToCsv(sales2,refunds).split('\\r\\n').filter(l=>l.includes('Promo'));
      return out;}''')
    print(r)
    chk('promo % saved with mode, value, label', r['a']=={'t':19800,'g':22000,'d':2200,'m':'pct','v':1000,'id':'XMAS10'}, str(r['a']))
    chk('promo peso saved', r['f']=={'d':5000,'m':'flat','v':5000}, str(r['f']))
    chk('mismatched total, free order, delivery, bad mode all rejected', r['errs']==['BAD_AMOUNT']*4, str(r['errs']))
    chk('returns add up to what was paid', sum(r['ret'])==19800 and r['ret'][0]==9000, str(r['ret']))
    chk('stats count both promos', r['st']['d']==2200+5000 and r['st']['n']==2, str(r['st']))
    chk('receipt shows Promo (10%)', 'Promo (10%)' in r['receipt'] and 'XMAS10' in r['receipt'], r['receipt'])
    chk('csv rows say Promo', len(r['csv'])==2, str(r['csv']))
    # UI
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food'); pg.locator('.food').nth(0).click(); pg.click('.checkbar #bar-pay'); pg.wait_for_selector('#pay-more')
    gross=pg.inner_text('#due-amt'); pg.click('#pay-more'); pg.click('#disc-toggle'); pg.click('#disc-promo'); pg.wait_for_timeout(150)
    chk('promo box shows, base field hidden, needs a value', pg.locator('#promo-field').is_visible() and pg.locator('#disc-base-field').is_hidden() and pg.inner_text('#due-amt')==gross)
    pg.fill('#promo-val','10'); pg.wait_for_timeout(150); after=pg.inner_text('#due-amt'); print(gross,after,pg.inner_text('#disc-sum').replace('\n',' | '))
    chk('10% lowers the amount due', after!=gross and 'Promo (10%)' in pg.inner_text('#disc-sum'))
    pg.click('#promo-flat'); pg.fill('#promo-val','20'); pg.wait_for_timeout(150)
    chk('peso mode: P20 off', 'Promo (₱20)' in pg.inner_text('#disc-sum'), pg.inner_text('#disc-sum'))
    pg.fill('#promo-val','99999'); pg.wait_for_timeout(150); chk('too big: no discount, amount unchanged', pg.inner_text('#due-amt')==gross)
    pg.fill('#promo-val','20'); pg.fill('#disc-id','VOUCHER-7'); pg.screenshot(path=S+'/pr_pay.png')
    pg.click('#disc-senior'); pg.wait_for_timeout(150); chk('switching to senior brings base back', pg.locator('#disc-base-field').is_visible() and pg.locator('#promo-field').is_hidden())
    pg.click('#disc-promo'); pg.wait_for_timeout(150)
    pg.click('.pay .quick >> nth=0'); pg.click('.pay-end .btn.big'); pg.wait_for_selector('#sale-done-box')
    chk('done screen shows promo line', 'Promo' in pg.inner_text('#done-disc'), pg.inner_text('#done-disc'))
    pg.screenshot(path=S+'/pr_done.png'); pg.click('#sale-done'); pg.wait_for_timeout(300)
    s=pg.evaluate('''async()=>{const db=await import('./js/db.js'); const P=db.localParts(Date.now()); return (await db.getSales(P.date,P.date)).filter(x=>x.discId==='VOUCHER-7')[0]}''')
    chk('UI sale stored with peso promo', s and s['discType']=='promo' and s['discMode']=='flat' and s['discVal']==2000 and s['discC']==2000, str(s))
    chk('no errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
