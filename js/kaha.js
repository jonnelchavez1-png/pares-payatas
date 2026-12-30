// KAHA (cash drawer count): open with the starting change, close by counting the money.
// "Dapat laman" = start + cash sales + utang paid in cash + money added − refunds − gastos taken from the drawer − money taken out.
// One shift = from opening to closing, so selling past midnight or two shifts a day both work.
import { h, openSheet, closeTopSheet, toast } from './ui.js';
import { icon } from './icons.js';
import { fmt, parseMoney, plain } from './money.js';
import { getShifts, saveShift, getSales, getPaymentsBetween, getRefunds, getExpenses, getOrders, localParts } from './db.js';
import { sendDayReport, canShareFiles } from './dayreport.js';
import { requirePin } from './pin.js';
import { safePrint, cashNode } from './print.js';
import { sellSwitch } from './sellnav.js';
import { T } from './text.js';

export function drawerSums(shift, { sales, payments, refunds, expenses }, now = Date.now()) {
  const end = shift.closeTs ?? now;
  const inShift = (ts) => ts >= shift.openTs && ts <= end;
  const add = (rows, value) => rows.reduce((n, r) => n + (value(r) || 0), 0);
  const salesC = add(sales.filter((s) => s.method === 'cash' && inShift(s.ts)), (s) => s.payC0);
  const tipC = add(sales.filter((s) => s.method === 'cash' && inShift(s.ts)), (s) => s.tipC); // tips and service charge handed over in cash stay in the drawer
  const utangC = add(payments.filter((p) => p.method === 'cash' && inShift(p.ts)), (p) => p.amountC);
  // money handed back in cash, including the tip of a voided sale
  const refundC = add(refunds.filter((r) => inShift(r.ts)), (r) => (Number.isInteger(r.cashRefundC) ? r.cashRefundC : r.method === 'cash' ? r.refundC : 0) + (r.tipMethod === 'cash' ? r.tipC : 0));
  const expenseC = add(expenses.filter((e) => e.fromDrawer !== false && inShift(e.ts)), (e) => e.amountC);
  return { salesC, tipC, utangC, refundC, expenseC, expectedC: shift.openC + salesC + tipC + utangC + shift.addC - refundC - expenseC - shift.takeC };
}

export async function loadSums(shift) {
  const from = localParts(shift.openTs).date;
  const to = localParts(shift.closeTs ?? Date.now()).date;
  const [sales, payments, refunds, expenses] = await Promise.all([getSales(from, to), getPaymentsBetween(from, to), getRefunds(from, to), getExpenses()]);
  return drawerSums(shift, { sales, payments, refunds, expenses });
}

export function diffText(countedC, expectedC) {
  const d = countedC - expectedC;
  return d === 0 ? T.kaha.exact : d < 0 ? T.kaha.short(fmt(-d)) : T.kaha.over(fmt(d));
}
const diffTone = (d) => (d === 0 ? 'ok' : d < 0 ? 'short' : 'credit');

