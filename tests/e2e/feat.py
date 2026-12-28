import os
import zipfile, io, os, subprocess
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/'); ok=[]
def chk(n,c,e=''): ok.append(bool(c)); print('PASS' if c else 'FAIL',n,e)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':844},accept_downloads=True); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('#home',state='detached'); pg.wait_for_selector('.food')
    r=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'); const S=await import('./js/sales.js'); const menu=await db.getMenu(); const m=menu[0], m2=menu[1], m3=menu[2];
      const out={};
      await db.adjustStock({id:m.id,set:8}); out.a=S.foodState(await getM(m.id));   // 8 > 5 : ok
      await db.setLowAt(m.id,10); out.b=S.foodState(await getM(m.id));               // 8 <= 10 : low
      await db.setLowAt(m.id,0);  out.c=S.foodState(await getM(m.id));               // never low
      await db.setLowAt(m.id,10);
      // editing the food elsewhere must keep lowAt
      const cur=await getM(m.id); await db.saveMenuItem({id:cur.id,name:cur.name,priceC:cur.priceC+100,costC:cur.costC,hidden:false,cat:cur.cat});
      out.keep=(await getM(m.id)).lowAt;
      let bad=null; try{ await db.setLowAt(m.id,-3);}catch(e){bad=e.message} out.bad=bad;
      await db.setLowAt(m.id,null); out.reset=(await getM(m.id)).lowAt;
      await db.setLowAt(m.id,10);
      await db.adjustStock({id:m2.id,set:2}); await db.adjustStock({id:m3.id,set:0});
      const mk=(it,ts)=>({uid:crypto.randomUUID(),ts,...db.localParts(ts),items:[{id:it.id,name:it.name,priceC:it.priceC,costC:0,qty:1}],totalC:it.priceC,cashC:it.priceC,method:'cash'});
      await db.saveSale(mk(m2,Date.now())); await db.saveSale(mk(menu[3],Date.now()));
      return out; async function getM(id){return (await db.getMenu()).find(x=>x.id===id)} }''')
    print(r)
    chk('default threshold 5 (8 left = ok)', r['a']=='ok'); chk('own number 10 -> low', r['b']=='low'); chk('own number 0 -> never low', r['c']=='ok')
    chk('editing food keeps lowAt', r['keep']==10); chk('bad number rejected', r['bad']=='BAD_STOCK'); chk('reset to usual', r['reset'] is None)
    # stock sheet UI
    pg.click('.tab[data-tab="foods"]'); pg.wait_for_selector('.menu-row2'); pg.locator('.menu-row2').first.click(); pg.wait_for_selector('[data-act="stock"]'); pg.click('[data-act="stock"]')
    pg.wait_for_selector('#low-card'); pg.fill('#s-low','7'); pg.click('#s-low-go'); pg.wait_for_timeout(700)
    v=pg.evaluate("import('./js/db.js').then(async d=>(await d.getMenu())[0].lowAt)"); chk('stock sheet saves the number', v==7, v)
    # Reports Buod
    pg.click('.tab[data-tab="dashboard"]'); pg.wait_for_selector('.kgrid'); pg.wait_for_timeout(500)
    chk('best sellers card shown (not folded)', pg.locator('#best-sellers li').count()>=1 and pg.locator('#best-sellers').is_visible())
    chk('best sellers max 3', pg.locator('#best-sellers li').count()<=3)
    chk('running low card lists low/out foods', pg.locator('#stock-alert li').count()>=2, pg.locator('#stock-alert li').count())
    pg.screenshot(path='feat-buod.png')
    # month export
    with pg.expect_download() as dl: pg.click('#export-month')
    d=dl.value; path='feat.zip'; d.save_as(path)
    z=zipfile.ZipFile(path); names=sorted(z.namelist()); print(names, d.suggested_filename)
    chk('zip valid (CRC ok)', z.testzip() is None)
    chk('zip has 6 files', names==['bayad-sa-utang.csv','benta.csv','buod.csv','gastos.csv','may-utang-ngayon.csv','refund.csv'])
    bt=z.read('benta.csv').decode('utf-8'); chk('benta.csv has BOM + Order # column + rows', bt.startswith('﻿') and 'Order #' in bt.splitlines()[0] and len(bt.strip().splitlines())>=3, bt.splitlines()[0][-40:])
    chk('buod.csv has month', 'Buwan' in z.read('buod.csv').decode())
    chk('filename pares-payatas-YYYY-MM.zip', d.suggested_filename.startswith('pares-payatas-20') and d.suggested_filename.endswith('.zip'))
    chk('no errors', not errs, str(errs))
    pg.screenshot(path='feat-buod2.png', full_page=True)
print(sum(ok),'/',len(ok))
