// The screens' side of Backup / Restore / Reset all. The rules (what a good file is, when a backup is due) live in backup.js.
import { h, toast, openSheet, closeTopSheet, confirmSheet } from './ui.js';
import { exportAll, importAll, resetAll, getMeta, setMeta, localParts } from './db.js';
import { makeBackup, checkBackup, backupFileName, APP_VERSION, ENC_ITER, newSalt, saltToText, saltFromText, deriveBackupKey, lockBackupText, unlockBackupText, lockedInfo } from './backup.js';
import { requirePin } from './pin.js';
import { T } from './text.js';

export const FLASH_KEY = 'grace-paresan.flash'; // a message to show after the page reloads

export const niceStamp = (ts) => new Date(ts).toLocaleDateString(T.locale, { year: 'numeric', month: 'short', day: 'numeric' });
const told = () => window.dispatchEvent(new Event('gp-backup'));

// ----- Backup Password: every backup file is locked with it (AES-256), so it is safe to send anywhere.
// The browser keeps a key made from the password that can lock new files but can never be read back out.
// Restoring on a new phone needs the password typed in. Nobody can recover a lost password.
const KEY_META = 'backupKey'; // { key (CryptoKey), salt (text), iter }

export async function hasBackupPassword() {
  try { const r = await getMeta(KEY_META); return !!(r && r.key && r.salt); } catch { return false; }
}

function passwordSheet({ title, message, confirm = false }) {
  const P = T.backup.pw;
  return new Promise((resolve) => {
    let answer = null;
    const field = (id, label, mode) => h('input', { class: 'text-input', id, type: 'password', autocomplete: mode, 'aria-label': label, placeholder: label, enterkeyhint: 'done' });
    const one = field('pw-one', P.label, confirm ? 'new-password' : 'current-password');
    const two = confirm ? field('pw-two', P.again, 'new-password') : null;
    const err = h('p', { class: 'note', id: 'pw-error', role: 'alert', hidden: true });
    const fail = (m) => { err.textContent = m; err.hidden = false; };
    const submit = () => {
      if (confirm) {
        if (one.value.length < 6) return fail(P.short);
        if (one.value !== two.value) return fail(P.mismatch);
      } else if (!one.value) return fail(P.empty);
      answer = one.value;
      closeTopSheet();
    };
    for (const el of [one, two]) if (el) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    openSheet(
      h('div', { class: 'sheet-body stack' },
        h('h2', null, title), h('p', null, message), one, two, err,
        h('div', { class: 'row end' },
          h('button', { class: 'btn secondary big', type: 'button', id: 'pw-cancel', onclick: () => closeTopSheet() }, P.cancel),
          h('button', { class: 'btn big', type: 'button', id: 'pw-ok', onclick: submit }, confirm ? P.save : P.open))),
      { label: title, onClose: () => resolve(answer) });
    setTimeout(() => { try { one.focus(); } catch { /* fine */ } }, 80);
  });
}

// Makes (or replaces) the Backup Password. Needs the owner's PIN. Returns the saved record, or null if cancelled.
export async function setBackupPassword({ change = false } = {}) {
  const P = T.backup.pw;
  if (!(await requirePin())) return null;
  const pw = await passwordSheet({ title: change ? P.changeTitle : P.title, message: change ? P.changeWarn : P.warn, confirm: true });
  if (!pw) return null;
  const salt = newSalt();
  const rec = { key: await deriveBackupKey(pw, salt), salt: saltToText(salt), iter: ENC_ITER };
  await setMeta(KEY_META, rec);
  told();
  toast(P.saved, 'ok');
  return rec;
}

async function savedKey() {
  try { const r = await getMeta(KEY_META); if (r && r.key && r.salt) return r; } catch { /* no password */ }
  return null;
}

// The password is OPTIONAL (Setting). With one, the file is locked; without one, it is plain text, so send it only to a private chat or your own Drive.
export async function makeBackupFile() {
  const rec = await savedKey();
  const { stores, meta } = await exportAll();
  const text = JSON.stringify(makeBackup({ stores, meta, version: APP_VERSION }));
  if (!checkBackup(text).ok) throw new Error('BACKUP_UNREADABLE'); // never hand over a file that Restore would refuse
  const body = rec ? await lockBackupText(text, rec.key, saltFromText(rec.salt), rec.iter) : text;
  const now = localParts(Date.now());
  return new File([body], backupFileName(`${now.date}-${now.time.replace(':', '')}`), { type: 'text/plain' });
}
const backupFile = makeBackupFile;

