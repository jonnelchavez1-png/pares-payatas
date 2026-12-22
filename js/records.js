// BUONG KITA AT BENTA (second part of Ulat): every sale, three money cards, filters by date, payment method and type, details, CSV.
import { h, openSheet, closeTopSheet, toast } from './ui.js';
import { fmt } from './money.js';
import { getSales, getUnpaidSales, getCustomers, getRefunds, getPaymentsBetween } from './db.js';
import { salesToCsv, refundsToCsv, downloadText } from './csv.js';
import { saleState, groupUnpaid, saleCommissionC, isDisc } from './sales.js';
import { computeStats } from './stats.js';
import { currentRange, rangeText, dateBar } from './period.js';
import { niceDate, niceTime } from './dates.js';
import { openReceive } from './receive.js';
import { startRefund, startVoid } from './refund.js';
import { reportSwitch } from './reportnav.js';
import { safePrint, receiptNode, kitchenNode, orderLabel } from './print.js';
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
  const kcard = (id, tone, ic, label, value, hint, cls = '') => h('div', { class: `kcard tone-${tone} ${cls}`.trim(), 'data-card': id },
    h('span', { class: 'kcard-ic' }, icon(ic, 26)), h('span', { class: 'kcard-label' }, label), h('strong', { class: 'kcard-val num' }, value),
    hint ? h('small', { class: 'kcard-hint' }, hint) : null);
  const cards = h('div', { class: 'kgrid three' },
    kcard('sales', 'blue', 'sell', R.cards.sales, fmt(st.salesC), st.returnedC > 0 ? R.refundLine(fmt(st.returnedC)) : ''),
    kcard('income', 'green', 'cash', R.cards.income, fmt(st.cashC), ''),
    kcard('owed', 'red', 'utang', R.cards.owed, fmt(owedNow), '', owedNow > 0 ? '' : 'calm'));

  // Cash and Online: the amounts, and tap one to see only those sales
  const mcard = (id, ic, label, value) => h('button', { class: 'mcard' + (method === id ? ' on' : ''), type: 'button', 'data-method': id, 'aria-pressed': String(method === id),
    onclick: () => { method = method === id ? '' : id; refresh(); } },
    icon(ic, 24), h('span', { class: 'mcard-text' }, h('span', { class: 'mcard-label' }, label), h('strong', { class: 'num' }, value)));
  const methods = h('div', { class: 'mrow', role: 'group', 'aria-label': R.methodLabel },
    mcard('cash', 'cash', R.method.cash, fmt(st.cashOnlyC)), mcard('qr', 'qr', R.method.qr, fmt(st.qrC)), ...(st.unclassifiedC ? [h('div', { class: 'mcard' }, icon('wallet', 24), h('span', { class: 'mcard-text' }, h('span', { class: 'mcard-label' }, R.method.other), h('strong', { class: 'num' }, fmt(st.unclassifiedC))))] : []));

  const chip = (id, text, n) => h('button', { class: 'chip' + (status === id ? ' on' : ''), 'data-mode': id, type: 'button', 'aria-pressed': String(status === id),
    onclick: () => { status = id; refresh(); } }, text, n > 0 ? h('span', { class: 'chip-n' }, String(n)) : null);
  const chips = h('div', { class: 'filters', role: 'group', 'aria-label': R.statusLabel },
    chip('all', R.status.all, 0), chip('unpaid', R.status.unpaid, counts.unpaid), chip('refund', R.status.refund, counts.refund), chip('void', R.status.void, counts.void));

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
    dateBar(rng, refresh),
    h('p', { class: 'period-label', role: 'status' }, h('strong', null, label)),
    bad ? h('p', { class: 'note bad', role: 'alert' }, T.dash.badRange) : null,
    cards, methods, chips,
    h('div', { class: 'row between list-head' },
      h('p', { class: 'muted', role: 'status', id: 'list-count' }, filtered ? R.shown(sales.length) : R.count(sales.filter((s) => s.status !== 'cancelled').length)),
      h('div', { class: 'row wrap' },
        h('button', { class: 'pbtn', type: 'button', id: 'csv-sales', title: R.download.replace(/^⬇\s*/, ''), 'aria-label': R.download.replace(/^⬇\s*/, ''), onclick: download }, icon('download', 22)),
        refunds.length ? h('button', { class: 'pbtn', type: 'button', id: 'csv-refunds', title: T.dash.csvRefunds.replace(/^⬇\s*/, ''), 'aria-label': T.dash.csvRefunds.replace(/^⬇\s*/, ''), onclick: downloadRefunds }, icon('receipt', 22)) : null)),
    sales.length
      ? h('div', { class: 'sale-wrap' }, list, moreBtn)
      : h('p', { class: 'empty-state' }, filtered ? R.noneFilter : R.none)));
}

