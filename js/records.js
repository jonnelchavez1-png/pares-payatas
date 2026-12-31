// BUONG KITA AT BENTA (second part of Ulat): every sale, three money cards, filters by date, payment method and type, details, CSV.
import { h, openSheet, closeTopSheet, toast, menuButton, confirmSheet } from './ui.js';
import { fmt } from './money.js';
import { getSales, getUnpaidSales, getCustomers, getRefunds, getPaymentsBetween, changeTender, canChangeTender, localParts } from './db.js';
import { getQr } from './qr.js';
import { requirePin } from './pin.js';
import { salesToCsv, refundsToCsv, downloadText } from './csv.js';
import { saleState, groupUnpaid, saleCommissionC, isDisc } from './sales.js';
import { computeStats } from './stats.js';
import { currentRange, rangeText, dateBar } from './period.js';
import { niceDate, niceTime } from './dates.js';
import { openReceive } from './receive.js';
import { startRefund, startVoid } from './refund.js';
import { reportSwitch } from './reportnav.js';
import { safePrint, receiptNode, kitchenNode, orderLabel, shareReceipt } from './print.js';
import { icon } from './icons.js';
import { T } from './text.js';

export { niceDate, niceTime }; // other screens import them from here

let method = '';        // '' = every way | 'cash' | 'qr'
let status = 'all';     // all | unpaid | refund | void

