// The bell: everything the owner should know right now, gathered from what is already saved on this phone.
import { h, openSheet, closeTopSheet, toast } from './ui.js';
import { icon } from './icons.js';
import { getMenu, getUnpaidSales, getCustomers, getPayments, getOrders, getShifts, getMeta, getSales, getRefunds, localParts } from './db.js';
import { groupUnpaid, payerState, foodState, saleState } from './sales.js';
import { computeStats } from './stats.js';
import { goalProgress, cleanShop } from './plan.js';
import { backupDue, APP_VERSION } from './backup.js';
import { backupTimes, niceStamp } from './backupflow.js';
import { isInstalled, isIos, canInstall, promptInstall } from './install.js';
import { printerConnected, getMethod, isDirect, connectPrinter } from './printer-connection.js';
import { requirePin } from './pin.js';
import { sendDayReport } from './dayreport.js';
import { openShop } from './shop.js';
import { showSale } from './records.js';
import { netState } from './net.js';
import { noTables } from './sellnav.js';
import { fmt } from './money.js';
import { T } from './text.js';

const ORDER = { bad: 0, warn: 1, info: 2, ok: 3 };
const names = (list) => list.slice(0, 3).join(', ') + (list.length > 3 ? ' +' + (list.length - 3) : '');
const go = (hash) => () => { location.hash = hash; };

// owner = false while the helper is at the counter (Kahera mode): no money totals, debts or backups then.
export async function collectNotices({ owner, updateReady }) {
  const N = T.notify;
  const out = [];
  const add = (id, tone, ic, title, text, act = null) => out.push({ id, tone, ic, title, text, act });
  // one broken source must not empty the whole list
  const part = async (fn) => { try { await fn(); } catch { /* skip this one */ } };
  const today = localParts(Date.now()).date;

  if (updateReady) add('update', 'warn', 'download', N.updateTitle, N.updateText, { run: () => location.reload() });
  if (netState() === 'off') add('net', 'info', 'offline', N.offTitle, N.offText);

  await part(async () => {
    if (isDirect(getMethod()) && !printerConnected()) {
      add('printer', 'warn', 'print', N.printerTitle, N.printerText, { now: true,
        run: async () => { try { await connectPrinter(); toast(T.print.connected, 'ok'); } catch (e) { toast(T.print.errors[e.code] || T.print.errors.FAILED, 'bad', { title: T.print.problemTitle, icon: 'print' }); } } });
    }
  });

  await part(async () => {
    const menu = (await getMenu()).filter((m) => !m.hidden);
    const gone = menu.filter((m) => foodState(m) === 'out');
    const low = menu.filter((m) => foodState(m) === 'low');
    if (gone.length) add('out', 'bad', 'alert', N.outTitle(gone.length), names(gone.map((m) => m.name)), { run: go('#/foods') });
    if (low.length) add('low', 'warn', 'box', N.lowTitle(low.length), names(low.map((m) => `${m.name} (${m.stock})`)), { run: go('#/foods') });
  });

  await part(async () => {
    const open = (await getOrders()).filter((o) => o.status === 'open');
    if (open.length) add('mesa', 'info', 'receipt', (noTables() ? T.noTable.unpaidCount : N.mesaTitle)(open.length), names(open.map((o) => o.tag)), { run: go('#/tables') });
  });

  await part(async () => {
    const todays = await getSales(today, today);
    const last = todays.reduce((a, s) => (!a || s.no > a.no ? s : a), null);
    if (last && saleState(last) !== 'cancelled' && Date.now() - last.ts < 30 * 60000) {
      add('last', 'info', 'receipt', T.lastSale.label(last.no, fmt(last.totalC)), N.lastText, { run: () => showSale(last, () => window.dispatchEvent(new Event('hashchange'))) });
    }
  });

  if (owner) {
    await part(async () => {
      const t = await backupTimes();
      const due = backupDue(t);
      add('backup', due ? 'warn' : t.lastBackup ? 'ok' : 'info', 'backup', t.lastBackup ? N.backupLast(niceStamp(t.lastBackup)) : N.backupNever, due ? N.backupDue : t.lastBackup ? N.backupOk : N.backupFirst,
        { run: async () => { if (await requirePin()) await sendDayReport(); } });
    });
    await part(async () => {
      const [unpaid, customers, paid] = await Promise.all([getUnpaidSales(), getCustomers(), getPayments()]);
      const all = groupUnpaid(unpaid, customers);
      if (!all.groups.length) return;
      const known = new Map(customers.map((c) => [c.ckey, c]));
      const paidKeys = new Set(paid.map((p) => p.ckey));
      const late = [];
      const old = [];
      const due = [];
      for (const g of all.groups) {
        const promise = known.get(g.ckey)?.promise || '';
        const state = payerState({ oldest: g.oldest, promise, paidBefore: paidKeys.has(g.ckey), today });
        if (state === 'late') late.push(g.name); else if (promise === today) due.push(g.name); else if (state === 'old') old.push(g.name);
      }
      const see = { run: go('#/utang') };
      if (late.length) add('late', 'bad', 'clock', N.lateTitle(late.length), names(late), see);
      if (due.length) add('due', 'warn', 'clock', N.dueTitle(due.length), names(due), see);
      if (old.length) add('old', 'warn', 'clock', N.oldTitle(old.length), names(old), see);
      add('utang', 'info', 'peso', N.utangTitle(fmt(all.total)), N.utangText(all.groups.length), see);
    });
    await part(async () => {
      const shifts = await getShifts();
      const open = shifts.find((s) => s.closeTs == null);
      if (open && localParts(open.openTs).date < today) add('kaha', 'warn', 'cash', N.kahaOldTitle, N.kahaOldText, { run: go('#/cash') });
      else if (!open && shifts.length && localParts(shifts[0].openTs).date < today) add('kaha', 'info', 'cash', N.kahaNewTitle, N.kahaNewText, { run: go('#/cash') });
    });
    await part(async () => {
      const list = cleanShop(await getMeta('shopList'));
      if (list.length) add('shop', 'info', 'cart', N.shopTitle(list.length), names(list.map((x) => x.name)), { run: () => openShop(() => {}) });
    });
    await part(async () => {
      const goalC = await getMeta('goalC');
      if (!goalC) return;
      const sales = await getSales(today, today);
      const salesC = computeStats({ sales, refunds: await getRefunds(today, today) }).salesC;
      const goal = goalProgress({ goalC, salesC, count: sales.filter((s) => saleState(s) !== 'cancelled').length });
      if (!goal) return;
      const G = T.plan.goal;
      const left = goal.leftC === 0 ? G.reached : goal.ordersLeft ? G.orders(goal.ordersLeft) : G.left(fmt(goal.leftC));
      add('goal', goal.leftC === 0 ? 'ok' : 'info', 'trend', N.goalTitle(`${fmt(salesC)} / ${fmt(goalC)}`), left, { run: go('#/dashboard') });
    });
  }

  if (!isInstalled()) {
    add('install', 'info', 'install', N.installTitle, N.installText, { now: true, run: async () => {
      if (canInstall()) { if ((await promptInstall()) === 'accepted') toast(T.settings.installing, 'ok'); }
      else toast(isIos() ? T.settings.ios : T.settings.manual);
    } });
  }
  return out.sort((a, b) => ORDER[a.tone] - ORDER[b.tone]);
}

