// UTANG (fourth part of Ulat): who owes how much, collect a payment, statement, reminder.
import { h, openSheet, closeTopSheet, toast, menuButton } from './ui.js';
import { icon } from './icons.js';
import { reportSwitch } from './reportnav.js';
import { safePrint, owedNode, statementNode } from './print.js';
import { fmt, plain, toCentavos } from './money.js';
import { getUnpaidSales, getCustomers, getPayments, localParts, setCustomerTerms } from './db.js';
import { groupUnpaid, sortGroups, daysOld, reminderText, payerState } from './sales.js';
import { requirePin } from './pin.js';
import { openReceive } from './receive.js';
import { paymentsToCsv, downloadText, safeCell } from './csv.js';
import { niceDate, niceTime } from './dates.js';
import { T } from './text.js';

let query = '';
let sort = 'biggest';

export async function renderUtang(root) {
  const refresh = () => { if (root.isConnected) renderUtang(root); };
  const today = localParts(Date.now()).date;
  const [unpaid, customers, paid] = await Promise.all([getUnpaidSales(), getCustomers(), getPayments()]);
  const all = groupUnpaid(unpaid, customers);
  const known = new Map(customers.map((c) => [c.ckey, c]));
  const paidKeys = new Set(paid.map((p) => p.ckey));
  for (const g of all.groups) {
    const c = known.get(g.ckey) || {};
    g.limitC = c.limitC || 0; g.promise = c.promise || '';
    g.state = payerState({ oldest: g.oldest, promise: g.promise, paidBefore: paidKeys.has(g.ckey), today });
  }

  const list = h('div', { class: 'debt-list' });
  const paintList = () => {
    const qq = query.trim().toLowerCase();
    const rows = sortGroups(all.groups, sort).filter((g) => !qq || g.name.toLowerCase().includes(qq) || (g.phone || '').includes(qq));
    list.replaceChildren(...(rows.length ? rows.map((g) => debtRow(g, today, refresh))
      : [h('p', { class: 'empty-state' }, all.groups.length ? T.dash.noMatch : T.dash.none)]));
  };
  const search = h('input', { type: 'search', class: 'text-input', 'aria-label': T.dash.search, placeholder: T.dash.search, value: query,
    oninput: (e) => { query = e.target.value; paintList(); } });
  const sorter = h('select', { class: 'text-input', 'aria-label': T.dash.sortLabel, onchange: (e) => { sort = e.target.value; paintList(); } },
    [['biggest', T.dash.sortBiggest], ['oldest', T.dash.sortOldest], ['name', T.dash.sortName]].map(([v, t]) => h('option', { value: v, selected: v === sort }, t)));

  function csvOwed() {
    const header = T.csv.owed;
    const rows = sortGroups(all.groups, sort).map((g) => [safeCell(g.name), plain(g.total), g.count, g.oldest, safeCell(g.phone)].join(','));
    downloadText(`pares-payatas-may-utang-${today}.csv`, '\ufeff' + [header.map(safeCell).join(','), ...rows].join('\r\n') + '\r\n');
    toast(T.records.downloaded, 'ok');
  }
  async function csvPayments() {
    const rowsAll = await getPayments();
    if (!rowsAll.length) { toast(T.records.nothingToDownload, 'bad'); return; }
    downloadText(`pares-payatas-mga-bayad-${today}.csv`, paymentsToCsv(rowsAll));
    toast(T.records.downloaded, 'ok');
  }

  root.replaceChildren(h('section', { class: 'page report' },
    reportSwitch('utang'),
    h('div', { class: 'card utang-total' },
      h('div', null, h('span', { class: 'muted' }, T.dash.totalOwed), h('div', { class: 'big-num num', id: 'owed-total' }, fmt(all.total))),
      h('div', { class: 'right' }, h('strong', null, T.dash.people(all.groups.length)), h('div', { class: 'muted' }, T.dash.salesCount(all.count))),
      menuButton({ id: 'utang-more', label: T.kebab.more, items: () => [
        all.groups.length ? { id: 'print-owed', icon: 'print', label: T.kebab.printOwed, onclick: () => safePrint((cfg) => owedNode({ groups: all.groups, total: all.total, today }, cfg)) } : null,
        all.groups.length ? { id: 'csv-owed', icon: 'download', label: T.kebab.csvOwed, onclick: csvOwed } : null,
        { id: 'csv-payments', icon: 'receipt', label: T.kebab.csvPays, onclick: csvPayments },
      ] })),
    all.groups.length > 1 ? h('div', { class: 'row wrap tools' }, search, sorter) : null,
    list));
  paintList();
}

function debtRow(g, today, refresh) {
  const age = daysOld(g.oldest, today);
  return h('div', { class: 'debt-row', 'data-ckey': g.ckey },
    h('button', { class: 'debt-main', type: 'button', onclick: () => showCustomer(g, today, refresh) },
      h('span', { class: 'debt-name' }, g.name),
      h('small', { class: 'muted' }, T.dash.salesCount(g.count) + ' · ' + T.dash.daysOld(age)),
      g.state ? h('small', { class: 'pay-state ' + g.state }, T.terms[g.state]) : null),
    h('strong', { class: 'num debt-amt' }, fmt(g.total)),
    h('button', { class: 'btn small', type: 'button', onclick: () => openReceive({ target: { ckey: g.ckey }, who: g.name, owedC: g.total, onDone: refresh }) }, T.dash.receive));
}

