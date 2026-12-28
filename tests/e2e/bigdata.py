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
    import time
    N=18000
    t0=time.time()
    r=pg.evaluate("""async(N)=>{
      const db=await import('./js/db.js'); const d=await db.openDb();
      let seed=7; const rnd=()=>{seed=(seed*9301+49297)%233280;return seed/233280};
      const DAYS=730, now=Date.now(), per=Math.ceil(N/DAYS); let no=1000, n=0, oldest='9999';
      for(let day=DAYS;day>=1;day--){
        const tx=d.transaction('sales','readwrite'); const st=tx.objectStore('sales');
        for(let k=0;k<per&&n<N;k++){
          const ts=now-day*86400000+(k%12)*3600000; const P=db.localParts(ts); if(P.date<oldest) oldest=P.date;
          const i=Math.floor(rnd()*8); const items=[{id:'f'+i,name:'Pares '+i,priceC:6000+i*500,costC:3000,qty:1+Math.floor(rnd()*2)}];
          const totalC=items[0].priceC*items[0].qty; no++; n++;
          st.add({uid:'u'+no,ts,date:P.date,time:P.time,items,totalC,cashC:totalC,changeC:0,paidC:totalC,balanceC:0,customer:null,ckey:null,payments:[],method:'cash',via:'',payC0:totalC,returns:[],returnedC:0,refundedC:0,orderType:'dine',tag:'',unpaid:0,status:'ok',no,q:k+1});
        }
        await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});
      }
      await db.setMeta('saleCounter',no);
      return {n,oldest,last:no};}""",N)
    print('seeded',r,round(time.time()-t0,1),'s')
    chk('two years of sales are in', r['n']==N)
    fd=pg.evaluate("async()=>{const db=await import('./js/db.js');const t=performance.now();const f=await db.firstDate();return {f,ms:performance.now()-t}}")
    chk('the oldest date is found without reading every sale (fast)', fd['f']==r['oldest'] and fd['ms']<300, str(fd))
    pg.reload(); pg.wait_for_selector('.food'); pg.click('.tab[data-tab="dashboard"]'); pg.wait_for_selector('.kgrid')
    pg.click('#period-pick'); pg.click('#period-pick-menu [data-period="year"]'); pg.wait_for_selector('#period-pick[data-period="year"]'); pg.wait_for_selector('.kgrid')
    t=time.time(); pg.click('.report-switch a >> nth=1'); pg.wait_for_selector('.sale-list')
    el=time.time()-t
    chk('Benta list for the year opens fast (< 8 s) even with thousands of sales', el<8, f'{el:.1f}s')
    chk('only 100 rows are drawn at first', pg.locator('.sale-row').count()==100, str(pg.locator('.sale-row').count()))
    chk('the "more" button is there', pg.locator('#more-rows').is_visible())
    pg.click('#more-rows'); pg.wait_for_timeout(200)
    chk('one tap adds 100 more', pg.locator('.sale-row').count()==200)
    total=int(''.join(c for c in pg.inner_text('#list-count') if c.isdigit()) or 0)
    for _ in range(total//100+1):
        if pg.locator('#more-rows').is_visible(): pg.click('#more-rows')
    chk('tapping on shows every sale and then the button goes away', pg.locator('.sale-row').count()==total and pg.locator('#more-rows').is_hidden(), f"{pg.locator('.sale-row').count()} of {total}")
    pg.screenshot(path=S+'/big_records.png')
    # backup and restore of everything
    b=pg.evaluate("""async()=>{const db=await import('./js/db.js');const bk=await import('./js/backup.js');
      const before=await db.countSales(); const a=await db.exportAll(); const text=JSON.stringify(bk.makeBackup({stores:a.stores,meta:a.meta,version:'t'}));
      const c=bk.checkBackup(text); const t=performance.now(); await db.importAll({stores:c.stores,meta:c.meta}); const ms=performance.now()-t;
      const after=await db.countSales(); const f=await db.firstDate();
      const s=await db.saveSale({uid:'after-restore',ts:Date.now(),...db.localParts(Date.now()),items:[{id:'z',name:'Z',priceC:5000,costC:1000,qty:1}],totalC:5000,cashC:5000});
      return {before,after,ok:c.ok,ms:Math.round(ms),f,no:s.no,mb:Math.round(text.length/1e5)/10}}""")
    print(b)
    chk('backup is accepted and restores every sale', b['ok'] and b['before']==b['after']==N, str(b))
    chk('the first date is the same after the restore', b['f']==r['oldest'])
    chk('the next sale number continues after the biggest one', b['no']==r['last']+1, str(b['no']))
    chk('restore of this size takes under 30 s', b['ms']<30000, str(b['ms']))
    chk('no page errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
