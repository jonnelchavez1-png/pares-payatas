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
    import datetime
    # --- seed: yesterday (2 sales early in the day + one at 23:59), today (10 sales at noon), 1st of last month ---
    info=pg.evaluate("""async()=>{const db=await import('./js/db.js');return db.localParts(Date.now())}""")
    today=datetime.date.fromisoformat(info['date']); now_time=info['time']; yest=today-datetime.timedelta(days=1)
    first_prev=(today.replace(day=1)-datetime.timedelta(days=1)).replace(day=1)
    plan=[(yest.isoformat(),'00:00',10000),(yest.isoformat(),'00:00',10000),(yest.isoformat(),'23:59',77700),(first_prev.isoformat(),'12:00',40000)]
    plan+=[(today.isoformat(),'12:%02d'%i,3000) for i in range(10)]
    pg.evaluate("""async(plan)=>{const db=await import('./js/db.js');
      for(const [date,time,totalC] of plan){const [y,m,d]=date.split('-').map(Number);const [hh,mm]=time.split(':').map(Number);
        await db.saveSale({uid:crypto.randomUUID(),ts:new Date(y,m-1,d,hh,mm).getTime(),date,time,items:[{id:'a',name:'Pares',priceC:totalC,costC:1000,qty:1}],totalC,cashC:totalC});}}""",plan)
    pg.reload(); pg.wait_for_selector('.food'); pg.click('.tab[data-tab="dashboard"]')
    pg.wait_for_selector('#compare-card',timeout=10000)
    cut_ok = now_time < '23:59'
    chk('today card says it is against yesterday up to this time', 'ganitong oras' in pg.inner_text('#compare-card').lower() or 'this time' in pg.inner_text('#compare-card').lower(), pg.inner_text('#compare-card'))
    if cut_ok:
        chk('today 300 vs yesterday so far 200 = +50% (the 23:59 sale is not counted yet)', pg.inner_text('#cmp-pct').strip()=='+50%' and '200' in pg.inner_text('#cmp-prev'), pg.inner_text('#compare-card').replace('\n',' | '))
        chk('card is up-toned (green)', pg.get_attribute('#compare-card','data-tone')=='up')
    chk('peak hour card names 12 PM with 10 orders', '12–1 PM' in pg.inner_text('#peak-card') and '10' in pg.inner_text('#peak-card'), pg.inner_text('#peak-card').replace('\n',' | '))
    pg.screenshot(path=S+'/cmp_today.png')
    # yesterday: against the day before (no sales then)
    pg.click('#period-pick'); pg.click('#period-pick-menu [data-period="yesterday"]'); pg.wait_for_selector('#period-pick[data-period="yesterday"]'); pg.wait_for_selector('#compare-card',timeout=10000)
    chk('yesterday with nothing before it shows a dash, not a crash', pg.inner_text('#cmp-pct').strip()=='—', pg.inner_text('#compare-card'))
    # month
    pg.click('#period-pick'); pg.click('#period-pick-menu [data-period="month"]'); pg.wait_for_selector('#period-pick[data-period="month"]'); pg.wait_for_selector('#compare-card',timeout=10000)
    cur=30000+((20000+77700) if yest.month==today.month else 0)
    exp=round((cur-40000)/40000*100)
    chk('month: this month so far against the first days of last month', pg.inner_text('#cmp-pct').strip()==('%+d%%'%exp) and '400' in pg.inner_text('#cmp-prev'), f"{pg.inner_text('#compare-card')} expected {exp}")
    pg.click('#acc-graphs summary'); pg.wait_for_selector('#chart-hours')
    chk('month shows the by-hour graph for all days', pg.locator('#chart-hours .vcol').count()>=16)
    pg.screenshot(path=S+'/cmp_month.png')
    # all dates / custom: no card for all dates
    pg.click('#period-pick'); pg.click('#pick-date'); pg.wait_for_timeout(500)
    chk('no errors', not errs, str(errs))
print(sum(ok),'/',len(ok))
