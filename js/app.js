// App shell: header, the 4 always-visible tabs (Benta, Paninda, Ulat, Setting), offline note, install button, service worker.
import { loadTablesFlag, loadDeliveryList, loadCashiers, loadService } from './sellnav.js';
import { h, toast, menuButton, sheetOpen } from './ui.js';
import { openDb, setMeta, getMeta } from './db.js';
import { backupDue } from './backup.js';
import { FLASH_KEY, backupTimes } from './backupflow.js';
import { renderSell } from './sell.js';
import { renderTables } from './orders.js';
import { renderKaha } from './kaha.js';
import { renderUtang } from './utang.js';
import { openHelp } from './help.js';
import { sendDayReport } from './dayreport.js';
import { requirePin, lockNow, onLock, isUnlocked, counterMode, loadCounterMode } from './pin.js';
import { openLook } from './look.js';
import { openGuide } from './guide.js';
import { renderFoods } from './foods.js';
import { renderDashboard } from './dashboard.js';
import { renderRecords } from './records.js';
import { renderGastos } from './gastos.js';
import { renderSettings } from './settings.js';
import { canInstall, isInstalled, isIos, promptInstall } from './install.js';
import { printerConnected, printerBusy, onPrinterChange, getMethod, isDirect, connectPrinter, reconnectPrinter } from './printer-connection.js';
import { icon } from './icons.js';
import { signedIn, showHome } from './home.js';
import { T, getLang } from './text.js';

// Ulat holds three views: Dashboard (#/dashboard), Buong Kita at Benta (#/records) and Mga Gastos (#/expenses). The old addresses still work.
const TABS = [
  { id: 'sell', label: T.tabs.sell, icon: 'sell', render: renderSell },
  { id: 'foods', label: T.tabs.foods, icon: 'foods', render: renderFoods },
  { id: 'dashboard', label: T.tabs.report, icon: 'report', render: renderDashboard },
  { id: 'settings', label: T.tabs.settings, icon: 'settings', render: renderSettings },
];
const VIEWS = { sell: TABS[0], foods: TABS[1], dashboard: TABS[2], records: { ...TABS[2], render: renderRecords }, expenses: { ...TABS[2], render: renderGastos }, utang: { ...TABS[2], render: renderUtang }, tables: { ...TABS[0], render: renderTables }, cash: { ...TABS[0], render: renderKaha }, settings: TABS[3] };

document.documentElement.lang = getLang() === 'en' ? 'en' : 'fil';
const app = document.getElementById('app');
const view = h('main', { id: 'view', class: 'view' });
const toastBox = h('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });

// Header = logo + only what is needed now (printer state, a backup that is due, offline) + one ⋮ menu for the rest.
// Names live in aria-label/title, so the bar stays clean.
const setLabel = (el, text) => { el.setAttribute('aria-label', text); el.title = text; };
const offlinePill = h('span', { class: 'icon-btn status-only offline', id: 'offline-ind', role: 'status', hidden: true }, icon('offline', 22));
setLabel(offlinePill, T.top.offline);
// One tap connects the printer (no PIN needed, so the cashier can do it). When it is already connected the tap opens the printer setting.
const printerPill = h('button', { class: 'icon-btn printer-btn is-off', type: 'button', id: 'printer-pill', onclick: async () => {
  if (isDirect(getMethod()) && !printerConnected()) {
    try { await connectPrinter(); toast(T.print.connected, 'ok'); } catch (e) { toast(T.print.errors[e.code] || T.print.errors.FAILED, 'bad'); }
  } else location.hash = '#/settings';
} }, icon('print', 22), h('span', { class: 'status-dot', 'aria-hidden': 'true' }));
// shows when the last backup is a day old (or older); one tap sends the backup (PIN first: it holds all the sales)
const backupPill = h('button', { class: 'icon-btn backup-btn', id: 'backup-pill', type: 'button', hidden: true,
  onclick: async () => { if (await requirePin()) await sendDayReport(); } }, icon('backup', 22), h('span', { class: 'status-dot warn', 'aria-hidden': 'true' }));
setLabel(backupPill, T.backup.pillLabel);
const moreBtn = menuButton({ id: 'app-more', label: T.kebab.more, cls: 'icon-btn', items: () => [
  { id: 'help-btn', icon: 'help', label: T.help.title, onclick: openHelp },
  { id: 'menu-look', icon: 'moon', label: T.look.title, onclick: openLook },
  counterMode() ? null : { id: 'menu-guide', icon: 'info', label: T.plan.guide.title, onclick: openGuide },
  { id: 'menu-backup', icon: 'backup', label: T.kebab.backupNow, onclick: async () => { if (await requirePin()) await sendDayReport(); } },
  isInstalled() ? null : { id: 'install-btn', icon: 'install', label: T.top.install.replace(/^⬇\s*/, ''), onclick: async () => {
    if (canInstall()) { const result = await promptInstall(); if (result === 'accepted') toast(T.settings.installing, 'ok'); }
    else toast(isIos() ? T.settings.ios : T.settings.manual);
  } },
] });

const tabButtons = new Map();
const nav = h('nav', { class: 'tabs', 'aria-label': T.tabsLabel }, TABS.map((t) => {
  const a = h('a', { class: 'tab', href: '#/' + t.id, 'data-tab': t.id }, h('span', { class: 'tab-icon' }, icon(t.icon, 24)), h('span', { class: 'tab-label' }, t.label),
    t.id === 'sell' ? null : h('span', { class: 'tab-lock', 'aria-hidden': 'true' }, icon('lock', 14)));
  tabButtons.set(t.id, a);
  return a;
}));

const screenName = h('span', { id: 'screen-name' }, T.appName);

app.replaceChildren(
  h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, h('img', { src: 'icons/icon-192.png', alt: '', width: 32, height: 32 }), screenName),
    h('div', { class: 'top-right' }, offlinePill, backupPill, printerPill, moreBtn)),
  view, nav, toastBox);

