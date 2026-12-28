import os
import subprocess,time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-I','srv.py'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
U=os.environ.get('BASE','http://localhost:8801/')
r=[]
try:
  with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':844}); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad'); pg.wait_for_timeout(300)
    for _ in range(2):
        for d in '1357': pg.keyboard.press(d)
        pg.wait_for_timeout(700)
    pg.wait_for_selector('.code-box'); r.append(('recovery shown', pg.locator('#login-back').is_hidden()))
    pg.click('.recovery-page .btn.big'); pg.click('#mode-skip'); pg.wait_for_selector('#mode-pick',state='detached'); pg.wait_for_selector('#home',state='detached'); r.append(('in app after Naisulat', pg.locator('#home').count()==0))
    pg.evaluate("sessionStorage.clear()"); pg.reload(); pg.wait_for_selector('#sign-in'); pg.click('#sign-in'); pg.wait_for_selector('#login-box .keypad')
    for d in '1111': pg.keyboard.press(d)
    pg.wait_for_timeout(700); r.append(('wrong pin stays', pg.locator('#home').count()==1 and 'Maling' in pg.inner_text('#login-box')))
    for d in '1357': pg.keyboard.press(d)
    pg.wait_for_selector('#home',state='detached'); r.append(('right pin enters', True)); r.append(('no errors', not errs))
    b.close()
finally: srv.kill()
for k,v in r: print('PASS' if v else 'FAIL',k)
