// Checks on the files themselves: nothing forgotten in the offline list, no missing words in a language, CSP-safe HTML.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { FIL } from '../../js/text.js';
import { EN } from '../../js/text-en.js';
import { TAGLISH } from '../../js/text-taglish.js';

const root = new URL('../../', import.meta.url).pathname;
const read = (f) => readFileSync(root + f, 'utf8');
const jsFiles = readdirSync(root + 'js').filter((f) => f.endsWith('.js'));

test('every JavaScript file parses', () => {
  for (const f of jsFiles.concat(['../sw.js'])) execFileSync(process.execPath, ['--check', root + 'js/' + f]);
});

test('the offline list (SHELL in sw.js) has every js file and only files that exist', () => {
  const sw = read('sw.js');
  const shell = sw.slice(sw.indexOf('const SHELL = ['), sw.indexOf('];', sw.indexOf('const SHELL = [')));
  const listed = [...shell.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const f of jsFiles) assert.ok(listed.includes('js/' + f), `${f} is missing from SHELL in sw.js`);
  for (const f of listed) if (f !== './') assert.ok(existsSync(root + f), `SHELL lists ${f} but the file does not exist`);
  assert.match(sw, /const VERSION = 'pares-payatas-\d+\.\d+\.\d+'/);
});

test('the version is the same in sw.js, backup.js and the README', () => {
  const sw = read('sw.js').match(/pares-payatas-(\d+\.\d+\.\d+)/)[1];
  const bk = read('js/backup.js').match(/APP_VERSION = '([^']+)'/)[1];
  assert.equal(bk, sw, 'APP_VERSION in backup.js must match VERSION in sw.js');
  assert.ok(read('README.md').includes('## ' + sw), `README has no "## ${sw}" section`);
});

// every text key must exist in English too, so no screen falls back to another language by accident
function paths(o, prefix = '', out = []) {
  for (const [k, v] of Object.entries(o)) {
    const p = prefix + k;
    if (v && typeof v === 'object' && !Array.isArray(v)) paths(v, p + '.', out); else out.push(p);
  }
  return out;
}
test('English has every key that the Filipino text has (and no extra ones)', () => {
  const fil = new Set(paths(FIL)); const en = new Set(paths(EN));
  const missing = [...fil].filter((k) => !en.has(k)); const extra = [...en].filter((k) => !fil.has(k));
  assert.deepEqual(missing, [], 'missing in text-en.js: ' + missing.join(', '));
  assert.deepEqual(extra, [], 'only in text-en.js: ' + extra.join(', '));
});
test('Taglish only overrides keys that exist', () => {
  const fil = new Set(paths(FIL)); const extra = paths(TAGLISH).filter((k) => !fil.has(k));
  assert.deepEqual(extra, [], 'only in text-taglish.js: ' + extra.join(', '));
});

test('index.html is CSP-safe: no inline script, no inline handlers, no inline style blocks', () => {
  const html = read('index.html');
  assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/i.test(html), 'inline <script>');
  assert.ok(!/\son[a-z]+\s*=/i.test(html), 'inline event handler');
  assert.ok(!/<style[\s>]/i.test(html), 'inline <style>');
});

test('the manifest points to icons that exist', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  for (const i of m.icons) assert.ok(existsSync(root + i.src), i.src);
  assert.ok(m.name && m.start_url && m.display);
});

test('the CSP header is strict', () => {
  const h = read('_headers');
  assert.match(h, /script-src 'self'(;|\s)/);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(h.split('\n/sw.js')[0]), 'unsafe-* in CSP');
});
