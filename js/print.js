// Receipts and reports. The same paper block is used two ways:
//  - direct (Bluetooth / USB / RawBT): turned into ESC/POS bytes (escpos.js, printer-connection.js)
//  - device print window: shown in a hidden block and printed with window.print() (any installed printer, or PDF)
import { icon } from './icons.js';
import { isDisc } from './sales.js';
import { h, toast, openSheet, closeTopSheet } from './ui.js';
import { fmt } from './money.js';
import { getMeta, setMeta, getSale, localParts } from './db.js';
import { T } from './text.js';
import { getMethod, isDirect, sendToPrinter, sendToRawBt, forgetPrinter } from './printer-connection.js';
import { layout, encode, columnsFor } from './escpos.js';

export const PAPERS = ['58', '80', 'a4'];
const DEFAULTS = () => ({ shop: T.appName, header: '', footer: T.print.defaultFooter, paper: '58', auto: false, kitchen: false, autoCut: false });
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export async function getPrintCfg() {
  const saved = await getMeta('print');
  return cleanCfg({ ...DEFAULTS(), ...(saved && typeof saved === 'object' ? saved : {}) });
}
export function cleanCfg(c) {
  return { shop: clip(c.shop, 60) || T.appName, header: clip(c.header, 120), footer: clip(c.footer, 120), paper: PAPERS.includes(c.paper) ? c.paper : '58', auto: c.auto === true, kitchen: c.kitchen === true, autoCut: c.autoCut === true };
}
export const savePrintCfg = (c) => setMeta('print', cleanCfg(c));

// ----- the paper (plain blocks; css makes them look like a receipt) -----
const hr = () => h('div', { class: 'rc-hr' });
const line = (a, b, cls = '') => h('div', { class: 'rc-line ' + cls }, h('span', null, a), b == null ? null : h('span', { class: 'num' }, b));
const head = (cfg, title, sub) => [
  h('div', { class: 'rc-shop' }, cfg.shop),
  cfg.header ? h('div', { class: 'rc-center' }, cfg.header) : null,
  hr(), title ? h('div', { class: 'rc-title' }, title) : null, sub ? h('div', { class: 'rc-sub' }, sub) : null];
const foot = (cfg) => [hr(), cfg.footer ? h('div', { class: 'rc-center' }, cfg.footer) : null];

// Cash, Online, Utang (nothing paid) or Hulog (part paid)
function saleMethodText(sale) {
  if (sale.customer && sale.balanceC > 0) return sale.paidC > 0 ? T.print.methodPartial : T.print.methodUtang;
  if (sale.orderType === 'deliv') return T.order.deliv;
  if (sale.method === 'qr') return T.print.methodOnline;
  if (sale.method === 'cash') return T.print.methodCash;
  return T.records.method.other;
}

function saleTenderText(sale) {
  if (sale.orderType === 'deliv') return T.deliv.paidBy(sale.platform || sale.via);
  if (sale.method === 'qr') return T.print.viaQr(sale.via);
  if (sale.method === 'cash') return T.print.cash;
  return T.records.method.other;
}

// "DINE-IN - Mesa 3", "TAKE-OUT - Ana"
export function orderLabel(sale) {
  const type = sale.orderType === 'take' ? T.order.take : sale.orderType === 'dine' ? T.order.dine : sale.orderType === 'deliv' ? T.order.deliv : '';
  return [type, sale.orderType === 'deliv' ? sale.platform : '', sale.tag].filter(Boolean).join(' - ');
}

// The slip for the cook: big order number and food, no prices.
export function kitchenNode(sale) {
  return h('div', { class: 'rc' },
    h('div', { class: 'rc-title' }, sale.title || T.print.kitchen),
    sale.tag ? h('div', { class: 'rc-huge' }, sale.tag) : null,
    h('div', { class: sale.tag ? 'rc-title' : 'rc-huge' }, sale.label || `#${sale.q || sale.no}`),
    sale.orderType ? h('div', { class: 'rc-huge' }, sale.orderType === 'take' ? T.order.take : sale.orderType === 'deliv' ? T.order.deliv : T.order.dine) : null,
    sale.orderType === 'deliv' && sale.platform ? h('div', { class: 'rc-title' }, sale.platform) : null,
    h('div', { class: 'rc-sub' }, `${sale.date} ${sale.time || ''}`.trim()),
    sale.status === 'cancelled' ? h('div', { class: 'rc-void' }, T.print.voided) : null,
    hr(),
    sale.items.map((i) => [h('div', { class: 'rc-item' }, `${i.qty} x ${i.name}`), i.note ? h('div', { class: 'rc-item' }, `  ** ${i.note}`) : null]),
    hr());
}

