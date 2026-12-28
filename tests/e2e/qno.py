import os
import subprocess,time
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/'); ok=[]
def chk(n,c,e=''): ok.append(c); print('PASS' if c else 'FAIL',n,e)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_context(viewport={'width':390,'height':844}).new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('#home',state='detached'); pg.wait_for_selector('.food')
    r=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'); const pr=await import('./js/print.js'); const menu=await db.getMenu(); const m=menu[0];
      const mk=(ts)=>({uid:crypto.randomUUID(),ts,...db.localParts(ts),items:[{id:m.id,name:m.name,priceC:m.priceC,costC:0,qty:1}],totalC:m.priceC,cashC:m.priceC,method:'cash'});
      const now=Date.now(), yest=now-86400000*2;
      const a=await db.saveSale(mk(now)), b=await db.saveSale(mk(now)), y=await db.saveSale(mk(yest)), c=await db.saveSale(mk(now));
      const kn=pr.kitchenNode({no:a.no,q:a.q,items:[{qty:1,name:'x'}],date:'d'}).textContent;
      const old=pr.kitchenNode({no:77,items:[{qty:1,name:'x'}],date:'d'}).textContent;
      return {q:[a.q,b.q,c.q],y:y.q,kn,old,nos:[a.no,b.no,y.no,c.no]};}''')
    print(r)
    chk('queue counts 1,2,3 same day', r['q']==[1,2,3]); chk('older day starts at 1', r['y']==1); chk('kitchen slip shows queue #', f"#{r['q'][0]}" in r['kn']); chk('old sale falls back to no', '#77' in r['old'])
    chk('receipt numbers still unique and rising', r['nos']==sorted(set(r['nos'])))
    chk('no errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