const urgent = (n) => n.tone === 'bad' || n.tone === 'warn';

// Like mail: a reminder is new until the inbox has been opened. An urgent one counts again the next day,
// or as soon as what it says changes.
const SEEN_KEY = 'grace-paresan.seen';
const stamp = (n) => `${localParts(Date.now()).date}|${n.title}|${n.text}`;
function readSeen() {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || {}; } catch { return {}; }
}
function markSeen(list) {
  const seen = readSeen();
  for (const n of list) if (urgent(n)) seen[n.id] = stamp(n);
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* storage blocked: stays new */ }
}
const isNew = (n, seen) => urgent(n) && seen[n.id] !== stamp(n);
export const unreadCount = (list) => { const seen = readSeen(); return list.filter((n) => isNew(n, seen)).length; };

export function openNotices(list) {
  const N = T.notify;
  const seen = readSeen();
  const fresh = list.filter((n) => isNew(n, seen)).length;
  markSeen(list);
  let later = null; // runs after the pop-up is gone, so it can open another screen
  // The whole row is the button. A row with nothing to do is plain text.
  const row = (n) => {
    const act = n.act;
    return h('li', null, h(act ? 'button' : 'div', {
      class: 'notice tone-' + n.tone, 'data-notice': n.id, type: act ? 'button' : null,
      onclick: act ? () => {
        if (act.now) act.run(); else later = act.run; // "now": the browser only allows it straight from the tap
        closeTopSheet();
      } : null,
    },
    h('span', { class: 'notice-ic' }, icon(n.ic, 18)),
    h('span', { class: 'notice-main' }, h('strong', null, n.title), h('small', null, n.text)),
    h('span', { class: 'notice-end' },
      isNew(n, seen) ? h('span', { class: 'notice-dot' }, h('span', { class: 'sr-only' }, N.fresh)) : null,
      act ? icon('chevron', 18) : null)));
  };
  const group = (title, items, mark) => (items.length
    ? h('section', null, h('h3', { class: 'set-title mark ' + mark }, title), h('ul', { class: 'notices' }, items.map(row)))
    : null);
  const sheet = openSheet(h('div', { class: 'sheet-body inbox-body' },
    h('div', { class: 'inbox-head' },
      h('div', null, h('h2', null, N.title), h('p', { class: 'inbox-count' }, fresh ? N.unread(fresh) : list.length ? N.allRead : N.none)),
      h('button', { class: 'pbtn', type: 'button', 'aria-label': T.common.close, onclick: closeTopSheet }, icon('close', 20))),
    group(N.attention, list.filter(urgent), 'mark-alert'),
    group(N.other, list.filter((n) => !urgent(n)), 'mark-rest'),
    h('p', { class: 'notice-foot' }, `${netState() === 'off' ? N.netOff : N.netOn} · v${APP_VERSION}`)),
  { label: N.title, onClose: () => { if (later) setTimeout(later, 0); } });
  sheet.classList.add('inbox');
}
