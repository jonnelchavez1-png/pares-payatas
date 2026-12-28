import os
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
    r=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'); const out={};
      const P=db.localParts(Date.now()); const uid=()=>crypto.randomUUID();
      await db.saveMenuItem({id:'ta',name:'Tpares',priceC:6000,costC:3000,cat:'pares',stock:5});
      await db.saveMenuItem({id:'tb',name:'Tinumin',priceC:2000,costC:1000,cat:'inumin',stock:3});
      await db.saveMenuItem({id:'tc',name:'Tcombo',priceC:7000,cat:'pares',parts:[{id:'ta',qty:1},{id:'tb',qty:1}],stock:99,costC:123});
      const row=(await db.getMenu()).find(m=>m.id==='tc'); out.row={parts:row.parts,stock:row.stock,costC:row.costC};
      let e1='',e2='',e3='';
      try{await db.saveMenuItem({id:'td',name:'Tnest',priceC:100,cat:'pares',parts:[{id:'tc',qty:1},{id:'ta',qty:1}]})}catch(e){e1=e.message}
      try{await db.saveMenuItem({id:'ta',name:'Tpares',priceC:6000,cat:'pares',parts:[{id:'tb',qty:1},{id:'tb',qty:1}]})}catch(e){e2=e.message}   // ta is a part of tc
      try{await db.saveMenuItem({id:'te',name:'Tone',priceC:100,cat:'pares',parts:[{id:'ta',qty:1}]})}catch(e){e3=e.message}   // one piece only
      out.err=[e1,e2,e3];
      const line=(qty)=>({id:'tc',name:'Tcombo',priceC:7000,costC:4000,qty,parts:[{id:'ta',qty:1},{id:'tb',qty:1}]});
      const sell=(qty)=>db.saveSale({uid:uid(),ts:Date.now(),...P,items:[line(qty)],totalC:7000*qty,cashC:7000*qty,method:'cash'});
      const stock=async()=>{const m=await db.getMenu(); return [m.find(x=>x.id==='ta').stock,m.find(x=>x.id==='tb').stock]};
      const s1=await sell(2); out.after1=await stock();
      let over=''; try{await sell(2)}catch(e){over=e.message+':'+JSON.stringify(e.items)} out.over=over; out.afterOver=await stock();
      const s2=await sell(1); out.after2=await stock();    // tb is now 0
      // return 1 combo with restock, then void s1
      await db.returnItems({saleNo:s1.no,picks:[{id:'tc',qty:1}],reason:'t',restock:true,uid:uid()}); out.afterReturn=await stock();
      await db.voidSale({saleNo:s1.no,reason:'t',uid:uid()}).catch(e=>out.voidErr=e.message); out.voidRefused=out.voidErr; await db.voidSale({saleNo:s2.no,reason:'t',uid:uid()}); out.afterVoid=await stock(); await db.adjustStock({id:'tb',set:0});
      return out;}''')
    print(r)
    chk('combo row keeps parts, drops its own stock and cost', r['row']=={'parts':[{'id':'ta','qty':1},{'id':'tb','qty':1}],'stock':None,'costC':None}, str(r['row']))
    chk('nested combo / combo-part / single piece refused', r['err']==['BAD_PARTS','BAD_PARTS','BAD_PARTS'], str(r['err']))
    chk('selling 2 combos takes 2 of each part', r['after1']==[3,1], str(r['after1']))
    chk('selling more than the scarcest part allows is refused and changes nothing', r['over'].startswith('OUT_OF_STOCK') and r['afterOver']==[3,1], r['over']+str(r['afterOver']))
    chk('last combo takes the last part', r['after2']==[2,0], str(r['after2']))
    chk('return with restock gives parts back', r['afterReturn']==[3,1], str(r['afterReturn']))
    chk('a sale with returns cannot be voided; voiding another gives its parts back', r['voidRefused']=='HAS_RETURNS' and r['afterVoid']==[4,2], str(r['afterVoid'])+str(r.get('voidRefused')))
    # ---- UI: Sell shows combo with parts-based state; editor builds a combo
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_selector('.food[data-id="tc"]')
    st=pg.inner_text('.food[data-id="tc"]').replace('\n',' | '); print(st)
    chk('Sell shows the combo as sold out when a part is out', 'Tcombo' in st and pg.locator('.food[data-id="tc"].out').count()==1, st)
    pg.evaluate('''async()=>{const db=await import('./js/db.js'); await db.adjustStock({id:'tb',add:4}); await db.adjustStock({id:'ta',add:4});}''')
    pg.click('.tab[data-tab="foods"]') if pg.locator('.tab[data-tab="foods"]').count() else None
    pg.click('.tab[data-tab="sell"]'); pg.wait_for_timeout(300)
    chk('after restocking, the combo is sellable', pg.locator('.food[data-id="tc"]:not(.out)').count()==1)
    pg.locator('.food[data-id="tc"]').click(); pg.click('.checkbar #bar-pay'); pg.wait_for_selector('.pay-end .btn.big')
    pg.click('.pay .quick >> nth=0'); pg.click('.pay-end .btn.big'); pg.wait_for_selector('#sale-done-box'); pg.click('#sale-done'); pg.wait_for_timeout(300)
    sale=pg.evaluate('''async()=>{const db=await import('./js/db.js'); const P=db.localParts(Date.now()); const s=(await db.getSales(P.date,P.date)).find(x=>x.items[0].id==='tc'&&x.items[0].qty===1&&x.totalC===7000&&x.items[0].costC===4000); const m=await db.getMenu(); return {parts:s&&s.items[0].parts, cost:s&&s.items[0].costC, a:m.find(x=>x.id==='ta').stock, b:m.find(x=>x.id==='tb').stock}}''')
    chk('UI sale keeps parts and the cost that follows from them', sale['parts']==[{'id':'ta','qty':1},{'id':'tb','qty':1}] and sale['cost']==4000 and sale['a']-0>=0, str(sale))
    pg.evaluate("import('./js/menu.js').then(m=>m.openFoodEditor(null,()=>{}))"); pg.wait_for_selector('#m-combo')
    pg.fill('#m-name','Ui combo'); pg.fill('#m-price','80'); pg.check('#m-combo'); pg.wait_for_selector('#combo-box')
    chk('combo hides cost and stock fields', pg.locator('#cost-field').is_hidden() and pg.locator('#stock-wrap').is_hidden())
    pg.click('.part-row[data-part="ta"] [data-act="plus"]'); pg.click('.part-row[data-part="tb"] [data-act="plus"]'); pg.click('.part-row[data-part="tb"] [data-act="plus"]')
    ct=pg.inner_text('#combo-cost'); chk('editor shows the automatic cost 3000+2*1000 = 50', '50' in ct, ct)
    pg.screenshot(path=os.environ.get('SHOTS','/tmp')+'/combo_editor.png')
    pg.click('.sheet-body .btn.big.wide'); pg.wait_for_timeout(500)
    m=pg.evaluate('''async()=>{const db=await import('./js/db.js'); return (await db.getMenu()).find(x=>x.name==='Ui combo')}''')
    chk('editor saved the combo', m and m['parts']==[{'id':'ta','qty':1},{'id':'tb','qty':2}] and m['priceC']==8000, str(m))
    pg.evaluate("import('./js/menu.js').then(async m=>{const db=await import('./js/db.js'); m.openFoodEditor((await db.getMenu()).find(x=>x.name==='Tcombo'),()=>{})})"); pg.wait_for_selector('#m-combo')
    chk('editing a combo loads its parts', pg.locator('#m-combo').is_checked() and pg.locator('.part-row.on').count()==2)
    chk('no page errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
