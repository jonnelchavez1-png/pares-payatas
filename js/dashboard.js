// DASHBOARD (first part of Ulat): how the business is doing, in six cards and one simple graph.
// Every number comes from stats.js (the same maths as the other two parts), nothing is typed in or kept separately.
//   Benta = sales after refunds · Natanggap = money that came in · Gastos · Netong Kita = profit after gastos · Bilang ng Benta · Utang Ngayon
import { h, toast } from './ui.js';
import { icon } from './icons.js';
import { reportSwitch } from './reportnav.js';
import { currentRange, rangeText, dateBar } from './period.js';
import { safePrint, summaryNode } from './print.js';
import { fmt } from './money.js';
import { getUnpaidSales, getCustomers, getSales, getRefunds, getPaymentsBetween, getExpenses, getMenu, getMeta, localParts } from './db.js';
import { goalProgress, usePerDay, daysLeft } from './plan.js';
import { goalBar } from './goal.js';
import { groupUnpaid, foodState } from './sales.js';
import { computeStats, salesSeries, hourSeries, peakHour, topFoods, expensesByCategory } from './stats.js';
import { comparePeriod, pctChange } from './compare.js';
import { columnChart, barList } from './charts.js';
import { niceDate, isYmd } from './dates.js';
import { exportMonth, monthLabel } from './monthexport.js';
import { T } from './text.js';

const openState = {}; // which folded sections are open (kept while the page redraws)