function showSale(s, refresh) {
  const st = saleState(s);
  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' },
        h('h2', null, T.records.saleTitle(s.no)),
        h('button', { class: 'pbtn', type: 'button', title: T.common.close, 'aria-label': T.common.close, onclick: closeTopSheet }, icon('close', 22))),
      h('p', { class: 'muted' }, niceDate(s.date) + ' · ' + niceTime(s.time) + (st === 'cancelled' ? ' · ' + T.records.cancelled : '')),
      orderLabel(s) ? h('p', null, h('strong', null, orderLabel(s))) : null,
      st === 'cancelled' && s.voidReason ? h('p', { class: 'void-note' }, T.refund.voidedWhy(s.voidReason)) : null,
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
          s.payments.map((p) => h('div', { class: 'kv' }, h('span', null, niceDate(p.date) + ' · ' + niceTime(p.time) + ' · ' + (p.method === 'qr' ? T.records.method.qr : p.method === 'cash' ? T.records.method.cash : T.records.method.other)), h('strong', { class: 'num' }, fmt(p.amountC)))))
        : null,
      s.returns && s.returns.length
        ? h('div', { class: 'stack' }, h('h3', null, T.refund.returnsTitle),
          s.returns.map((x) => h('div', { class: 'refund-item' },
            h('div', { class: 'kv' }, h('span', null, niceDate(x.date) + ' · ' + niceTime(x.time)), h('strong', { class: 'num' }, '−' + fmt(x.valueC))),
            h('small', { class: 'muted' }, x.items.map((i) => `${i.name} x${i.qty}`).join(', ') + ' · ' + x.reason + (x.refundC > 0 ? ' · ' + T.refund.cashBack + ' ' + fmt(x.refundC) : '')))))
        : null,
      st === 'partial' || st === 'unpaid'
        ? h('button', { class: 'btn big wide', type: 'button', onclick: () => openReceive({ target: { saleNo: s.no }, who: s.customer, owedC: s.balanceC, onDone: refresh }) }, T.records.receive)
        : null,
      h('div', { class: 'act-grid four' },
        h('button', { class: 'act-tile', type: 'button', id: 'print-receipt', title: T.print.printReceipt, 'aria-label': T.print.printReceipt, onclick: () => safePrint((cfg) => receiptNode(s, cfg)) }, icon('print', 24), h('span', null, T.short.receipt)),
        h('button', { class: 'act-tile', type: 'button', id: 'print-kitchen', title: T.done.kitchen, 'aria-label': T.done.kitchen, onclick: () => safePrint(() => kitchenNode(s)) }, icon('foods', 24), h('span', null, T.short.kitchen)),
        st !== 'cancelled' ? h('button', { class: 'act-tile', type: 'button', 'data-act': 'refund', title: T.refund.button, 'aria-label': T.refund.button, onclick: () => startRefund(s, refresh) }, icon('back', 24), h('span', null, T.short.refund)) : null,
        st !== 'cancelled' && !(s.returnedC > 0) ? h('button', { class: 'act-tile danger', type: 'button', 'data-act': 'void', title: T.refund.voidButton, 'aria-label': T.refund.voidButton, onclick: () => startVoid(s, refresh) }, icon('trash', 24), h('span', null, T.short.void)) : null)),
    { label: T.records.saleTitle(s.no) });
}
