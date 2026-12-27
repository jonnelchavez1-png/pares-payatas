// SETTING: locked with a 4-digit PIN. Inside: Menu at Puhunan, PIN, install the app, see how data is stored.
// Also: Backup / Restore / Reset all, and printer settings.
import { tablesOn, setTablesFlag, tableCount, setTableCount, noTables, deliveryList, setDeliveryList, cashierList, setCashiers, serviceBp, setServiceBp } from './sellnav.js';
import { MAX_PLATFORMS, MAX_CASHIERS, MAX_TABLES, DEFAULT_TABLES, cleanCashiers, MAX_SERVICE_BP, pctToBp, bpToPct, cleanPlatform } from './sales.js';
import { h, toast, confirmSheet, hintify, selectBox } from './ui.js';
import { countSales, getMeta, setMeta } from './db.js';
import { cleanGoalC } from './plan.js';
import { parseMoney } from './money.js';
import { runPinFlow, isUnlocked, onLock, lockNow, changePinFlow, newCodeFlow, counterMode, setCounterMode } from './pin.js';
import { bioSupported, bioSaved, bioEnroll, bioForget } from './bio.js';
import { lookPanel, getTheme, getTextSize } from './look.js';
import { canInstall, isInstalled, isIos, promptInstall } from './install.js';
import { icon } from './icons.js';
import { APP_VERSION, backupDue } from './backup.js';
import { sendDayReport, canShareFiles } from './dayreport.js';
import { downloadBackup, restoreFlow, resetFlow, backupTimes, niceStamp, hasBackupPassword, setBackupPassword } from './backupflow.js';
import { signOut } from './home.js';
import { getQr, saveQr, clearQr, pictureToQr } from './qr.js';
import { printerCard } from './printer-card.js';
import { T, getLang, setLang, LANGS } from './text.js';

export { APP_VERSION };

let stopListening = null;
const openSec = {}; // which sections are open (kept while the page redraws)