export function receiptNode(sale, cfg) {
  const cancelled = sale.status === 'cancelled';
  return h('div', { class: 'rc' },
    head(cfg, T.print.receiptNo(sale.no), `${sale.date} ${sale.time || ''}`.trim()),
    sale.q ? h('div', { class: 'rc-huge' }, T.print.queueNo(sale.q)) : null,
    cancelled ? h('div', { class: 'rc-void' }, T.print.voided) : null,
    orderLabel(sale) ? h('div', { class: 'rc-title' }, orderLabel(sale)) : null,
    hr(),
    sale.items.map((i) => [line(`${i.qty} × ${i.name}`, fmt(i.priceC * i.qty)), i.note ? h('div', { class: 'rc-note' }, i.note) : null]),
    hr(),
    isDisc(sale) ? [line(T.disc.subtotal, fmt(sale.grossC)), line(T.disc.line(sale.discType, sale.discMode, sale.discVal), '−' + fmt(sale.discC)), sale.discId ? h('div', { class: 'rc-note' }, T.disc.idShort(sale.discId)) : null] : null,
    line(T.print.total, fmt(sale.totalC), 'rc-big'),
    sale.tipC > 0 ? line(T.tip.label, fmt(sale.tipC)) : null,
    line(T.print.method, saleMethodText(sale)),
    sale.returnedC > 0 ? line(T.print.returned, '−' + fmt(sale.returnedC)) : null,
    line(saleTenderText(sale), fmt(sale.cashC)),
    sale.changeC > 0 ? line(T.print.change, fmt(sale.changeC)) : null,
    sale.cashier ? h('div', { class: 'rc-note' }, T.cashier.short(sale.cashier)) : null,
    sale.customer ? line(T.print.customer, sale.customer) : null,
    sale.customer ? line(T.print.paid, fmt(sale.paidC)) : null,
    sale.customer && sale.balanceC > 0 && !cancelled ? line(T.print.balance, fmt(sale.balanceC), 'rc-big') : null,
    foot(cfg));
}

// The same receipt as plain text, for Messenger, SMS and other apps.
export function receiptText(sale, cfg) {
  return [...receiptNode(sale, cfg).children].map((el) => (el.classList.contains('rc-hr') ? '--------------------'
    : el.children.length ? [...el.children].map((c) => c.textContent).join('  ') : el.textContent)).filter(Boolean).join('\n');
}

export async function shareReceipt(no) {
  try {
    const [sale, cfg] = await Promise.all([getSale(no), getPrintCfg()]);
    const text = receiptText(sale, cfg);
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    await navigator.clipboard.writeText(text);
    toast(T.sharer.copied, 'ok');
  } catch { toast(T.sharer.fail, 'bad'); }
}

// st = result of computeStats; owedC = everything still owed; label = the period in words
export function summaryNode({ st, owedC, label }, cfg) {
  const C = T.dash.cards;
  const profit = st.profitC == null ? T.dash.incomplete : fmt(st.profitC);
  const net = st.netC == null ? T.dash.incomplete : fmt(st.netC);
  return h('div', { class: 'rc' },
    head(cfg, T.print.summary, `${T.print.period}: ${label}`),
    line(C.sales, fmt(st.salesC), 'rc-big'),
    line(C.count, String(st.count)), line(C.items, String(st.items)),
    hr(),
    line(T.records.method.cash, fmt(st.cashOnlyC)), line(T.records.method.qr, fmt(st.qrC)), st.unclassifiedC ? line(T.records.method.other, fmt(st.unclassifiedC)) : null, line(C.expenses, fmt(st.expensesC)),
    st.discountC ? line(T.disc.given, '−' + fmt(st.discountC)) : null,
    st.commissionC ? line(T.deliv.commShort, '−' + fmt(st.commissionC)) : null,
    line(C.profit, profit), line(C.net, net),
    hr(),
    line(C.owed, fmt(owedC), 'rc-big'),
    foot(cfg));
}

// groups = [{ name, total, count, oldest }]
export function owedNode({ groups, total, today }, cfg) {
  return h('div', { class: 'rc' },
    head(cfg, T.print.owedList, T.print.asOf(today)),
    groups.length ? groups.map((g) => line(g.name, fmt(g.total))) : null,
    hr(),
    line(T.print.totalOwed, fmt(total), 'rc-big'),
    foot(cfg));
}