export async function renderDashboard(root) {
  const refresh = () => renderDashboard(root);
  const rng = await currentRange();
  const { today, from, to, bad: badRange } = rng;

  const [unpaid, customers, menu] = await Promise.all([getUnpaidSales(), getCustomers(), getMenu()]);
  const all = groupUnpaid(unpaid, customers);
  const [sales, refunds, pays, expenses] = badRange ? [[], [], [], []] : await Promise.all([
    getSales(from, to), getRefunds(from, to), getPaymentsBetween(from, to), getExpenses(from, to)]);
  const st = computeStats({ sales, refunds, payments: pays, expenses, menu, owedNowC: all.total });
  const when = rangeText(rng);

  // ----- six cards: icon + short word + big number. Blue = benta, green = pera/kita, orange = gastos, red = utang -----
  const C = T.dash.cards; const S = T.dash.short;
  const netTxt = st.netC == null ? T.dash.incomplete : fmt(st.netC);
  const card = (id, tone, ic, label, value, hint, cls = '') => h('div', { class: `kcard tone-${tone} ${cls}`.trim(), 'data-card': id },
    h('span', { class: 'kcard-ic' }, icon(ic, 26)),
    h('span', { class: 'kcard-label' }, label),
    h('strong', { class: 'kcard-val num' }, value),
    hint ? h('small', { class: 'kcard-hint' }, hint) : null);
  const cmpSlot = h('div', { class: 'cmp-slot', id: 'cmp-slot' }); // filled in AFTER the page is shown, so a big history never slows the screen
  const salesCard = card('sales', 'blue', 'sell', C.sales, fmt(st.salesC), S.sales, 'hero');
  salesCard.append(cmpSlot);
  const cards = h('div', { class: 'kgrid' },
    salesCard,
    card('cash', 'green', 'cash', C.cash, fmt(st.cashC), (st.qrC !== 0 || st.unclassifiedC !== 0) ? S.split(fmt(st.cashOnlyC), fmt(st.qrC), fmt(st.unclassifiedC || 0)) : S.cashAll),
    card('expenses', 'orange', 'wallet', C.expenses, fmt(st.expensesC), ''),
    card('net', 'green', 'trend', C.net, netTxt, S.net, st.netC == null ? 'incomplete' : st.netC < 0 ? 'neg' : ''),
    card('count', 'blue', 'receipt', C.count, String(st.count), S.items(st.items)),
    h('a', { class: 'card-link', href: '#/utang', id: 'to-utang' }, card('owed', 'red', 'utang', C.owed, fmt(all.total), T.utang.open, all.total > 0 ? '' : 'calm')));

  const notes = [];
  if (badRange) notes.push(h('p', { class: 'note bad', role: 'alert' }, T.dash.badRange));
  else if (!st.complete && st.noSalesYet === false) notes.push(h('p', { class: 'note' }, st.anyCostSet ? T.dash.missingCosts(st.missing.join(', ')) : T.dash.noCosts));
  if (!badRange && st.complete) notes.push(h('p', { class: 'note muted' }, T.dash.netNote));

  // ----- the one simple graph: Benta, Natanggap, Gastos, Netong Kita side by side -----
  const compare = badRange ? null : barList({ title: T.dash.chartCompare, id: 'chart-compare', rows: [
    { key: 'sales', label: C.sales, value: Math.max(0, st.salesC), valueText: fmt(st.salesC), tone: 'blue' },
    { key: 'cash', label: C.cash, value: Math.max(0, st.cashC), valueText: fmt(st.cashC), tone: 'green' },
    { key: 'expenses', label: C.expenses, value: st.expensesC, valueText: fmt(st.expensesC), tone: 'orange' },
    { key: 'net', label: C.net, value: st.netC == null ? 0 : Math.abs(st.netC), valueText: netTxt, tone: st.netC != null && st.netC < 0 ? 'red' : 'green' },
  ] });

  // ----- more graphs (folded) -----
  const shortDay = (ymd) => { const [y, m, dd] = ymd.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString(T.locale, { month: 'short', day: 'numeric' }); };
  const series = salesSeries({ sales, refunds, from, to });
  const hours = hourSeries({ sales, refunds });
  const every = Math.max(1, Math.ceil(series.points.length / 6)); // about 6 labels under the bars
  const trendPoints = series.points.map((p, i) => {
    let label = ''; let full = '';
    if (series.kind === 'hour') { full = T.dash.chartHourLabel(p.key); label = i % every === 0 ? String(p.key % 12 || 12) + (p.key < 12 ? 'a' : 'p') : ''; }
    else if (series.kind === 'day') { full = niceDate(p.key); label = i % every === 0 ? String(parseInt(p.key.slice(8), 10)) : ''; }
    else if (series.kind === 'week') { full = shortDay(p.key); label = i % every === 0 ? shortDay(p.key) : ''; }
    else { const [yy, mm] = p.key.split('-').map(Number); full = new Date(yy, mm - 1, 1).toLocaleDateString(T.locale, { month: 'long', year: 'numeric' }); label = i % every === 0 ? new Date(yy, mm - 1, 1).toLocaleDateString(T.locale, { month: 'short' }) : ''; }
    return { ...p, label, full };
  });
  const trendTitle = { hour: T.dash.chartHour, day: T.dash.chartDay, week: T.dash.chartWeek, month: T.dash.chartMonth }[series.kind];
  const graphs = badRange ? null : h('div', { class: 'charts' },
    columnChart({ title: trendTitle, points: trendPoints, id: 'chart-trend' }),
    series.kind === 'hour' ? null : columnChart({ title: T.cmp.chartHours, id: 'chart-hours', points: hours.points.map((p, i) => ({ key: p.key, value: p.value, full: T.dash.chartHourLabel(p.key), label: i % 3 === 0 ? String(p.key % 12 || 12) + (p.key < 12 ? 'a' : 'p') : '' })) }),
    barList({ title: T.dash.chartTop, id: 'chart-top', rows: topFoods(st.rows).map((r) => ({ key: r.id, label: r.name, value: r.qty, valueText: T.dash.chartTopUnit(r.qty), note: fmt(r.salesC) })) }),
    barList({ title: T.dash.chartExp, id: 'chart-exp', tone: 'orange', rows: expensesByCategory(expenses).map((e) => ({ key: e.category, label: T.exp.cats[e.category] || e.category, value: e.amountC, valueText: fmt(e.amountC) })) }));

  // ----- foods that are running out (now, not only in this period) + the three best sellers: shown right under the cards -----
  const goalC = await getMeta('goalC');
  const goal = !badRange && from === today && to === today ? goalProgress({ goalC, salesC: st.salesC, count: st.count }) : null;
  const goalCard = goal ? goalBar(goal, { goalC, salesC: st.salesC, title: T.plan.goal.title }) : null;
  // how fast each counted food has been going: the last 7 days before today (today itself on a brand new shop)
  const ago = (n) => localParts(Date.now() - n * 86400000).date;
  let recent = await getSales(ago(7), ago(1));
  if (!recent.length) recent = await getSales(today, today);
  const perDay = usePerDay(recent);
  const forecast = (m) => {
    const d = daysLeft(m.stock, perDay.get(m.id));
    return d == null || d >= 8 || m.stock === 0 ? '' : d < 1 ? T.plan.forecast.today : T.plan.forecast.days(Math.floor(d));
  };
  const lowFoods = menu.filter((m) => !m.hidden && (foodState(m) !== 'ok' || forecast(m) === T.plan.forecast.today));
  const best = badRange ? [] : topFoods(st.rows, 3);
  const bestCard = best.length ? h('div', { class: 'card hl-card', id: 'best-sellers' },
    h('h3', { class: 'hl-title' }, icon('trend', 20), T.dash.topTitle),
    h('ol', { class: 'hl-list' }, best.map((r, i) => h('li', { 'data-id': r.id },
      h('b', { class: 'hl-rank' }, String(i + 1)), h('span', { class: 'hl-name' }, r.name), h('span', { class: 'hl-val num' }, T.dash.chartTopUnit(r.qty)))))) : null;
  const lowCard = lowFoods.length ? h('div', { class: 'card hl-card warn', id: 'stock-alert' },
    h('h3', { class: 'hl-title' }, icon('alert', 20), T.dash.lowTitle),
    h('ul', { class: 'hl-list' }, lowFoods.slice(0, 5).map((m) => h('li', { 'data-id': m.id },
      h('span', { class: 'hl-name' }, m.name, forecast(m) ? h('small', { class: 'muted forecast' }, forecast(m)) : null),
      foodState(m) === 'out' ? h('span', { class: 'tag out' }, T.dash.stockOut) : h('span', { class: 'tag low' }, T.dash.stockLow(m.stock))))),
    lowFoods.length > 5 ? h('small', { class: 'muted' }, T.dash.lowMore(lowFoods.length - 5)) : null) : null;
  const highlights = bestCard || lowCard ? h('div', { class: 'hl-grid' }, bestCard, lowCard) : null;

  // ----- busiest hour (from the sales already loaded: nothing more to read) -----
  const peak = badRange ? null : peakHour(hours);
  const peakCard = peak ? h('div', { class: 'card cmp-card peak-card', id: 'peak-card' },
    h('span', { class: 'cmp-ic' }, icon('clock', 24)),
    h('div', { class: 'cmp-body' }, h('small', { class: 'muted' }, T.cmp.peakTitle), h('strong', { class: 'cmp-big' }, T.cmp.hourRange(peak.hour))),
    h('span', { class: 'cmp-side muted num' }, T.cmp.peakOrders(peak.count))) : null;

  // ----- compared with before (the chip under the big Benta number) -----
  const cmpPlan = badRange ? null : comparePeriod({ period: rng.period, from, to, today, nowTime: localParts(Date.now()).time });
  async function fillCompare() {
    if (!cmpPlan) return;
    const [ps, pr] = await Promise.all([getSales(cmpPlan.from, cmpPlan.to), getRefunds(cmpPlan.from, cmpPlan.to)]);
    if (!cmpSlot.isConnected) return; // the person already moved on to another screen or period
    const cut = cmpPlan.cutoff;
    const pst = computeStats({ sales: cut ? ps.filter((x) => String(x.time) <= cut) : ps, refunds: cut ? pr.filter((x) => String(x.time) <= cut) : pr });
    const pct = pctChange(st.salesC, pst.salesC);
    const tone = pct == null ? 'same' : pct > 0 ? 'up' : pct < 0 ? 'down' : 'same';
    const mon = (ymd) => { const [yy, mm] = ymd.split('-').map(Number); return new Date(yy, mm - 1, 1).toLocaleDateString(T.locale, { month: 'long', year: 'numeric' }); };
    const sd = (ymd) => { const [yy, mm, dd] = ymd.split('-').map(Number); return new Date(yy, mm - 1, dd).toLocaleDateString(T.locale, { month: 'short', day: 'numeric' }); };
    const what = cmpPlan.kind === 'yesterday' ? (cut ? T.cmp.yestSame : T.cmp.yest)
      : cmpPlan.kind === 'day' ? niceDate(cmpPlan.from)
      : cmpPlan.kind === 'month' ? (cmpPlan.partial ? sd(cmpPlan.from) + '–' + Number(cmpPlan.to.slice(8)) : mon(cmpPlan.from))
      : cmpPlan.kind === 'year' ? cmpPlan.from.slice(0, 4) + (cmpPlan.partial ? ' · ' + T.cmp.upTo(sd(cmpPlan.to)) : '')
      : sd(cmpPlan.from) + ' – ' + sd(cmpPlan.to);
    cmpSlot.replaceChildren(h('div', { class: 'cmp-chip cmp-' + tone, id: 'compare-card', 'data-tone': tone },
      h('span', { class: 'cmp-arrow' }, icon(tone === 'up' ? 'trend' : tone === 'down' ? 'trenddown' : 'flat', 18)),
      h('strong', { class: 'num', id: 'cmp-pct' }, pct == null ? '—' : (pct > 0 ? '+' : '') + pct + '%'),
      h('span', { class: 'cmp-what muted' }, what),
      h('span', { class: 'cmp-prev num', id: 'cmp-prev' }, pst.salesC > 0 ? fmt(pst.salesC) : T.cmp.noBase)));
  }

  // ----- Delivery: what each app (GrabFood ...) sold, what it kept, and what the shop really gets -----
  const delivCard = badRange || !st.delivery.length ? null : h('div', { class: 'card deliv-card', id: 'delivery-card' },
    h('h3', { class: 'hl-title' }, icon('sell', 20), T.deliv.cardTitle),
    h('div', { class: 'deliv-table' },
      h('div', { class: 'deliv-row head' }, h('span', null, T.deliv.colApp), h('span', { class: 'r' }, T.deliv.salesLabel), h('span', { class: 'r' }, T.deliv.commLabel), h('span', { class: 'r' }, T.deliv.colNet)),
      ...st.delivery.map((p) => h('div', { class: 'deliv-row', 'data-platform': p.name },
        h('span', { class: 'deliv-name' }, p.name), h('span', { class: 'r num' }, fmt(p.salesC)), h('span', { class: 'r num' }, '−' + fmt(p.commissionC)), h('strong', { class: 'r num' }, fmt(p.salesC - p.commissionC)))),
      st.delivery.length > 1 ? h('div', { class: 'deliv-row total' },
        h('span', null, T.deliv.totalLabel), h('span', { class: 'r num' }, fmt(st.deliverySalesC)), h('span', { class: 'r num' }, '−' + fmt(st.commissionC)), h('strong', { class: 'r num' }, fmt(st.deliverySalesC - st.commissionC))) : null),
    h('small', { class: 'muted' }, T.deliv.cardNote));

  // ----- Cashiers: what each person at the counter sold (only when two or more names were used) -----
  const cashierCard = badRange || st.byCashier.length < 2 ? null : h('div', { class: 'card deliv-card cashier-card', id: 'cashier-card' },
    h('h3', { class: 'hl-title' }, icon('edit', 20), T.cashier.cardTitle),
    h('div', { class: 'deliv-table cashier-table' },
      h('div', { class: 'deliv-row head' }, h('span', null, T.cashier.colName), h('span', { class: 'r' }, T.cashier.colCount), h('span', { class: 'r' }, T.cashier.colSales)),
      ...st.byCashier.map((c) => h('div', { class: 'deliv-row', 'data-cashier': c.name },
        h('span', { class: 'deliv-name' }, c.name), h('span', { class: 'r num' }, String(c.count)), h('strong', { class: 'r num' }, fmt(c.salesC))))),
    h('small', { class: 'muted' }, T.cashier.cardNote));

  // ----- the whole month in one ZIP, for the accountant -----
  let exporting = false;
  async function doExport() {
    if (exporting) return;
    exporting = true;
    try { const r = await exportMonth(to); toast(r.ok ? T.monthx.done : T.monthx.none, r.ok ? 'ok' : undefined); } catch { toast(T.monthx.fail, 'bad'); }
    exporting = false;
  }
  const exportCard = badRange || !isYmd(to) ? null : h('div', { class: 'card export-card', id: 'month-export' },
    h('h3', null, T.monthx.title), h('p', { class: 'muted small' }, T.monthx.hint),
    h('button', { class: 'btn secondary wide', type: 'button', id: 'export-month', onclick: doExport }, icon('download', 20), T.monthx.btn(monthLabel(to))));

  // ----- quiet extra numbers (folded) -----
  const metric = (id, label, value, hint, cls = '') => h('div', { class: 'stat metric ' + cls, 'data-card': id },
    h('span', { class: 'metric-name' }, h('span', { class: 'stat-label' }, label), hint ? h('small', { class: 'muted' }, hint) : null),
    h('strong', { class: 'stat-val num' }, value));
  const Hn = T.dash.hints;
  const profitTxt = st.profitC == null ? T.dash.incomplete : fmt(st.profitC);
  const more = h('div', { class: 'metrics' },
    metric('cashonly', T.dash.cashOnly, fmt(st.cashOnlyC), ''),
    metric('qr', C.qr, fmt(st.qrC), Hn.qr),
    ...(st.tipsC ? [metric('tips', T.tip.metric, fmt(st.tipsC), T.tip.metricHint)] : []),
    ...(st.discountC ? [metric('discount', T.disc.given, '−' + fmt(st.discountC), T.disc.givenHint(st.discountCount))] : []),
    ...(st.commissionC ? [metric('commission', T.deliv.commLabel, '−' + fmt(st.commissionC), T.deliv.commHint)] : []),
    metric('profit', C.profit, profitTxt, Hn.profit, st.profitC == null ? 'incomplete' : st.profitC < 0 ? 'neg' : ''),
    metric('items', C.items, String(st.items), ''));

  // ----- per food -----
  const table = st.rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', null, h('tr', null, [T.dash.colFood, T.dash.colQty, T.dash.colSales, T.dash.colCost, T.dash.colProfit].map((x, i) => h('th', { class: i ? 'r' : '' }, x)))),
    h('tbody', null, st.rows.map((r) => h('tr', { 'data-food': r.name },
      h('td', null, r.name), h('td', { class: 'r num' }, String(r.qty)), h('td', { class: 'r num' }, fmt(r.salesC)),
      h('td', { class: 'r num' }, r.costC == null ? '—' : fmt(r.costC)), h('td', { class: 'r num' }, r.profitC == null ? '—' : fmt(r.profitC))))))) : h('p', { class: 'empty-state' }, T.dash.noSales);

  // folded section: a tap on the title opens it (works without scripts too)
  function fold(id, title, right, body, cls = '') {
    const d = h('details', { class: 'acc ' + cls, id: 'acc-' + id },
      h('summary', { class: 'acc-sum' }, h('span', { class: 'acc-title' }, title), right ? h('span', { class: 'acc-right num' }, right) : null, icon('chevron', 20)),
      h('div', { class: 'acc-body' }, body));
    d.open = !!openState[id];
    d.addEventListener('toggle', () => { openState[id] = d.open; });
    return d;
  }

  root.replaceChildren(h('section', { class: 'page report' },
    reportSwitch('dashboard'),
    dateBar(rng, refresh),
    h('div', { class: 'row between period-row' },
      h('p', { class: 'period-label', role: 'status', 'aria-label': T.dash.periodLabel }, h('strong', null, when)),
      h('button', { class: 'pbtn', type: 'button', id: 'print-summary', title: T.print.printSummary, 'aria-label': T.print.printSummary, onclick: () => safePrint((cfg) => summaryNode({ st, owedC: all.total, label: when }, cfg)) }, icon('print', 22))),
    goalCard, cards, peakCard, highlights, delivCard, cashierCard, compare, ...notes,
    h('div', { class: 'folds' },
      graphs ? fold('graphs', T.dash.graphsTitle, '', graphs) : null,
      fold('more', T.dash.moreTitle, '', more),
      fold('foods', T.dash.perFood, '', table)),
    exportCard));
  fillCompare().catch(() => { /* only a nice-to-have */ });
}
