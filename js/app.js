// App shell: header, the 4 always-visible tabs (Benta, Paninda, Ulat, Setting), offline note, install button, service worker.
import { loadTablesFlag, tableFirst, loadDeliveryList, loadCashiers, loadService } from './sellnav.js';
import { h, toast, menuButton, sheetOpen } from './ui.js';
import { openDb, setMeta, getMeta, countSales, getOrders } from './db.js';
import { FLASH_KEY } from './backupflow.js';
import { collectNotices, unreadCount, openNotices } from './notify.js';
import { netState, onNetChange, checkNet, watchNet } from './net.js';
import { watchPeek } from './peek.js';
import { renderSell, ordering } from './sell.js';
import { openModeChooser } from './mode.js';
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
import { onInstallChange } from './install.js';
import { printerConnected, printerBusy, onPrinterChange, getMethod, isDirect, connectPrinter, reconnectPrinter } from './printer-connection.js';
import { icon } from './icons.js';
import { signedIn, showHome } from './home.js';
import { T, getLang } from './text.js';

// Ulat holds three views: Dashboard (#/dashboard), Buong Kita at Benta (#/records) and Mga Gastos (#/expenses). The old addresses still work.
const TABS = [
  { id: 'sell', label: T.tabs.sell, icon: 'sell', render: renderSell },
  { id: 'foods', label: T.tabs.foods, icon: 'foods', render: renderFoods },
  { id: 'dashboard', label: T.tabs.report, icon: 'report', render: renderDashboard },
  { id: 'settings', label: T.tabs.settings, icon: 'gear', render: renderSettings },
];
const VIEWS = { sell: TABS[0], foods: TABS[1], dashboard: TABS[2], records: { ...TABS[2], render: renderRecords }, expenses: { ...TABS[2], render: renderGastos }, utang: { ...TABS[2], render: renderUtang }, tables: { ...TABS[0], render: renderTables }, cash: { ...TABS[0], render: renderKaha }, settings: TABS[3] };

document.documentElement.lang = getLang() === 'en' ? 'en' : 'fil';
const app = document.getElementById('app');
const view = h('main', { id: 'view', class: 'view' });
const toastBox = h('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });

// Header = logo and screen name, then: internet, the bell, the printer, and one ⋮ menu for the rest.
// Names live in aria-label and a floating name tag, so the bar stays clean and nothing is pushed around.
const setLabel = (el, text) => { el.setAttribute('aria-label', text); el.dataset.tip = text; };
// green glow = online, red = no internet. The icon changes too, so it does not depend on colour alone.
const netBtn = h('button', { class: 'icon-btn net-btn', type: 'button', id: 'net-ind', onclick: async () => {
  await checkNet();
  toast(netState() === 'off' ? T.notify.netOffMsg : T.notify.netOnMsg, netState() === 'off' ? 'warn' : 'ok');
} });
const badge = h('span', { class: 'bell-count', 'aria-hidden': 'true', hidden: true });
const bellBtn = h('button', { class: 'icon-btn bell-btn', type: 'button', id: 'bell', onclick: async () => { openNotices(await gather()); syncBell(); } }, icon('bell', 22), badge);
setLabel(bellBtn, T.notify.title);
// One tap connects the printer (no PIN needed, so the cashier can do it). When it is already connected the tap opens the printer setting.
const printerPill = h('button', { class: 'icon-btn printer-btn is-off', type: 'button', id: 'printer-pill', onclick: async () => {
  if (isDirect(getMethod()) && !printerConnected()) {
    const join = async () => { try { await connectPrinter(); toast(T.print.connected, 'ok'); } catch (e) { toast(T.print.errors[e.code] || T.print.errors.FAILED, 'bad', { title: T.print.problemTitle, icon: 'print', again: { label: T.print.retry, run: join } }); } };
    await join();
  } else location.hash = '#/settings';
} }, icon('print', 22), h('span', { class: 'status-dot', 'aria-hidden': 'true' }));
const moreBtn = menuButton({ id: 'app-more', label: T.kebab.more, cls: 'icon-btn', items: () => [
  { id: 'help-btn', icon: 'help', label: T.help.title, onclick: openHelp },
  { id: 'menu-look', icon: 'moon', label: T.look.title, onclick: openLook },
  counterMode() ? null : { id: 'menu-guide', icon: 'info', label: T.plan.guide.title, onclick: openGuide },
  { id: 'menu-backup', icon: 'backup', label: T.kebab.backupNow, onclick: async () => { if (await requirePin()) await sendDayReport(); } },
] });
moreBtn.dataset.tip = T.kebab.more;

const tabButtons = new Map();
const nav = h('nav', { class: 'tabs', 'aria-label': T.tabsLabel }, TABS.map((t) => {
  const a = h('a', { class: 'tab', href: '#/' + t.id, 'data-tab': t.id },
    h('span', { class: 'tab-pill' }, h('span', { class: 'tab-icon' }, icon(t.icon, 24)), h('span', { class: 'tab-label' }, t.label)),
    t.id === 'sell' ? null : h('span', { class: 'tab-lock', 'aria-hidden': 'true' }, icon('lock', 14)));
  tabButtons.set(t.id, a);
  return a;
}));

const screenName = h('span', { id: 'screen-name' }, T.appName);

app.replaceChildren(
  h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, h('img', { src: 'icons/icon-192.png', alt: '', width: 32, height: 32 }), screenName),
    h('div', { class: 'top-right' }, netBtn, bellBtn, printerPill, moreBtn)),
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
  if (reason === 'lost') toast(T.print.disconnected, 'warn');
}
syncPrinterStatus();
onPrinterChange(syncPrinterStatus);
function syncNet() {
  const off = netState() === 'off';
  netBtn.replaceChildren(icon(off ? 'offline' : 'wifi', 20));
  netBtn.classList.toggle('off', off);
  setLabel(netBtn, off ? T.notify.netOff : T.notify.netOn);
}
syncNet();
onNetChange(() => { syncNet(); syncBell(); });