// one person: g = { name, total, sales: [{ no, date, items, balanceC }] }, pays = [{ date, amountC }]
export function statementNode({ g, pays, today }, cfg) {
  return h('div', { class: 'rc' },
    head(cfg, `${T.print.statement}: ${g.name}`, T.print.asOf(today)),
    h('div', { class: 'rc-sub' }, T.print.unpaidSales),
    g.sales.map((s) => [line(`#${s.no} · ${s.date}`, fmt(s.balanceC)), h('div', { class: 'rc-note' }, s.items.map((i) => `${i.name} x${i.qty}`).join(', '))]),
    hr(),
    line(T.print.totalOwed, fmt(g.total), 'rc-big'),
    pays.length ? [hr(), h('div', { class: 'rc-sub' }, T.print.payments), pays.slice(0, 15).map((p) => line(`${p.date} · ${p.method === 'qr' ? T.records.method.qr : p.method === 'cash' ? T.records.method.cash : T.records.method.other}`, fmt(p.amountC)))] : null,
    foot(cfg));
}

export function testNode(cfg) {
  return h('div', { class: 'rc' }, head(cfg, 'TEST', new Date().toLocaleString(T.locale)), h('div', { class: 'rc-center' }, T.print.testLine), foot(cfg));
}

// ----- send to the printer -----
// The paper size is a tiny css file linked only for printing. A page size cannot be set from script.
function setPaperSheet(paper) {
  let link = document.getElementById('paper-css');
  if (!link) { link = h('link', { rel: 'stylesheet', media: 'print', id: 'paper-css' }); document.head.append(link); }
  const href = `css/paper-${paper}.css`;
  if (link.getAttribute('href') === href && link.sheet) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { link.removeEventListener('load', done); link.removeEventListener('error', done); resolve(); };
    link.addEventListener('load', done); link.addEventListener('error', done);
    link.setAttribute('href', href);
    setTimeout(done, 1500); // never wait long: print anyway
  });
}

// The block stays on the page (hidden on screen). Android prepares the preview AFTER print() returns,
// so removing it right away would give a blank paper.
async function systemPrint(nodes, cfg) {
  await setPaperSheet(cfg.paper);
  let root = document.getElementById('print-root');
  if (!root) { root = h('div', { id: 'print-root', 'aria-hidden': 'true' }); document.body.append(root); }
  root.className = 'print-root paper-' + cfg.paper;
  root.replaceChildren(...nodes.map((n) => h('div', { class: 'rc-page' }, n)));
  document.body.classList.add('printing');
  window.print();
}

function bytesFor(nodes, cfg) {
  const width = columnsFor(cfg.paper);
  const lines = [];
  nodes.forEach((node, i) => { if (i) lines.push({ cut: true }); lines.push(...layout(node, width)); });
  return encode(lines, { autoCut: cfg.autoCut });
}

const problemText = (e) => T.print.errors[e && e.code] || T.print.errors.FAILED;

// Nothing is printed a second time by itself: the cashier decides, so there are no surprise double receipts.
function printProblem(error, nodes, cfg) {
  // Close this pop-up first and wait until it is gone, so a new one cannot get mixed up with it.
  const then = (run) => {
    window.addEventListener('popstate', () => { Promise.resolve().then(run).catch(() => toast(T.print.failed, 'bad')); }, { once: true });
    closeTopSheet();
  };
  const again = (before) => then(async () => { if (before) await before(); await printNodes(nodes, cfg); });
  openSheet(
    h('div', { class: 'sheet-body stack ask', id: 'print-problem' },
      h('span', { class: 'alert-ico' }, icon('print', 28)),
      h('h2', null, T.print.problemTitle),
      h('p', { role: 'alert' }, problemText(error)),
      h('button', { class: 'btn big wide', type: 'button', id: 'print-retry', onclick: () => again() }, T.print.retry),
      h('button', { class: 'btn secondary wide', type: 'button', id: 'print-other', onclick: () => again(forgetPrinter) }, T.print.other),
      h('button', { class: 'btn secondary wide', type: 'button', id: 'print-window', onclick: () => then(() => systemPrint(nodes, cfg)) }, T.print.useWindow),
      h('button', { class: 'btn secondary wide', type: 'button', onclick: closeTopSheet }, T.common.close)),
    { label: T.print.problemTitle, dialog: true });
}

