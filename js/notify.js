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

  if (updateReady) add('update', 'warn', 'download', N.updateTitle, N.updateText, { label: N.updateDo, run: () => location.reload() });
  if (netState() === 'off') add('net', 'info', 'offline', N.offTitle, N.offText);

  await part(async () => {
    if (isDirect(getMethod()) && !printerConnected()) {
      add('printer', 'warn', 'print', N.printerTitle, N.printerText, { label: N.printerDo, now: true,
        run: async () => { try { await connectPrinter(); toast(T.print.connected, 'ok'); } catch (e) { toast(T.print.errors[e.code] || T.print.errors.FAILED, 'bad'); } } });
    }
  });

  await part(async () => {
    const menu = (await getMenu()).filter((m) => !m.hidden);
    const gone = menu.filter((m) => foodState(m) === 'out');
    const low = menu.filter((m) => foodState(m) === 'low');
    if (gone.length) add('out', 'bad', 'alert', N.outTitle(gone.length), names(gone.map((m) => m.name)), { label: N.see, run: go('#/foods') });
    if (low.length) add('low', 'warn', 'box', N.lowTitle(low.length), names(low.map((m) => `${m.name} (${m.stock})`)), { label: N.see, run: go('#/foods') });
  });

  await part(async () => {
    const open = (await getOrders()).filter((o) => o.status === 'open');
    if (open.length) add('mesa', 'info', 'receipt', N.mesaTitle(open.length), names(open.map((o) => o.tag)), { label: N.see, run: go('#/tables') });
  });

  await part(async () => {
    const todays = await getSales(today, today);
    const last = todays.reduce((a, s) => (!a || s.no > a.no ? s : a), null);
    if (last && saleState(last) !== 'cancelled' && Date.now() - last.ts < 30 * 60000) {
      add('last', 'info', 'receipt', T.lastSale.label(last.no, fmt(last.totalC)), N.lastText, { label: T.lastSale.fix, run: () => showSale(last, () => window.dispatchEvent(new Event('hashchange'))) });
    }
  });

  if (owner) {
    await part(async () => {
      const t = await backupTimes();
      const due = backupDue(t);
      add('backup', due ? 'warn' : t.lastBackup ? 'ok' : 'info', 'backup', t.lastBackup ? N.backupLast(niceStamp(t.lastBackup)) : N.backupNever, due ? N.backupDue : t.lastBackup ? N.backupOk : N.backupFirst,
        { label: N.backupDo, run: async () => { if (await requirePin()) await sendDayReport(); } });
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
      const see = { label: N.see, run: go('#/utang') };
      if (late.length) add('late', 'bad', 'clock', N.lateTitle(late.length), names(late), see);
      if (due.length) add('due', 'warn', 'clock', N.dueTitle(due.length), names(due), see);
      if (old.length) add('old', 'warn', 'clock', N.oldTitle(old.length), names(old), see);
      add('utang', 'info', 'utang', N.utangTitle(fmt(all.total)), N.utangText(all.groups.length), see);
    });
    await part(async () => {
      const shifts = await getShifts();
      const open = shifts.find((s) => s.closeTs == null);
      if (open && localParts(open.openTs).date < today) add('kaha', 'warn', 'cash', N.kahaOldTitle, N.kahaOldText, { label: N.see, run: go('#/cash') });
      else if (!open && shifts.length && localParts(shifts[0].openTs).date < today) add('kaha', 'info', 'cash', N.kahaNewTitle, N.kahaNewText, { label: N.see, run: go('#/cash') });
    });
    await part(async () => {
      const list = cleanShop(await getMeta('shopList'));
      if (list.length) add('shop', 'info', 'cart', N.shopTitle(list.length), names(list.map((x) => x.name)), { label: N.see, run: () => openShop(() => {}) });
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
      add('goal', goal.leftC === 0 ? 'ok' : 'info', 'trend', N.goalTitle(`${fmt(salesC)} / ${fmt(goalC)}`), left, { label: N.see, run: go('#/dashboard') });
    });
  }

  if (!isInstalled()) {
    add('install', 'info', 'install', N.installTitle, N.installText, { label: N.installDo, now: true, run: async () => {
      if (canInstall()) { if ((await promptInstall()) === 'accepted') toast(T.settings.installing, 'ok'); }
      else toast(isIos() ? T.settings.ios : T.settings.manual);
    } });
  }
  return out.sort((a, b) => ORDER[a.tone] - ORDER[b.tone]);
}

export const urgentCount = (list) => list.filter((n) => n.tone === 'bad' || n.tone === 'warn').length;

export function openNotices(list) {
  const N = T.notify;
  let later = null; // runs after the pop-up is gone, so it can open another screen
  const row = (n) => h('li', { class: 'notice tone-' + n.tone, 'data-notice': n.id },
    h('span', { class: 'notice-ic' }, icon(n.ic, 20)),
    h('span', { class: 'notice-main' }, h('strong', null, n.title), h('small', null, n.text)),
    n.act ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => {
      if (n.act.now) n.act.run(); else later = n.act.run; // "now": the browser only allows it straight from the tap
      closeTopSheet();
    } }, n.act.label) : null);
  openSheet(h('div', { class: 'sheet-body stack' },
    h('div', { class: 'row between' }, h('h2', null, N.title),
      h('button', { class: 'pbtn', type: 'button', 'aria-label': T.common.close, onclick: closeTopSheet }, icon('close', 20))),
    list.length ? h('ul', { class: 'notices' }, list.map(row)) : h('p', { class: 'empty-state' }, N.none),
    h('p', { class: 'muted small notice-foot' }, `${netState() === 'off' ? N.netOff : N.netOn} · v${APP_VERSION}`)),
  { label: N.title, onClose: () => { if (later) setTimeout(later, 0); } });
}