export async function renderRecords(root) {
  const refresh = () => renderRecords(root);
  const rng = await currentRange();
  const { from, to, bad } = rng;

  // The money cards use the same maths as the Dashboard (stats.js), for the same dates.
  const [unpaidAll, customers] = await Promise.all([getUnpaidSales(), getCustomers()]);
  const owedNow = groupUnpaid(unpaidAll, customers).total;
  const [periodSales, refunds, pays] = bad ? [[], [], []] : await Promise.all([getSales(from, to), getRefunds(from, to), getPaymentsBetween(from, to)]);
  const st = computeStats({ sales: periodSales, refunds, payments: pays, owedNowC: owedNow });

  // The list: "May Utang" shows every unpaid sale whatever the date (so no debt is hidden); the others follow the dates.
  const base = status === 'unpaid' ? [...unpaidAll].reverse() : periodSales;
  const sales = base.filter((s) => (!method || (s.method === method || (s.payments || []).some((p) => p.method === method)))
    && (status === 'refund' ? s.returnedC > 0 : status === 'void' ? s.status === 'cancelled' : true));
  const counts = { unpaid: unpaidAll.length, refund: periodSales.filter((s) => s.returnedC > 0).length, void: st.voidCount };

  const R = T.records;
  // one card for the money: the sales big, the rest as small lines
  const line = (id, label, value, cls = '') => h('div', { class: 'sum-item ' + cls, 'data-card': id }, h('span', { class: 'muted' }, label), h('strong', { class: 'num' }, value));
  const cards = h('div', { class: 'card sum-card', id: 'sales-summary' },
    h('div', { class: 'sum-main', 'data-card': 'sales' },
      h('span', { class: 'muted' }, R.cards.sales), h('strong', { class: 'num' }, fmt(st.salesC)),
      st.returnedC > 0 ? h('small', { class: 'muted' }, R.refundLine(fmt(st.returnedC))) : null),
    h('div', { class: 'sum-grid' },
      line('income', R.cards.income, fmt(st.cashC)),
      line('owed', R.cards.owed, fmt(owedNow), owedNow > 0 ? 'owed' : ''),
      line('cash', R.method.cash, fmt(st.cashOnlyC)),
      line('qr', R.method.qr, fmt(st.qrC)),
      st.unclassifiedC ? line('other', R.method.other, fmt(st.unclassifiedC)) : null));

  // one "filter" button: kind of sale and way of paying
  const picked = [status === 'all' ? '' : R.status[status], method ? R.method[method] : ''].filter(Boolean).join(' · ');
  const filterBtn = menuButton({ id: 'rec-filter', label: T.kebab.filter, cls: 'filter-btn' + (picked ? ' on' : ''),
    content: [icon('filter', 18), h('span', null, picked || R.status.all), icon('chevron', 14)],
    items: () => [
      ...[['all', 0], ['unpaid', counts.unpaid], ['refund', counts.refund], ['void', counts.void]].map(([id, n]) => ({ label: R.status[id] + (n > 0 ? ` (${n})` : ''), on: status === id, data: { 'data-mode': id }, onclick: () => { status = id; refresh(); } })),
      ...['cash', 'qr'].map((id) => ({ icon: id, label: R.method[id], on: method === id, data: { 'data-method': id }, onclick: () => { method = method === id ? '' : id; refresh(); } })),
    ] });

  const PAGE = 100; // a year of sales is thousands of rows: show 100 at a time so the phone stays fast
  const rowOf = (s) => {
    const sst = saleState(s);
    const when = (status === 'unpaid' || rng.from !== rng.to ? niceDate(s.date) + ' · ' : '') + niceTime(s.time);
    return h('button', { class: 'sale-row' + (sst === 'cancelled' ? ' cancelled' : ''), type: 'button', 'data-no': s.no, onclick: () => showSale(s, refresh) },
      h('span', { class: 'sale-no' }, '#' + s.no),
      h('span', { class: 'sale-main' },
        h('span', { class: 'sale-items' }, s.items.map((i) => `${i.name} x${i.qty}`).join(', ')),
        h('small', { class: 'muted' }, when + (s.customer && sst !== 'paid' ? ' · ' + s.customer : '') + (sst === 'cancelled' ? ' · ' + R.state.cancelled : ''))),
      h('span', { class: 'sale-amts' },
        h('strong', { class: 'num sale-total' }, fmt(sst === 'cancelled' ? s.totalC : s.totalC - (s.returnedC || 0))),
        s.orderType === 'deliv' ? h('span', { class: 'tag qr' }, s.platform || T.order.deliv) : s.method === 'qr' ? h('span', { class: 'tag qr' }, R.tagQr) : null,
        s.returnedC > 0 ? h('span', { class: 'tag refunded' }, R.refunded(fmt(s.returnedC))) : null,
        sst === 'partial' || sst === 'unpaid' ? h('span', { class: 'tag ' + sst }, R.state[sst] + ' ' + fmt(s.balanceC)) : null));
  };
  const list = h('div', { class: 'sale-list' });
  let shownN = 0;
  const moreBtn = h('button', { class: 'btn secondary wide', type: 'button', id: 'more-rows', onclick: () => showMore() }, icon('plus', 20), h('span', null, R.more));
  function showMore() {
    const next = sales.slice(shownN, shownN + PAGE);
    list.append(...next.map(rowOf));
    shownN += next.length;
    moreBtn.hidden = shownN >= sales.length;
    moreBtn.lastChild.textContent = R.more + ' (' + (sales.length - shownN) + ')';
  }
  showMore();

  async function download() {
    if (!sales.length) { toast(R.nothingToDownload, 'bad'); return; }
    const name = status === 'unpaid' ? 'may-utang' : rng.all ? 'lahat' : `${from}${from === to ? '' : '_' + to}`;
    // Load all refund events so each exported sale includes refunds even if returned in a later date range.
    const allRefunds = await getRefunds();
    downloadText(`pares-payatas-benta-${name}.csv`, salesToCsv(sales, allRefunds));
    toast(R.downloaded, 'ok');
  }
  function downloadRefunds() {
    if (!refunds.length) { toast(R.nothingToDownload, 'bad'); return; }
    const name = rng.all ? 'lahat' : `${from}${from === to ? '' : '_' + to}`;
    downloadText(`pares-payatas-refunds-${name}.csv`, refundsToCsv(refunds));
    toast(R.downloaded, 'ok');
  }

  const label = status === 'unpaid' ? R.unpaidAll : rangeText(rng);
  const filtered = !!method || status !== 'all';
  root.replaceChildren(h('section', { class: 'records' },
    reportSwitch('records'),
    dateBar(rng, refresh, { label }),
    bad ? h('p', { class: 'note bad', role: 'alert' }, T.dash.badRange) : null,
    cards,
    h('div', { class: 'list-head list-tools' },
      filterBtn,
      h('p', { class: 'muted', role: 'status', id: 'list-count' }, filtered ? R.shown(sales.length) : R.count(sales.filter((s) => s.status !== 'cancelled').length)),
      menuButton({ id: 'rec-more', label: T.kebab.more, items: () => [
        { id: 'csv-sales', icon: 'download', label: R.download.replace(/^⬇\s*/, ''), onclick: download },
        refunds.length ? { id: 'csv-refunds', icon: 'receipt', label: T.dash.csvRefunds.replace(/^⬇\s*/, ''), onclick: downloadRefunds } : null,
      ] })),
    sales.length
      ? h('div', { class: 'sale-wrap' }, list, moreBtn)
      : h('p', { class: 'empty-state' }, filtered ? R.noneFilter : R.none)));
}