async function showCustomer(g, today, refresh) {
  const pays = await getPayments(g.ckey);
  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' },
        h('h2', null, g.name),
        h('button', { class: 'pbtn', type: 'button', title: T.common.close, 'aria-label': T.common.close, onclick: closeTopSheet }, icon('close', 22))),
      h('div', { class: 'due' }, h('span', null, T.dash.owesNow), h('strong', { class: 'num' }, fmt(g.total))),
      g.state ? h('p', null, h('span', { class: 'pay-state ' + g.state }, T.terms[g.state])) : null,
      g.phone ? h('p', null, '📞 ', h('a', { href: 'tel:' + g.phone }, g.phone)) : null,
      termsBox(g, refresh),
      h('button', { class: 'btn secondary wide', type: 'button', id: 'print-statement', onclick: () => safePrint((cfg) => statementNode({ g, pays, today }, cfg)) }, icon('print', 20), T.print.printStatement),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn', type: 'button', onclick: () => openReceive({ target: { ckey: g.ckey }, who: g.name, owedC: g.total, onDone: refresh }) }, T.dash.receive),
        h('button', { class: 'btn secondary', type: 'button', onclick: () => showReminder(g) }, T.dash.reminder),
        g.phone ? h('a', { class: 'btn secondary', href: 'tel:' + g.phone }, T.dash.call) : null),
      h('h3', null, T.dash.unpaidSales),
      h('div', { class: 'detail-lines' }, g.sales.map((s) =>
        h('div', { class: 'unpaid-sale' },
          h('div', { class: 'grow' },
            h('div', null, `#${s.no} · ${niceDate(s.date)} · ${T.dash.daysOld(daysOld(s.date, today))}`),
            h('small', { class: 'muted' }, s.items.map((i) => `${i.name} x${i.qty}`).join(', '))),
          h('div', { class: 'right' }, h('strong', { class: 'num' }, fmt(s.balanceC)), h('small', { class: 'muted num block' }, `${T.records.total2} ${fmt(s.totalC)}`)),
          h('button', { class: 'btn secondary small', type: 'button', onclick: () => openReceive({ target: { saleNo: s.no }, who: g.name, owedC: s.balanceC, onDone: refresh }) }, T.dash.payThis)))),
      pays.length ? h('h3', null, T.dash.history) : null,
      pays.length ? h('div', null, pays.slice(0, 20).map((p) =>
        h('div', { class: 'kv' }, h('span', null, niceDate(p.date) + ' · ' + niceTime(p.time) + ' · ' + (p.method === 'qr' ? T.records.method.qr : p.method === 'cash' ? T.records.method.cash : T.records.method.other)), h('strong', { class: 'num' }, fmt(p.amountC))))) : null),
    { label: g.name });
}

function termsBox(g, refresh) {
  const limit = h('input', { class: 'text-input', id: 'term-limit', type: 'number', inputmode: 'decimal', min: '0', step: '1', value: g.limitC ? String(g.limitC / 100) : '' });
  const date = h('input', { class: 'text-input', id: 'term-date', type: 'date', value: g.promise });
  async function save() {
    const limitC = limit.value.trim() === '' ? 0 : toCentavos(limit.value);
    if (limitC == null || limitC < 0) { toast(T.terms.bad, 'bad'); return; }
    if (!await requirePin()) return;
    await setCustomerTerms(g.ckey, g.name, { limitC, promise: date.value });
    toast(T.terms.saved, 'ok');
    closeTopSheet();
    refresh();
  }
  return h('details', { class: 'terms', id: 'terms' },
    h('summary', null, T.terms.title),
    h('div', { class: 'stack' },
      g.limitC || g.promise ? h('p', { class: 'muted' }, T.terms.now(g.limitC ? fmt(g.limitC) : '', g.promise ? niceDate(g.promise) : '')) : null,
      h('label', { class: 'label', for: 'term-limit' }, T.terms.limit), limit,
      h('label', { class: 'label', for: 'term-date' }, T.terms.promise), date,
      h('button', { class: 'btn wide', type: 'button', id: 'term-save', onclick: save }, T.terms.save)));
}

function showReminder(g) {
  let lang = 'tl';
  const area = h('textarea', { class: 'text-input msg', rows: '6', 'aria-label': T.remind.message });
  const chips = new Map();
  const setLang = (l) => { lang = l; area.value = reminderText({ lang, name: g.name, owedC: g.total }); for (const [k, b] of chips) { b.classList.toggle('on', k === l); b.setAttribute('aria-pressed', String(k === l)); } };
  for (const l of ['tl', 'en']) chips.set(l, h('button', { class: 'chip', type: 'button', 'aria-pressed': 'false', onclick: () => setLang(l) }, T.remind[l]));
  async function copy() {
    try { await navigator.clipboard.writeText(area.value); toast(T.remind.copied, 'ok'); }
    catch { area.select(); toast(T.remind.copyFail, 'bad'); }
  }
  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' }, h('h2', null, T.remind.title), h('button', { class: 'pbtn', type: 'button', title: T.common.back, 'aria-label': T.common.back, onclick: closeTopSheet }, icon('close', 22))),
      h('div', { class: 'label' }, T.remind.lang),
      h('div', { class: 'row' }, [...chips.values()]),
      h('div', { class: 'label' }, T.remind.message),
      area,
      h('button', { class: 'btn big wide', type: 'button', onclick: copy }, T.remind.copy),
      g.phone ? h('a', { class: 'btn secondary wide', href: 'sms:' + g.phone, onclick: () => { try { navigator.clipboard.writeText(area.value); } catch { /* ignore */ } } }, T.dash.sms) : null),
    { label: T.remind.title });
  setLang(lang);
}