export async function saved(message) {
  await setMeta('lastBackup', Date.now());
  told();
  toast(message, 'ok');
  return true;
}

// quiet = just save the file (used when several files go out together)
export function download(file, quiet = false) {
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return quiet ? Promise.resolve(true) : saved(T.backup.done);
}

export async function downloadBackup() {
  try { return await download(await backupFile()); } catch { toast(T.backup.failed, 'bad'); return false; }
}

export const canShareBackup = () => {
  try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] })); } catch { return false; }
};

// One tap: opens the phone's share list (Messenger, Drive, email). Where that is not possible, the file is downloaded.
// Resolves true only when the file left the app.
export async function shareBackup() {
  let file;
  try { file = await backupFile(); } catch { toast(T.backup.failed, 'bad'); return false; }
  if (!canShareBackup()) return download(file);
  try {
    await navigator.share({ files: [file], title: file.name });
    return await saved(T.share.sent);
  } catch (e) {
    if (e && e.name === 'AbortError') { toast(T.share.cancelled, 'bad'); return false; } // closed the list: not backed up
    return download(file);
  }
}

// A question with 2 buttons and one extra button that does something and leaves the question open.
function ask({ title, message, yes, no, danger, extra }) {
  return new Promise((resolve) => {
    let answer = false;
    const done = (v) => { answer = v; closeTopSheet(); };
    openSheet(
      h('div', { class: 'sheet-body stack' },
        h('h2', null, title), h('p', null, message),
        extra ? h('button', { class: 'btn secondary wide', type: 'button', id: 'ask-extra', onclick: extra.run }, extra.label) : null,
        h('div', { class: 'row end' },
          h('button', { class: 'btn secondary big', type: 'button', id: 'ask-no', onclick: () => done(false) }, no),
          h('button', { class: 'btn big' + (danger ? ' danger' : ''), type: 'button', id: 'ask-yes', onclick: () => done(true) }, yes))),
      { label: title, onClose: () => resolve(answer) });
  });
}

function reloadWith(message) {
  try { sessionStorage.setItem(FLASH_KEY, message); localStorage.removeItem('grace-paresan.draft'); localStorage.removeItem('grace-paresan.unsent'); } catch { /* fine */ }
  location.hash = '#/sell';
  location.reload();
}

export async function restoreFlow(file) {
  let text = '';
  try { text = await file.text(); } catch { /* handled below */ }
  let opened = null; // a locked file that was opened: its key is kept so the next backups use the same password
  if (lockedInfo(text)) {
    for (;;) {
      const pw = await passwordSheet({ title: T.backup.pw.askTitle, message: T.backup.pw.askText });
      if (!pw) return;
      const r = await unlockBackupText(text, pw);
      if (r.ok) { opened = r; text = r.text; break; }
      toast(T.backup.pw.wrong, 'bad');
    }
  }
  const chk = checkBackup(text);
  if (!chk.ok) { toast(T.backup.badFile, 'bad'); return; } // nothing was touched
  const yes = await ask({
    title: T.backup.restoreTitle,
    message: T.backup.restoreMsg(chk.counts.sales, chk.counts.menu, chk.counts.expenses, chk.exportedAt ? niceStamp(chk.exportedAt) : T.backup.unknownDate),
    yes: T.backup.restoreYes, no: T.backup.restoreNo, danger: true,
    extra: { label: T.backup.saveFirst, run: () => shareBackup() },
  });
  if (!yes) return;
  try { await importAll(chk); } catch { toast(T.backup.badFile, 'bad'); return; } // one transaction: a failure changes nothing
  if (opened) { try { await setMeta(KEY_META, { key: opened.key, salt: saltToText(opened.salt), iter: opened.iter }); } catch { /* the next backup asks for a new password */ } }
  reloadWith(T.backup.restored);
}

export async function resetFlow() {
  if (!(await requirePin())) return;
  const go = await ask({
    title: T.backup.resetTitle, message: T.backup.resetMsg, yes: T.backup.resetYes, no: T.backup.resetNo, danger: true,
    extra: { label: T.backup.resetBackupFirst, run: () => shareBackup() },
  });
  if (!go) return;
  if (!(await confirmSheet({ title: T.backup.resetSureTitle, message: T.backup.resetSureMsg, yes: T.backup.resetSureYes, no: T.backup.resetNo, danger: true }))) return;
  try { await resetAll(); } catch { toast(T.backup.failed, 'bad'); return; }
  reloadWith(T.backup.resetDone);
}

export async function backupTimes() {
  return { lastBackup: await getMeta('lastBackup'), installedAt: await getMeta('installedAt') };
}