// Recorded as Cash but paid by QR (or the other way round): the owner can put it right.
async function fixTender(s, refresh) {
  if (!await requirePin()) return;
  const to = s.method === 'qr' ? 'cash' : 'qr';
  if (!await confirmSheet({ title: to === 'qr' ? T.tender.toQr : T.tender.toCash, message: `${T.records.saleTitle(s.no)} · ${fmt(s.cashC)}`, yes: T.tender.yes })) return;
  try {
    const qr = to === 'qr' ? await getQr() : null;
    await changeTender(s.no, to, qr ? qr.label || '' : '');
    toast(T.tender.done, 'ok');
    closeTopSheet();
    refresh();
  } catch { toast(T.tender.fail, 'bad'); }
}

export function showSale(s, refresh) {
  const st = saleState(s);
  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' },
        h('h2', null, T.records.saleTitle(s.no)),
        h('button', { class: 'pbtn', type: 'button', title: T.common.close, 'aria-label': T.common.close, onclick: closeTopSheet }, icon('close', 22))),
      h('p', { class: 'muted' }, niceDate(s.date) + ' · ' + niceTime(s.time) + (st === 'cancelled' ? ' · ' + T.records.cancelled : '')),
      orderLabel(s) ? h('p', null, h('strong', null, orderLabel(s))) : null,
      st === 'cancelled' && s.voidReason ? h('p', { class: 'void-note' }, T.refund.voidedWhy(s.voidReason) + (s.voidBy ? ' · ' + T.history.by(s.voidBy) : '')) : null,
      h('div', { class: 'detail-lines' }, s.items.map((i) =>
        h('div', { class: 'detail-line' },
          h('span', null, `${i.qty} × ${i.name}`),
          h('span', { class: 'muted num' }, fmt(i.priceC) + ' ' + T.records.each),
          h('strong', { class: 'num' }, fmt(i.priceC * i.qty))))),
      h('div', { class: 'detail-sum' },
        isDisc(s) ? h('div', { id: 'detail-gross' }, h('span', null, T.disc.subtotal), h('strong', { class: 'num' }, fmt(s.grossC))) : null,
        isDisc(s) ? h('div', { id: 'detail-disc' }, h('span', null, T.disc.line(s.discType, s.discMode, s.discVal) + (s.discId ? ' · ' + s.discId : '')), h('strong', { class: 'num' }, '−' + fmt(s.discC))) : null,
        h('div', null, h('span', null, T.records.total2), h('strong', { class: 'num' }, fmt(s.totalC))),
        s.returnedC > 0 ? h('div', null, h('span', null, T.records.returned), h('strong', { class: 'num' }, '−' + fmt(s.returnedC))) : null,
        s.method === 'qr'
          ? h('div', null, h('span', null, T.records.viaQr(s.via)), h('strong', { class: 'num' }, fmt(s.cashC)))
          : h('div', null, h('span', null, T.records.cash), h('strong', { class: 'num' }, fmt(s.cashC))),
        s.orderType === 'deliv' ? h('div', { id: 'detail-comm' }, h('span', null, T.deliv.comm((s.commBp || 0) / 100)), h('strong', { class: 'num' }, '−' + fmt(saleCommissionC(s)))) : null,
        s.orderType === 'deliv' ? h('div', { id: 'detail-net' }, h('span', null, T.deliv.net), h('strong', { class: 'num' }, fmt(s.totalC - (s.returnedC || 0) - saleCommissionC(s)))) : null,
        s.tipC > 0 ? h('div', { id: 'detail-tip' }, h('span', null, T.tip.label), h('strong', null, fmt(s.tipC))) : null,
        s.cashier ? h('div', { id: 'detail-cashier' }, h('span', null, T.cashier.label), h('strong', null, s.cashier)) : null,
        s.changeC > 0 ? h('div', null, h('span', null, T.records.change), h('strong', { class: 'num' }, fmt(s.changeC))) : null,
        s.customer ? h('div', null, h('span', null, T.records.debtor), h('strong', null, s.customer)) : null,
        s.customer ? h('div', null, h('span', null, T.records.paid), h('strong', { class: 'num' }, fmt(s.paidC))) : null,
        s.refundedC > 0 ? h('div', null, h('span', null, T.records.moneyBack), h('strong', { class: 'num' }, fmt(s.refundedC))) : null,
        s.customer ? h('div', { class: 'owe-row' }, h('span', null, T.records.balance), h('strong', { class: 'num' }, fmt(s.balanceC))) : null),
      s.payments && s.payments.length
        ? h('div', { class: 'stack' }, h('h3', null, T.records.laterPayments),
          s.payments.map((p) => h('div', { class: 'kv' }, h('span', null, niceDate(p.date) + ' · ' + niceTime(p.time) + ' · ' + (p.method === 'qr' ? T.records.method.qr : p.method === 'cash' ? T.records.method.cash : T.records.method.other) + (p.by ? ' · ' + T.history.by(p.by) : '')), h('strong', { class: 'num' }, fmt(p.amountC)))))
        : null,
      s.returns && s.returns.length
        ? h('div', { class: 'stack' }, h('h3', null, T.refund.returnsTitle),
          s.returns.map((x) => h('div', { class: 'refund-item' },
            h('div', { class: 'kv' }, h('span', null, niceDate(x.date) + ' · ' + niceTime(x.time)), h('strong', { class: 'num' }, '−' + fmt(x.valueC))),
            h('small', { class: 'muted' }, x.items.map((i) => `${i.name} x${i.qty}`).join(', ') + ' · ' + x.reason + (x.refundC > 0 ? ' · ' + T.refund.cashBack + ' ' + fmt(x.refundC) : '') + (x.by ? ' · ' + T.history.by(x.by) : '')))))
        : null,
      st === 'partial' || st === 'unpaid'
        ? h('button', { class: 'btn big wide', type: 'button', onclick: () => openReceive({ target: { saleNo: s.no }, who: s.customer, owedC: s.balanceC, onDone: refresh }) }, T.records.receive)
        : null,
      h('div', { class: 'act-grid' + (st !== 'cancelled' ? ' three' : '') },
        h('button', { class: 'act-tile', type: 'button', id: 'print-receipt', title: T.print.printReceipt, 'aria-label': T.print.printReceipt, onclick: () => safePrint((cfg) => receiptNode(s, cfg)) }, icon('print', 24), h('span', null, T.short.receipt)),
        h('button', { class: 'act-tile', type: 'button', id: 'print-kitchen', title: T.done.kitchen, 'aria-label': T.done.kitchen, onclick: () => safePrint(() => kitchenNode(s)) }, icon('foods', 24), h('span', null, T.short.kitchen)),
        st !== 'cancelled' ? menuButton({ id: 'sale-more', label: T.kebab.more, cls: 'act-tile', content: [icon('more', 24), h('span', null, T.short.more)], items: () => [
          { icon: 'share', label: T.sharer.receipt, data: { 'data-act': 'share' }, onclick: () => shareReceipt(s.no) },
          canChangeTender(s, localParts(Date.now()).date) ? { icon: 'cash', label: T.tender.change, data: { 'data-act': 'tender' }, onclick: () => fixTender(s, refresh) } : null,
          { icon: 'back', label: T.refund.button, data: { 'data-act': 'refund' }, onclick: () => startRefund(s, refresh) },
          s.returnedC > 0 ? null : { icon: 'trash', label: T.refund.voidButton, danger: true, data: { 'data-act': 'void' }, onclick: () => startVoid(s, refresh) },
        ] }) : null)),
    { label: T.records.saleTitle(s.no) });
}