const stamp = (ts) => new Date(ts).toLocaleString(T.locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// A small window that asks for an amount. Resolves centavos, or null when closed.
function askAmount({ title, hint, label, confirm, quick = [], value = '' }) {
  return new Promise((resolve) => {
    let answer = null;
    const input = h('input', { class: 'text-input num money-input', id: 'amount-in', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0', value });
    const err = h('div', { class: 'pin-msg', role: 'alert' });
    const go = () => {
      const c = parseMoney(input.value);
      if (c == null || c < 0 || input.value.trim() === '') { err.textContent = T.kaha.needAmount; return; }
      answer = c;
      closeTopSheet();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    openSheet(
      h('div', { class: 'sheet-body stack' },
        h('div', { class: 'row between' }, h('h2', null, title), h('button', { class: 'pbtn', type: 'button', title: T.common.back, 'aria-label': T.common.back, onclick: closeTopSheet }, icon('close', 22))),
        hint ? h('p', null, hint) : null,
        h('label', { for: 'amount-in', class: 'label' }, label),
        input,
        quick.length ? h('div', { class: 'row wrap' }, quick.map((q) => h('button', { class: 'chip', type: 'button', onclick: () => { input.value = String(q); err.textContent = ''; } }, fmt(q * 100)))) : null,
        err,
        h('button', { class: 'btn big wide', type: 'button', id: 'amount-ok', onclick: go }, confirm)),
      { label: title, onClose: () => resolve(answer) });
    input.focus();
  });
}

export async function renderKaha(root) {
  const refresh = () => { if (root.isConnected) renderKaha(root); };
  const K = T.kaha;
  const [shifts, orders] = await Promise.all([getShifts(), getOrders()]);
  const current = shifts.find((s) => s.closeTs == null) || null;
  const closed = shifts.filter((s) => s.closeTs != null).slice(0, 14);
  const openOrders = orders.filter((o) => o.status === 'open');

  async function put(row, okText) {
    try { await saveShift(row); if (okText) toast(okText, 'ok'); } catch { toast(K.fail, 'bad'); }
    refresh();
  }

  async function openDrawer() {
    const c = await askAmount({ title: K.openTitle, label: K.open, confirm: K.openConfirm, quick: [500, 1000, 2000, 3000] });
    if (c == null) return;
    const now = Date.now();
    await put({ id: 'k' + now, openTs: now, closeTs: null, openC: c, addC: 0, takeC: 0, countedC: null, note: '' }, K.opened);
  }
  async function adjust(field, title, hint) {
    if (!(await requirePin())) return;
    const c = await askAmount({ title, hint, label: K.amount, confirm: K.save });
    if (c == null || c === 0) return;
    await put({ ...current, [field]: current[field] + c }, K.saved);
  }
  async function fixOpen() {
    if (!(await requirePin())) return;
    const c = await askAmount({ title: K.fixOpen, label: K.open, confirm: K.save, value: plain(current.openC) });
    if (c != null) await put({ ...current, openC: c }, K.saved);
  }
  async function closeDrawer() {
    const c = await askAmount({ title: K.closeTitle, hint: K.closeHint, label: K.counted, confirm: K.closeConfirm });
    if (c == null) return;
    const row = { ...current, countedC: c, closeTs: Date.now() };
    try { await saveShift(row); } catch { toast(K.fail, 'bad'); return; }
    refresh();
    const sums = await loadSums(row);
    setTimeout(() => showResult(row, sums), 150); // after the amount window has closed
  }
  async function recount(row) {
    if (!(await requirePin())) return;
    const c = await askAmount({ title: K.recount, label: K.counted, confirm: K.save, value: plain(row.countedC) });
    if (c != null) await put({ ...row, countedC: c }, K.saved);
  }

  const kv = (label, value, cls = '') => h('div', { class: 'kv ' + cls }, h('span', null, label), h('strong', { class: 'num' }, value));
  const breakdown = (row, sums) => h('div', { class: 'drawer-lines' },
    kv(K.open, fmt(row.openC)), kv('+ ' + K.cashSales, fmt(sums.salesC)), sums.tipC > 0 ? kv('+ ' + T.tip.drawer, fmt(sums.tipC)) : null, kv('+ ' + K.utangPaid, fmt(sums.utangC)), kv('+ ' + K.added, fmt(row.addC)),
    kv('− ' + K.refunds, fmt(sums.refundC)), kv('− ' + K.expenses, fmt(sums.expenseC)), kv('− ' + K.taken, fmt(row.takeC)));
  const print = (row, sums) => safePrint((cfg) => cashNode({ date: `${stamp(row.openTs)} – ${row.closeTs ? stamp(row.closeTs) : ''}`, day: row, sums, diffText: row.countedC != null ? diffText(row.countedC, sums.expectedC) : '' }, cfg));

  function showResult(row, sums) {
    openSheet(
      h('div', { class: 'sheet-body stack done-box', id: 'kaha-result' },
        h('h2', null, K.closed),
        h('div', { class: 'change ' + diffTone(row.countedC - sums.expectedC), id: 'kaha-diff' }, diffText(row.countedC, sums.expectedC)),
        kv(K.expected, fmt(sums.expectedC)), kv(K.counted, fmt(row.countedC)),
        h('p', { class: 'note' }, T.daily.closing),
        h('button', { class: 'btn big wide', type: 'button', id: 'kaha-backup', onclick: () => sendDayReport() }, icon('download', 22), canShareFiles() ? T.daily.send : T.daily.download),
        h('button', { class: 'btn secondary wide', type: 'button', onclick: () => print(row, sums) }, icon('print', 20), K.print),
        h('button', { class: 'btn secondary wide', type: 'button', id: 'kaha-done', onclick: closeTopSheet }, T.done.done)),
      { label: K.closed });
  }

  let main;
  if (!current) {
    main = h('div', { class: 'card stack' },
      h('h2', null, K.closedNow),
      h('button', { class: 'btn big wide', type: 'button', id: 'kaha-open', onclick: openDrawer }, icon('cash', 22), K.openButton));
  } else {
    const sums = await loadSums(current);
    main = h('div', { class: 'card stack' },
      h('p', { class: 'muted' }, K.since(stamp(current.openTs))),
      h('div', { class: 'due' }, h('span', null, K.expected), h('strong', { class: 'num', id: 'kaha-expected' }, fmt(sums.expectedC))),
      breakdown(current, sums),
      openOrders.length ? h('p', { class: 'note' }, K.openOrders(openOrders.length, fmt(openOrders.reduce((n, o) => n + o.totalC, 0)))) : null,
      h('button', { class: 'btn big wide', type: 'button', id: 'kaha-close', onclick: closeDrawer }, K.closeButton),
      h('div', { class: 'order-actions' },
        h('button', { class: 'btn secondary', type: 'button', id: 'kaha-add', onclick: () => adjust('addC', K.addButton, K.addHint) }, K.addButton),
        h('button', { class: 'btn secondary', type: 'button', id: 'kaha-take', onclick: () => adjust('takeC', K.takeButton, K.takeHint) }, K.takeButton),
        h('button', { class: 'btn secondary', type: 'button', id: 'kaha-fix', onclick: fixOpen }, K.fixOpen),
        h('button', { class: 'btn secondary', type: 'button', onclick: () => print(current, sums) }, K.print)));
  }

  const history = [];
  for (const [i, row] of closed.entries()) {
    const sums = await loadSums(row);
    const d = row.countedC - sums.expectedC;
    history.push(h('div', { class: 'card stack shift-row' },
      h('div', { class: 'row between' }, h('strong', null, `${stamp(row.openTs)} – ${stamp(row.closeTs)}`), h('span', { class: 'tag ' + (d === 0 ? 'good' : d < 0 ? 'out' : 'low') }, diffText(row.countedC, sums.expectedC))),
      h('small', { class: 'muted' }, `${K.expected}: ${fmt(sums.expectedC)} · ${K.counted}: ${fmt(row.countedC)}`),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn secondary small', type: 'button', onclick: () => print(row, sums) }, K.print),
        i === 0 ? h('button', { class: 'btn secondary small', type: 'button', onclick: () => recount(row) }, K.recount) : null)));
  }

  root.replaceChildren(h('div', { class: 'sell-wrap' },
    sellSwitch('cash', openOrders.length),
    h('section', { class: 'page' }, main, history.length ? [h('h3', null, K.history), history] : null)));
}