function syncPrinterStatus(connected = printerConnected(), reason = 'state') {
  const method = getMethod();
  const direct = isDirect(method);
  const busy = direct && !connected && printerBusy();
  const text = !direct ? (method === 'rawbt' ? 'RawBT' : T.top.printerWindow) : connected ? T.top.printerOn : busy ? T.print.connecting : T.top.printerOff;
  setLabel(printerPill, text);
  printerPill.classList.toggle('is-on', !direct || connected);
  printerPill.classList.toggle('is-busy', busy);
  printerPill.classList.toggle('is-off', direct && !connected && !busy);
  printerPill.classList.toggle('no-dot', !direct);
  if (reason === 'lost') toast(T.print.disconnected, 'bad');
}
syncPrinterStatus();
onPrinterChange(syncPrinterStatus);
function syncOnline() { offlinePill.hidden = navigator.onLine; }
window.addEventListener('online', syncOnline);
window.addEventListener('offline', syncOnline);
syncOnline();

async function syncBackup() {
  try { backupPill.hidden = !backupDue(await backupTimes()); } catch { /* the pill is only a reminder */ }
}
window.addEventListener('gp-backup', syncBackup);

// In Kahera mode only selling is open: Paninda, Ulat, Kaha and Settings are the owner's.
const viewNow = () => { const id = (location.hash.match(/^#\/(\w+)/) || [])[1]; return (Object.hasOwn(VIEWS, id) && VIEWS[id]) || VIEWS.sell; };
const guarded = (v) => counterMode() && (v.id !== 'sell' || v === VIEWS.cash);
function syncCounter() { nav.classList.toggle('counter', counterMode() && !isUnlocked()); }
window.addEventListener('gp-counter', syncCounter);
onLock(() => {
  syncCounter();
  if (guarded(viewNow()) && !isUnlocked() && !sheetOpen() && signedInDone) location.replace('#/sell'); // left alone for 3 minutes
});

let drawing = 0;
let signedInDone = false;
async function route() {
  const id = (location.hash.match(/^#\/(\w+)/) || [])[1];
  const view0 = (Object.hasOwn(VIEWS, id) && VIEWS[id]) || VIEWS.sell; // Benta opens first
  const tab = TABS.find((t) => t.id === view0.id);
  const mine = ++drawing;
  if (guarded(view0)) { // Kahera mode: the owner's PIN first, or stay on Benta
    const ok = await requirePin({ enterHint: T.secure.counterEnter });
    if (mine !== drawing) return;
    if (!ok) { location.replace('#/sell'); return; }
  } else if (tab.id === 'sell') lockNow(); // back at the counter: whoever holds the phone next needs the PIN again
  for (const [tid, el] of tabButtons) {
    el.classList.toggle('on', tid === tab.id);
    if (tid === tab.id) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  }
  screenName.textContent = tab.id === 'sell' ? T.appName : tab.label;
  try {
    const box = h('div', { class: 'view-inner' });
    await view0.render(box);
    if (mine === drawing) view.replaceChildren(box);
    syncCounter();
  } catch (e) {
    if (mine === drawing) view.replaceChildren(problem(e));
  }
}

function problem(e) {
  const text = e && e.message === 'NO_IDB' ? T.error.noDb : T.error.generic;
  return h('div', { class: 'page' }, h('div', { class: 'card stack error-card', role: 'alert' }, h('h2', null, T.error.title), h('p', null, text),
    h('button', { class: 'btn', type: 'button', onclick: () => location.reload() }, T.error.retry)));
}

window.addEventListener('hashchange', route);

(async function start() {
  view.replaceChildren(h('p', { class: 'muted loading' }, T.loading));
  try {
    await openDb();
    if ((await getMeta('installedAt')) === undefined) await setMeta('installedAt', Date.now()); // the 30 days are counted from the first use
    try { const msg = sessionStorage.getItem(FLASH_KEY); if (msg) { sessionStorage.removeItem(FLASH_KEY); setTimeout(() => toast(msg, 'ok'), 400); } } catch { /* fine */ }
    // Ask the phone/tablet not to clear our data when it runs low on space.
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().then((ok) => setMeta('persisted', !!ok)).catch(() => {});
    }
  } catch (e) {
    view.replaceChildren(problem(e));
    return;
  }
  await loadTablesFlag();
  await loadDeliveryList();
  await loadCashiers();
  await loadService();
  await loadCounterMode();
  // the Home screen first; the app opens after the PIN. In Kahera mode the helper can sell at once.
  if (!counterMode() && !signedIn()) await showHome();
  signedInDone = true;
  await route();
  syncBackup();
  reconnectPrinter();
  keepAwake();
})();

// Keep the screen on while the app is open (counter use). Not every browser can do this.
async function keepAwake() {
  try { if (navigator.wakeLock && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch { /* battery saver may refuse */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); reconnectPrinter(); } });

// Offline support. Only on https (or localhost).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
