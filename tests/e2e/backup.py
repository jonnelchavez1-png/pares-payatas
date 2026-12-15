import os
from playwright.sync_api import sync_playwright
U=os.environ.get('BASE','http://localhost:8801/'); ok=[]
def chk(n,c,e=''): ok.append(c); print('PASS' if c else 'FAIL',n,e)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_context().new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_selector('#sign-in')
    r=pg.evaluate('''async()=>{
      const db=await import('./js/db.js'), bk=await import('./js/backup.js'), nav=await import('./js/sellnav.js');
      await nav.setTablesFlag(true);
      const {stores,meta}=await db.exportAll(); const file=bk.makeBackup({stores,meta,version:bk.APP_VERSION});
      const parsed=bk.checkBackup(JSON.stringify(file));
      const empty=(d)=>JSON.stringify(bk.makeBackup({stores:{sales:[],menu:[],expenses:[],customers:[],payments:[],refunds:[],orders:[],cash:[]},meta:{delivery:d},version:'x'}));
      const good=bk.checkBackup(empty([{name:'Grab',bp:2000},{name:'grab',bp:5},{name:'  Panda ',bp:99999},{bad:1}]));
      const bad=bk.checkBackup(empty('junk'));
      let junk=null; try{ junk=bk.checkBackup('{not json'); }catch(e){ junk={threw:true}; }
      return {tables:parsed.ok?parsed.meta.useTables:null, good:good.meta.delivery, bad:bad.meta.delivery, saved:bk.SAVED_META.includes('delivery')&&bk.SAVED_META.includes('useTables'), junkOk: junk && (junk.ok===false || junk.threw===true)}}''')
    chk('Mesa setting survives a backup round-trip', r['tables'] is True, str(r['tables']))
    chk('damaged delivery list is cleaned', r['good']==[{'name':'Grab','bp':2000},{'name':'Panda','bp':0}], str(r['good']))
    chk('junk delivery value falls back to the usual apps', len(r['bad'])>=1 and all('name' in x and 'bp' in x for x in r['bad']), str(r['bad']))
    chk('delivery + Mesa settings are in the saved list', r['saved'])
    chk('broken backup file is refused', r['junkOk'])
    chk('no page errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