// silent = printing by itself after a sale: never open a chooser or a pop-up over the change.
export async function printNodes(nodes, cfg, { silent = false } = {}) {
  const method = getMethod();
  if (method === 'system') { await systemPrint(nodes, cfg); return true; }
  const bytes = bytesFor(nodes, cfg);
  if (method === 'rawbt') { sendToRawBt(bytes); return true; }
  if (!isDirect(method)) return false;
  try {
    await sendToPrinter(bytes, { ask: !silent });
    toast(T.print.sent, 'ok');
    return true;
  } catch (e) {
    if (silent) toast(T.print.autoFailed, 'bad'); else printProblem(e, nodes, cfg);
    return false;
  }
}
export const printNode = (node, cfg) => printNodes([node], cfg);

// A double tap must not print two copies. Different sales still print one after another (the printer queues them).
const busy = new Set();
export async function printSale(no, { receipt = true, kitchen = false, silent = false } = {}) {
  const key = `${no}:${receipt}:${kitchen}`;
  if (busy.has(key)) return false;
  busy.add(key);
  try {
    const [sale, cfg] = await Promise.all([getSale(no), getPrintCfg()]);
    if (!sale) throw new Error('NO_SALE');
    const nodes = [receipt ? receiptNode(sale, cfg) : null, kitchen ? kitchenNode(sale) : null].filter(Boolean);
    return nodes.length ? await printNodes(nodes, cfg, { silent }) : false;
  } finally {
    busy.delete(key);
  }
}
export const printReceipt = (no) => printSale(no);

// Called right after a sale is saved, when the owner turned on automatic printing.
// kitchen: false = the cook already has the slip (a table order that is only being paid now).
export async function autoPrint(no, { kitchen = true } = {}) {
  try {
    const cfg = await getPrintCfg();
    const cook = kitchen && cfg.kitchen;
    if (cfg.auto || cook) await printSale(no, { receipt: cfg.auto, kitchen: cook, silent: true });
  } catch {
    toast(T.print.autoFailed, 'bad'); // the sale is already saved; printing never undoes it
  }
}

// Kitchen slip of a table order. items: what to cook (or stop cooking). kind: 'new' | 'add' | 'cancel' | 'again'
export function orderSlipNode(order, items, kind = 'new') {
  const title = kind === 'add' ? T.print.kitchenAdd : kind === 'cancel' ? T.print.kitchenCancel : T.print.kitchen;
  return kitchenNode({ no: null, label: `T-${order.ticket}`, title, items, orderType: order.orderType, tag: order.tag, ...localNow() });
}
const localNow = () => localParts(Date.now());

// The bill shown to a table before paying. It is not a receipt.
export function billNode(order, cfg) {
  return h('div', { class: 'rc' },
    head(cfg, T.print.bill, `${order.tag} · T-${order.ticket}`),
    hr(),
    order.items.map((i) => line(`${i.qty} × ${i.name}`, fmt(i.priceC * i.qty))),
    hr(),
    line(T.print.total, fmt(order.totalC), 'rc-big'),
    h('div', { class: 'rc-center' }, T.print.billNote),
    foot(cfg));
}

// cash day: sums = result of drawerSums()
export function cashNode({ date, day, sums, diffText }, cfg) {
  const K = T.kaha;
  return h('div', { class: 'rc' },
    head(cfg, K.title, date),
    line(K.open, fmt(day.openC)), line(K.cashSales, fmt(sums.salesC)), line(K.utangPaid, fmt(sums.utangC)), line(K.added, fmt(day.addC)),
    line(K.refunds, '-' + fmt(sums.refundC)), line(K.expenses, '-' + fmt(sums.expenseC)), line(K.taken, '-' + fmt(day.takeC)),
    hr(),
    line(K.expected, fmt(sums.expectedC), 'rc-big'),
    day.countedC != null ? line(K.counted, fmt(day.countedC), 'rc-big') : null,
    diffText ? h('div', { class: 'rc-title' }, diffText) : null,
    day.note ? h('div', { class: 'rc-center' }, day.note) : null,
    foot(cfg));
}

// Build the paper from the saved printer settings and print it. A problem shows a message instead of breaking the screen.
export async function safePrint(make) {
  try { const cfg = await getPrintCfg(); await printNode(await make(cfg), cfg); }
  catch { toast(T.print.failed, 'bad'); }
}
