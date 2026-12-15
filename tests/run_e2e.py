"""Runs every browser test in tests/e2e against the app served from this folder.

    pip install playwright && playwright install chromium
    python3 tests/run_e2e.py            # all tests
    python3 tests/run_e2e.py senior     # only tests whose name contains "senior"
    VERBOSE=1 python3 tests/run_e2e.py  # also print every check (PASS lines, timings)

A test passes when it exits 0 and prints no FAIL line. The server sends the same security headers as _headers,
so the strict CSP is tested too (a blocked script would show up as a failure).
"""
import functools, http.server, os, subprocess, sys, tempfile, threading, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def headers():
    text = open(os.path.join(ROOT, '_headers')).read().split('\n/sw.js')[0].splitlines()[1:]
    return [l.strip().split(': ', 1) for l in text if ': ' in l and not l.strip().startswith('Strict')]
HDR = headers()

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        for k, v in HDR: self.send_header(k, v)
        super().end_headers()
    def log_message(self, *a): pass
    def handle(self):
        try: super().handle()
        except (BrokenPipeError, ConnectionResetError): pass  # the browser closed a request early; not a problem

def main():
    want = sys.argv[1:]
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    shots = tempfile.mkdtemp(prefix='pares-shots-')
    env = {**os.environ, 'BASE': base, 'SHOTS': shots}
    names = sorted(f[:-3] for f in os.listdir(os.path.join(ROOT, 'tests', 'e2e')) if f.endswith('.py'))
    names = [n for n in names if not want or any(w in n for w in want)]
    bad = []
    for n in names:
        t = time.time()
        r = subprocess.run([sys.executable, os.path.join(ROOT, 'tests', 'e2e', n + '.py')], env=env, cwd=shots, capture_output=True, text=True, timeout=300)
        out = r.stdout + r.stderr
        passed = r.returncode == 0 and 'FAIL' not in out and 'Traceback' not in out
        print(('ok   ' if passed else 'FAIL ') + n + f'  ({time.time() - t:.0f}s)')
        if not passed:
            bad.append(n); print(out[-1500:])
        elif os.environ.get('VERBOSE'):
            print(out)
    print(f'\n{len(names) - len(bad)}/{len(names)} browser tests passed' + (f'; screenshots in {shots}' if os.environ.get('KEEP') else ''))
    sys.exit(1 if bad else 0)

main()