export async function renderSettings(root) {
  if (stopListening) { stopListening(); stopListening = null; }
  if (!isUnlocked()) {
    // Locked: show the PIN page right inside this tab. When it is right, the real Setting screen replaces it.
    const box = h('section', { class: 'page lock-page' });
    root.replaceChildren(box);
    await runPinFlow(box, { onDone: () => { if (box.isConnected) renderSettings(root); } });
    return;
  }
  stopListening = onLock(() => { if (root.isConnected && document.querySelector('.tab.on[data-tab="settings"]')) renderSettings(root); });
  const count = await countSales();
  const persisted = await getMeta('persisted');
  const S = T.settings;

  const check = h('button', { class: 'btn secondary big wide', type: 'button', id: 'check-update', onclick: async () => {
    const N = T.notify;
    check.disabled = true;
    check.textContent = N.checking;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg.update();
      toast(reg.installing || reg.waiting ? N.found : N.latest, 'ok');
    } catch { toast(N.checkFail, 'bad'); }
    check.disabled = false;
    check.textContent = N.check;
  } }, T.notify.check);
  const installBox = (() => {
    if (isInstalled()) return h('p', null, S.installed);
    return h('div', { class: 'stack' },
      h('p', null, S.installText),
      h('button', { class: 'btn big wide', type: 'button', onclick: async () => {
        if (canInstall()) {
          const r = await promptInstall();
          if (r === 'accepted') toast(S.installing, 'ok');
        } else {
          toast(isIos() ? S.ios : S.manual);
        }
      } }, S.installBtn),
      h('p', { class: 'muted small' }, S.manual));
  })();
  const installCard = h('div', { class: 'stack' }, installBox, h('p', { class: 'app-version' }, T.notify.version(APP_VERSION)), check);

  // ----- backup, restore -----
  const times = await backupTimes();
  const due = backupDue(times);
  const hasPw = await hasBackupPassword();
  const fileIn = h('input', { type: 'file', id: 'restore-file', accept: '.txt,.json,text/plain,application/json', hidden: true,
    onchange: async () => { const f = fileIn.files && fileIn.files[0]; fileIn.value = ''; if (f) await restoreFlow(f); } });
  const backupCard = h('div', { class: 'card stack', id: 'backup-card' },
    h('h2', null, T.backup.title),
    h('p', null, T.backup.text),
    h('p', { class: 'last-backup', id: 'last-backup' }, times.lastBackup ? T.backup.last(niceStamp(times.lastBackup)) : T.backup.never),
    due ? h('p', { class: 'note', role: 'status' }, T.backup.due) : null,
    h('button', { class: 'btn big wide', type: 'button', id: 'backup-now', onclick: async () => { await sendDayReport(); if (root.isConnected) renderSettings(root); } }, icon('download', 22), canShareFiles() ? T.daily.send : T.daily.download),
    h('button', { class: 'btn secondary wide', type: 'button', id: 'backup-download', onclick: async () => { await downloadBackup(); if (root.isConnected) renderSettings(root); } }, T.daily.backupOnly),
    h('p', { class: 'muted small' }, T.daily.hint),
    h('p', { class: 'lock-note', id: 'backup-lock' }, icon('lock', 18), hasPw ? T.backup.pw.on : T.backup.pw.off),
    h('button', { class: 'btn secondary wide', type: 'button', id: 'pw-change', onclick: async () => { await setBackupPassword({ change: hasPw }); if (root.isConnected) renderSettings(root); } }, hasPw ? T.backup.pw.change : T.backup.pw.make),
    h('button', { class: 'btn secondary wide', type: 'button', id: 'restore-btn', onclick: () => fileIn.click() }, T.backup.restore),
    fileIn);

  const printer = await printerCard();

  // ----- payment QR -----
  const Q = T.qr;
  let savedQr = await getQr();
  let draftImg = null;                       // a picture just chosen, not saved yet
  const qrPreview = h('div', { class: 'qr-preview', id: 'qr-preview' });
  const qrLabelIn = h('input', { class: 'text-input', id: 'q-label', type: 'text', maxlength: '30', placeholder: Q.labelPlaceholder, value: savedQr ? savedQr.label : '', oninput: paintQr });
  const qrFile = h('input', { type: 'file', id: 'q-file', accept: 'image/*', hidden: true,
    onchange: async () => {
      const f = qrFile.files && qrFile.files[0]; qrFile.value = '';
      if (!f) return;
      try { draftImg = await pictureToQr(f); paintQr(); } catch { toast(Q.badFile, 'bad'); }
    } });
  const qrPick = h('button', { class: 'btn secondary wide', type: 'button', id: 'q-pick', onclick: () => qrFile.click() });
  const qrSave = h('button', { class: 'btn wide', type: 'button', id: 'q-save', onclick: async () => {
    const img = draftImg || (savedQr && savedQr.img);
    if (!img) return;
    try { await saveQr({ label: qrLabelIn.value, img }); } catch { toast(T.sell.saveFail, 'bad'); return; }
    savedQr = await getQr(); draftImg = null; paintQr(); toast(Q.saved, 'ok');
  } }, Q.save);
  const qrRemove = h('button', { class: 'btn secondary wide danger-text', type: 'button', id: 'q-remove', onclick: async () => {
    if (!(await confirmSheet({ title: Q.removeTitle, message: Q.removeMsg, yes: Q.removeYes, no: Q.removeNo, danger: true }))) return;
    await clearQr(); savedQr = null; draftImg = null; qrLabelIn.value = ''; paintQr(); toast(Q.removed, 'ok');
  } }, Q.remove);
  function paintQr() {
    const shown = draftImg || (savedQr && savedQr.img);
    qrPreview.replaceChildren(shown ? h('img', { class: 'qr-img', src: shown, alt: T.pay.qrAlt }) : h('p', { class: 'muted' }, Q.none));
    qrPick.textContent = shown ? Q.replace : Q.pick;
    const changed = !!draftImg || (savedQr && qrLabelIn.value.trim() !== savedQr.label);
    qrSave.hidden = !shown || !changed;
    qrRemove.hidden = !savedQr;
  }
  const qrCard = h('div', { class: 'card stack', id: 'qr-card' },
    h('h2', null, Q.title),
    h('p', null, Q.text),
    qrPreview,
    h('label', { class: 'field' }, h('span', { class: 'label' }, Q.labelLabel), qrLabelIn),
    qrPick, qrSave, qrRemove, qrFile,
    h('p', { class: 'muted small' }, Q.note));
  paintQr();

  const langCard = h('div', { class: 'card stack' },
    h('h2', null, S.langTitle),
    h('p', null, S.langText),
    h('div', { class: 'row wrap', role: 'group', 'aria-label': S.langTitle }, LANGS.map((l) =>
      h('button', { class: 'chip' + (getLang() === l ? ' on' : ''), type: 'button', 'data-lang': l, 'aria-pressed': String(getLang() === l),
        onclick: () => { if (getLang() !== l) { setLang(l); location.reload(); } } }, S.langNames[l]))));

  // One list of sections. Tap a title to open it. Backup and Printer come first because they matter most.
  const ROW = S.rows;
  const GR = S.groups;
  const group = (title, ...rows) => [title ? h('h2', { class: 'set-title' }, title) : null, h('div', { class: 'set-group' }, rows)];
  const bodyOf = (card) => { const t = card.querySelector(':scope > h2'); if (t) t.remove(); card.classList.remove('card'); return card; };
  function section(id, ic, title, right, body, open = false) {
    const d = h('details', { class: 'acc set-sec', id: 'sec-' + id },
      h('summary', { class: 'acc-sum' }, h('span', { class: 'set-ic' }, icon(ic, 22)), h('span', { class: 'acc-title' }, title), right ? h('span', { class: 'acc-right' }, right) : null, icon('chevron', 20)),
      h('div', { class: 'acc-body' }, hintify(body)));
    d.open = openSec[id] != null ? openSec[id] : open;
    d.addEventListener('toggle', () => { openSec[id] = d.open; });
    return d;
  }
  // ----- Kahera mode and fingerprint -----
  const SC = T.secure;
  const counterIn = h('input', { type: 'checkbox', id: 'counter-mode', checked: counterMode(), onchange: async () => {
    try { await setCounterMode(counterIn.checked); } catch { counterIn.checked = !counterIn.checked; toast(T.sell.saveFail, 'bad'); return; }
    toast(counterIn.checked ? SC.counterOn : SC.counterOff, 'ok');
    const right = root.querySelector('#sec-pin .acc-right');
    if (right) right.textContent = counterIn.checked ? SC.counterTag : '';
  } });
  const bioBox = h('div', { class: 'stack', id: 'bio-settings' });
  const paintBio = async () => {
    const [can, saved] = await Promise.all([bioSupported(), bioSaved()]);
    bioBox.replaceChildren(h('h3', null, SC.bioTitle), h('p', { class: 'muted small', id: 'bio-text' }, can ? SC.bioHint : SC.bioNo),
      can ? h('button', { class: 'btn secondary', type: 'button', id: 'bio-toggle', onclick: async () => {
        if (saved) { await bioForget(); toast(SC.bioOff, 'ok'); } else if (await bioEnroll(T.appName)) toast(SC.bioOn, 'ok'); else toast(SC.bioFail, 'bad');
        await paintBio();
      } }, icon('finger', 20), saved ? SC.bioDisable : SC.bioEnable) : '');
  };
  paintBio().catch(() => {});
  const pinCard = h('div', { class: 'stack' },
    h('label', { class: 'check-row' }, counterIn, h('span', null, SC.counterLabel)),
    h('p', { class: 'muted small', id: 'counter-hint' }, SC.counterHint),
    bioBox,
    h('p', null, S.pinText),
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn secondary', type: 'button', id: 'change-pin', onclick: () => changePinFlow() }, S.changePin),
      h('button', { class: 'btn secondary', type: 'button', id: 'new-code', onclick: () => newCodeFlow() }, S.newCode)),
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn secondary', type: 'button', id: 'lock-now', onclick: () => lockNow() }, S.lockNow),
      h('button', { class: 'btn', type: 'button', id: 'sign-out', onclick: () => { signOut().then(() => { location.hash = '#/sell'; location.reload(); }); } }, S.signOut)));
  // How the customer pays: before eating, or after (with numbered tables or without).
  const sellMode = () => (!tablesOn() ? 'first' : noTables() ? 'notables' : 'tables');
  const modeText = () => S.mode[sellMode()].short;
  const modeIn = h('select', { class: 'text-input', id: 'sell-mode' }, ['first', 'tables', 'notables'].map((m) => h('option', { value: m, selected: m === sellMode() }, S.mode[m].label)));
  const countIn = h('select', { class: 'text-input num', id: 'table-count' }, Array.from({ length: MAX_TABLES }, (_, i) => h('option', { value: String(i + 1), selected: i + 1 === (tableCount() || DEFAULT_TABLES) }, String(i + 1))));
  const countRow = h('div', { class: 'stack', hidden: sellMode() !== 'tables' }, h('label', { class: 'label', for: 'table-count' }, S.tableCountLabel), selectBox(countIn));
  const saveMode = async () => {
    const m = modeIn.value;
    try {
      if (m === 'tables') await setTableCount(Number(countIn.value));
      if (m === 'notables') await setTableCount(0);
      await setTablesFlag(m !== 'first');
    } catch { toast(T.sell.saveFail, 'bad'); return; }
    countRow.hidden = m !== 'tables';
    const rt = document.querySelector('#sec-store .acc-right');
    if (rt) rt.textContent = modeText();
    toast(S.saved, 'ok');
  };
  modeIn.addEventListener('change', saveMode);
  countIn.addEventListener('change', saveMode);
  const G = T.plan.goal;
  const goalC = cleanGoalC(await getMeta('goalC'));
  const goalIn = h('input', { class: 'text-input num', id: 'goal-in', type: 'text', inputmode: 'decimal', maxlength: '10', autocomplete: 'off', placeholder: '0', value: goalC ? String(goalC / 100) : '' });
  const goalSave = h('button', { class: 'btn secondary wide', type: 'button', id: 'goal-save', onclick: async () => {
    const t = goalIn.value.trim();
    const c = t === '' ? 0 : parseMoney(t);
    if (c !== 0 && !cleanGoalC(c)) { toast(G.bad, 'bad'); return; }
    try { await setMeta('goalC', c); } catch { toast(T.sell.saveFail, 'bad'); return; }
    toast(c ? G.saved : G.off, 'ok');
  } }, G.save);
  const storeCard = h('div', { class: 'stack' },
    h('label', { class: 'label', for: 'sell-mode' }, S.modeLabel), selectBox(modeIn),
    h('p', { class: 'muted small' }, S.modeHint),
    countRow,
    h('label', { class: 'label', for: 'goal-in' }, G.label), goalIn,
    h('p', { class: 'muted small', id: 'goal-hint' }, G.hint), goalSave);
  // ----- Delivery apps and the commission each one keeps -----
  const DV = T.deliv.set;
  const savedDeliv = deliveryList();
  const rowCount = Math.min(MAX_PLATFORMS, savedDeliv.length + 1);
  const delivRows = Array.from({ length: rowCount }, (_, i) => {
    const p = savedDeliv[i];
    return { name: h('input', { class: 'text-input', id: 'dv-name-' + i, type: 'text', maxlength: '30', autocomplete: 'off', placeholder: DV.namePh, 'aria-label': DV.nameLabel, value: p ? p.name : '' }),
      pct: h('input', { class: 'text-input', id: 'dv-pct-' + i, type: 'text', inputmode: 'decimal', maxlength: '6', autocomplete: 'off', placeholder: '0', 'aria-label': DV.pctLabel, value: p ? bpToPct(p.bp) : '' }) };
  });
  const delivSave = h('button', { class: 'btn wide', type: 'button', id: 'dv-save', onclick: async () => {
    const list = [];
    for (const r of delivRows) {
      const name = cleanPlatform(r.name.value);
      if (!name) continue;
      const bp = r.pct.value.trim() === '' ? 0 : pctToBp(r.pct.value);
      if (bp == null) { r.pct.focus(); toast(DV.badPct, 'bad'); return; }
      if (list.some((x) => x.name.toLowerCase() === name.toLowerCase())) { r.name.focus(); toast(DV.dup, 'bad'); return; }
      list.push({ name, bp });
    }
    if (!list.length) { toast(DV.needOne, 'bad'); return; }
    try { await setDeliveryList(list); } catch { toast(T.sell.saveFail, 'bad'); return; }
    toast(DV.saved, 'ok');
    if (root.isConnected) renderSettings(root);
  } }, DV.save);
  const delivCard = h('div', { class: 'stack', id: 'deliv-settings' },
    h('p', null, DV.text),
    h('div', { class: 'dv-grid' },
      h('span', { class: 'label' }, DV.nameLabel), h('span', { class: 'label' }, DV.pctLabel),
      ...delivRows.flatMap((r) => [r.name, h('span', { class: 'dv-pct' }, r.pct, h('b', null, '%'))])),
    h('p', { class: 'muted small' }, DV.note),
    delivSave);
  // ----- Cashier names (no login, just a name on each sale) -----
  const CS = T.cashier.set;
  const savedCash = cashierList();
  const cashRows = Array.from({ length: Math.min(MAX_CASHIERS, savedCash.length + 1) }, (_, i) =>
    h('input', { class: 'text-input', id: 'cs-name-' + i, type: 'text', maxlength: '20', autocomplete: 'off', placeholder: CS.namePh, 'aria-label': CS.nameLabel, value: savedCash[i] || '' }));
  const cashSave = h('button', { class: 'btn wide', type: 'button', id: 'cs-save', onclick: async () => {
    const list = cleanCashiers(cashRows.map((r) => r.value));
    try { await setCashiers(list); } catch { toast(T.sell.saveFail, 'bad'); return; }
    toast(list.length ? CS.saved : CS.off, 'ok');
    if (root.isConnected) renderSettings(root);
  } }, CS.save);
  const cashCard = h('div', { class: 'stack', id: 'cashier-settings' },
    h('p', null, CS.text),
    ...cashRows,
    h('p', { class: 'muted small' }, CS.note),
    cashSave);
  // ----- Service charge % (one tap on the payment screen) -----
  const SV = T.tip.set;
  const svcInput = h('input', { class: 'text-input', id: 'svc-pct', type: 'text', inputmode: 'decimal', maxlength: '5', autocomplete: 'off', placeholder: SV.ph, 'aria-label': SV.label, value: serviceBp() ? String(serviceBp() / 100) : '' });
  const svcCard = h('div', { class: 'stack', id: 'service-settings' },
    h('p', null, SV.text),
    h('label', { class: 'label', for: 'svc-pct' }, SV.label),
    svcInput,
    h('button', { class: 'btn wide', type: 'button', id: 'svc-save', onclick: async () => {
      const t = svcInput.value.trim();
      const bp = t === '' ? 0 : pctToBp(t);
      if (bp == null || bp < 0 || bp > MAX_SERVICE_BP) { toast(SV.bad, 'bad'); return; }
      try { await setServiceBp(bp); } catch { toast(T.sell.saveFail, 'bad'); return; }
      toast(bp ? SV.saved : SV.off, 'ok');
    } }, icon('check', 20), SV.save));
  const dataCard = h('div', { class: 'stack' },
    h('p', null, S.dataText),
    h('div', { class: 'kv' }, h('span', null, S.salesSaved), h('strong', { class: 'num' }, String(count))),
    h('div', { class: 'kv' }, h('span', null, S.protectedStorage), h('strong', null, persisted === true ? S.yes : persisted === false ? S.no : S.unknown)),
    h('button', { class: 'btn secondary wide danger-text', type: 'button', id: 'reset-all', onclick: () => resetFlow() }, T.backup.resetBtn),
    h('div', { class: 'kv' }, h('span', null, S.version), h('strong', null, APP_VERSION)));

  root.replaceChildren(h('section', { class: 'page' },
    group(null, section('backup', 'backup', ROW.backup, due ? S.needsBackup : times.lastBackup ? niceStamp(times.lastBackup) : '', bodyOf(backupCard), due)),
    group(GR.store,
      section('store', 'sell', ROW.store, modeText(), storeCard),
      section('qr', 'qr', ROW.qr, savedQr ? S.qrOn : S.qrOff, bodyOf(qrCard)),
      section('delivery', 'bike', ROW.delivery, savedDeliv.map((p) => p.name).join(', '), delivCard),
      section('cashier', 'user', ROW.cashier, savedCash.join(', '), cashCard),
      section('service', 'gift', ROW.service, serviceBp() ? serviceBp() / 100 + '%' : '', svcCard)),
    group(GR.phone,
      section('printer', 'print', ROW.printer, '', bodyOf(printer)),
      section('look', 'moon', ROW.look, T.look.themes[getTheme()], lookPanel()),
      section('lang', 'globe', ROW.lang, S.langNames[getLang()], bodyOf(langCard)),
      section('install', 'install', T.notify.appRow, 'v' + APP_VERSION, installCard)),
    group(GR.safe,
      section('pin', 'lock', ROW.pin, counterMode() ? SC.counterTag : '', pinCard),
      section('data', 'settings', ROW.data, 'v' + APP_VERSION, dataCard))));
}