// ----- the bell -----
let updateReady = false;
const gather = () => collectNotices({ owner: !counterMode() || isUnlocked(), updateReady });
let bellTimer = 0;
let started = false; // nothing is read before the database is open
function syncBell() {
  clearTimeout(bellTimer);
  bellTimer = setTimeout(async () => {
    if (!started) return;
    try {
      const n = unreadCount(await gather());
      badge.hidden = !n;
      badge.textContent = n > 9 ? '9+' : String(n);
      setLabel(bellBtn, n ? `${T.notify.title} (${n})` : T.notify.title);
    } catch { /* the bell is only a reminder */ }
  }, 600);
}
window.addEventListener('gp-backup', syncBell);
window.addEventListener('popstate', syncBell); // a sale, a payment or an edit ends by closing its pop-up
onPrinterChange(syncBell);
onInstallChange(syncBell);
setInterval(() => { if (document.visibilityState === 'visible') syncBell(); }, 60000);

// In Kahera mode only selling is open: Paninda, Ulat, Kaha and Settings are the owner's.
const viewNow = () => { const id = (location.hash.match(/^#\/(\w+)/) || [])[1]; return (Object.hasOwn(VIEWS, id) && VIEWS[id]) || VIEWS.sell; };
const guarded = (v) => counterMode() && (v.id !== 'sell' || v === VIEWS.cash);
function syncCounter() { nav.classList.toggle('counter', counterMode() && !isUnlocked()); }
window.addEventListener('gp-counter', () => { syncCounter(); syncBell(); });
onLock(() => {
  syncCounter();
  if (guarded(viewNow()) && !isUnlocked() && !sheetOpen() && signedInDone) location.replace('#/sell'); // left alone for 3 minutes
});

let drawing = 0;
let signedInDone = false;
async function route() {
  const id = (location.hash.match(/^#\/(\w+)/) || [])[1];
  const view0 = (Object.hasOwn(VIEWS, id) && VIEWS[id]) || VIEWS.sell; // Benta opens first
  // restaurant: "Benta" opens on the tables, unless an order is being taken right now
  if (view0 === VIEWS.sell && tableFirst() && !ordering()) { location.replace('#/tables'); return; }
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
    syncBell();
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
watchPeek();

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
  started = true;
  await route();
  syncBell();
  offerModeChoice().catch(() => {});
  watchNet();
  reconnectPrinter();
  keepAwake();
})();

// A brand new shop is asked once how orders and payment go there. Settings can change it any time.
async function offerModeChoice() {
  if (counterMode() || (await getMeta('modeAsked')) || (await countSales()) > 0 || (await getOrders()).length) return;
  if (await openModeChooser()) route();
}

// Keep the screen on while the app is open (counter use). Not every browser can do this.
async function keepAwake() {
  try { if (navigator.wakeLock && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch { /* battery saver may refuse */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); reconnectPrinter(); } });

// Offline support and updates. Only on https (or localhost).
if ('serviceWorker' in navigator) {
  const hadApp = !!navigator.serviceWorker.controller; // the very first install is not an "update"
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadApp) { updateReady = true; syncBell(); } });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').then((reg) => {
    let last = Date.now();
    document.addEventListener('visibilitychange', () => { // an app left open for days still finds new versions
      if (document.visibilityState === 'visible' && Date.now() - last > 3600000) { last = Date.now(); reg.update().catch(() => {}); }
    });
  }).catch(() => {}));
}
