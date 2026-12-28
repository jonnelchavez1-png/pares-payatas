# A busy shop: 3000 sales over 90 days. The report screens must still open quickly and the numbers must add up.
import os, time
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/'); ok=[]
def chk(n,c,e=''): ok.append(c); print('PASS' if c else 'FAIL',n,e)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':844}); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('.food')
    t=time.time()
    r=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'); const now=Date.now(); let total=0, n=0, seed=11; const rnd=()=>{seed=(seed*9301+49297)%233280;return seed/233280};
      for(let i=0;i<3000;i++){
        const ts=now-Math.floor(rnd()*90*86400000); const P=db.localParts(ts); const q=1+Math.floor(rnd()*3);
        const deliv=rnd()<.15; const items=[{id:'x'+(i%7),name:'Pares '+(i%7),priceC:6000+(i%7)*500,costC:3000,qty:q}]; const gross=items[0].priceC*q;
        const senior=!deliv&&rnd()<.1; const disc=senior?Math.round(gross*.2):0; const t=gross-disc;
        const o={uid:crypto.randomUUID(),ts,...P,items,totalC:t,cashC:t,method:deliv?'qr':'cash',orderType:deliv?'deliv':'dine'};
        if(deliv){o.platform='GrabFood';o.commBp=2000;o.via='GrabFood'} if(senior) o.discType='senior';
        try{await db.saveSale(o); total+=t; n++}catch(e){}
      }
      return {n,total};}''')
    seed_s=time.time()-t; print('seeded',r,f'{seed_s:.1f}s')
    chk('all 3000 sales saved', r['n']==3000, str(r['n']))
    pg.click('.tab[data-tab="dashboard"]'); t=time.time()
    pg.wait_for_selector('#delivery-card, .hl-grid', timeout=15000)
    # widest range: the report screens read every sale in the period
    st=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'); const stm=await import('./js/stats.js'); const t0=performance.now();
      const sales=await db.getSales('2000-01-01','2100-01-01'); const refunds=await db.getRefunds('2000-01-01','2100-01-01');
      const t1=performance.now(); const S=stm.computeStats({sales,refunds,payments:[],expenses:[],menu:[],owedNowC:0}); const t2=performance.now();
      return {read:Math.round(t1-t0), calc:Math.round(t2-t1), sales:S.salesC, sum:sales.reduce((a,s)=>a+s.totalC,0), count:S.count, comm:S.commissionC, disc:S.discountC}}''')
    print(st)
    chk('reading 3000 sales is fast (< 2s)', st['read']<2000, str(st['read'])+'ms')
    chk('computing the report is fast (< 500ms)', st['calc']<500, str(st['calc'])+'ms')
    chk('report total equals the sum of every sale', st['sales']==st['sum'] and st['count']==3000, f"{st['sales']} vs {st['sum']}")
    chk('commission and discount are counted', st['comm']>0 and st['disc']>0)
    for tab in ('dashboard','records'):
        pass
    t=time.time(); pg.click('.report-switch a[data-view="records"]') if pg.locator('.report-switch a[data-view="records"]').count() else None
    pg.wait_for_timeout(800)
    chk('screen still responds after the load', pg.locator('.tab[data-tab="sell"]').is_visible())
    chk('no page errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
