// The numbers on the Buod screen. Pure maths on saved data (no database, no screen), so it is easy to test.
// All money is whole centavos.
//
//  Benta              = full value of the sales in the period − value of items returned in the period (void sales are left out)
//  Natanggap na Pera  = money paid at the sale + utang payments received − money handed back (refunds and voids)
//  Komisyon           = what the delivery platforms (GrabFood, Foodpanda ...) keep from delivery sales; it is NOT the shop's income
//  Tinatayang Tubo    = Benta − puhunan (estimated cost) of the food sold − komisyon
//  Netong Kita        = Tubo − gastos, EXCEPT Sangkap and Grocery (already inside the puhunan)
//  A food with no puhunan is never treated as 0: the profit is "hindi kumpleto" instead.
import { IN_FOOD_COST, commissionC, isDeliv, isDisc } from './sales.js';

// sales: sales dated in the period (any status)   refunds: refund events dated in the period
// payments: utang payments received in the period  expenses: expenses dated in the period
// menu: current menu (to tell whether ANY puhunan is set)   owedNowC: everything still owed (all time)
export function computeStats({ sales = [], refunds = [], payments = [], expenses = [], menu = [], owedNowC = 0 }) {
  const live = sales.filter((s) => s.status === 'ok');
  const returns = refunds.filter((r) => r.kind === 'return');

  const foods = new Map(); // id -> { id, name, qty, salesC, costC, unknownCostQty }
  const food = (id, name) => {
    if (!foods.has(id)) foods.set(id, { id, name, qty: 0, salesC: 0, costC: 0, unknownCostQty: 0 });
    return foods.get(id);
  };
  let soldC = 0; let costC = 0; let items = 0;

  for (const s of live) {
    soldC += s.totalC;
    for (const i of s.items) {
      const f = food(i.id, i.name);
      f.qty += i.qty; f.salesC += i.priceC * i.qty; items += i.qty;
      if (i.costC == null) f.unknownCostQty += i.qty;
      else { f.costC += i.costC * i.qty; costC += i.costC * i.qty; }
    }
  }
  let returnedC = 0;
  for (const r of returns) {
    returnedC += r.valueC;
    for (const i of r.items) {
      const f = food(i.id, i.name);
      f.qty -= i.qty; f.salesC -= i.priceC * i.qty; items -= i.qty;
      if (i.costC == null) f.unknownCostQty = Math.max(0, f.unknownCostQty - i.qty);
      else { f.costC -= i.costC * i.qty; costC -= i.costC * i.qty; }
    }
  }
  const salesC = soldC - returnedC;

  // Delivery: each platform keeps a commission, worked out with the rate saved on the sale itself. A return gives back its share.
  const platforms = new Map(); // name -> { name, count, salesC, commissionC }
  const plat = (name) => {
    if (!platforms.has(name)) platforms.set(name, { name, count: 0, salesC: 0, commissionC: 0 });
    return platforms.get(name);
  };
  for (const s of live) {
    if (!isDeliv(s)) continue;
    const p = plat(s.platform || '—');
    p.count += 1; p.salesC += s.totalC; p.commissionC += commissionC(s.totalC, s.commBp);
  }
  for (const r of returns) {
    if (!r.platform) continue;
    const p = plat(r.platform);
    p.salesC -= r.valueC; p.commissionC -= commissionC(r.valueC, r.commBp);
  }
  // Senior/PWD discounts given (already out of the sales total; shown so the owner can see what it cost)
  // Tips and service charge: money for the crew. Not a sale, never in totals or profit.
  const tipsC = sales.reduce((n, s) => n + (s.tipC || 0), 0);
  let discountC = 0; let discountCount = 0;
  for (const s of live) if (isDisc(s)) { discountC += s.discC; discountCount += 1; }
  // Cashiers: who made the sale. A return comes off the cashier who sold it (the refund record carries that name).
  const cashiers = new Map(); // name -> { name, count, salesC }
  const cash = (name) => {
    if (!cashiers.has(name)) cashiers.set(name, { name, count: 0, salesC: 0 });
    return cashiers.get(name);
  };
  for (const s of live) if (s.cashier) { const c = cash(s.cashier); c.count += 1; c.salesC += s.totalC; }
  for (const r of returns) if (r.cashier) cash(r.cashier).salesC -= r.valueC;
  const byCashier = [...cashiers.values()].sort((a, b) => b.salesC - a.salesC || a.name.localeCompare(b.name));
  const delivery = [...platforms.values()].sort((a, b) => b.salesC - a.salesC || a.name.localeCompare(b.name));
  const deliverySalesC = delivery.reduce((n, p) => n + p.salesC, 0);
  const commC = delivery.reduce((n, p) => n + p.commissionC, 0);
  const missing = new Set([...foods.values()].filter((f) => f.qty > 0 && f.unknownCostQty > 0).map((f) => f.name));

  const initialByTender = sales.reduce((a, s) => {
    const key = s.method === 'qr' ? 'qr' : s.method === 'cash' ? 'cash' : 'unknown';
    a[key] += s.payC0 || 0;
    return a;
  }, { cash: 0, qr: 0, unknown: 0 });
  const receivedByTender = payments.reduce((a, p) => {
    const key = p.method === 'qr' ? 'qr' : p.method === 'cash' ? 'cash' : 'unknown';
    a[key] += p.amountC || 0;
    return a;
  }, initialByTender);
  const refundedByTender = refunds.reduce((a, r) => {
    if (Number.isInteger(r.cashRefundC) || Number.isInteger(r.qrRefundC) || Number.isInteger(r.unclassifiedRefundC)) {
      const cash = r.cashRefundC || 0; const qr = r.qrRefundC || 0; const unknown = r.unclassifiedRefundC || 0;
      if (cash + qr + unknown === (r.refundC || 0)) { a.cash += cash; a.qr += qr; a.unknown += unknown; }
      else a.unknown += r.refundC || 0; // malformed split: preserve total, do not invent its tender
    } else if (r.method === 'cash' || r.method === 'qr') {
      a[r.method] += r.refundC || 0;
    } else {
      a.unknown += r.refundC || 0;
    }
    return a;
  }, { cash: 0, qr: 0, unknown: 0 });
  const cashOnlyC = receivedByTender.cash - refundedByTender.cash;
  const qrC = receivedByTender.qr - refundedByTender.qr;
  const unclassifiedC = receivedByTender.unknown - refundedByTender.unknown;
  const cashC = cashOnlyC + qrC + unclassifiedC;
  const handedBack = refunds.reduce((n, r) => n + (r.refundC || 0), 0);
  const voidCount = sales.filter((s) => s.status === 'cancelled').length;

  const expensesC = expenses.reduce((n, e) => n + e.amountC, 0);
  const expensesForNetC = expenses.filter((e) => !IN_FOOD_COST.includes(e.category)).reduce((n, e) => n + e.amountC, 0);

  const anyCostSet = menu.some((m) => m.costC != null);
  const complete = missing.size === 0;
  const profitC = complete ? salesC - costC - commC : null;
  const netC = complete ? profitC - expensesForNetC : null;

  const rows = [...foods.values()].filter((f) => f.qty !== 0 || f.salesC !== 0)
    .map((f) => ({ ...f, costC: f.unknownCostQty > 0 ? null : f.costC, profitC: f.unknownCostQty > 0 ? null : f.salesC - f.costC }))
    .sort((a, b) => b.salesC - a.salesC || a.name.localeCompare(b.name));

  return {
    salesC, tipsC, discountC, discountCount, commissionC: commC, deliverySalesC, delivery, byCashier, cashC, qrC, cashOnlyC, unclassifiedC, returnedC, handedBackC: handedBack, refundCount: returns.length, voidCount, expensesC, expensesForNetC, profitC, netC, owedNowC,
    count: live.length, items, rows,
    complete, anyCostSet, missing: [...missing].sort(),
    noSalesYet: live.length === 0 && returns.length === 0,
  };
}

// ---------- numbers for the graphs ----------
import { addDays, weekRange } from './dates.js';

const dayDiff = (a, b) => { const f = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 86400000); };

// Benta (after refunds) in small steps: by hour for one day, by day (up to 31 days), by week (up to 200 days), otherwise by month.
// Returns { kind: 'hour'|'day'|'week'|'month', points: [{ key, value }] }  (key = hour number, "YYYY-MM-DD" start date, or "YYYY-MM")
export function salesSeries({ sales = [], refunds = [], from, to }) {
  const live = sales.filter((s) => s.status === 'ok');
  const rets = refunds.filter((r) => r.kind === 'return');
  const hourOf = (t) => Math.min(23, Math.max(0, parseInt(String(t || '12:00').slice(0, 2), 10) || 0));
  if (from === to) return { kind: 'hour', points: hourSeries({ sales, refunds }).points.map(({ key, value }) => ({ key, value })) };
  const days = dayDiff(from, to) + 1;
  const kind = days <= 31 ? 'day' : days <= 200 ? 'week' : 'month';
  const bucket = (ymd) => (kind === 'day' ? ymd : kind === 'week' ? weekRange(ymd).from : ymd.slice(0, 7));
  const map = new Map();
  const first = bucket(from);
  if (kind === 'day') for (let d = from; d <= to; d = addDays(d, 1)) map.set(d, 0);
  else if (kind === 'week') for (let d = first; d <= to; d = addDays(d, 7)) map.set(d, 0);
  else {
    let [y, m] = from.split('-').map(Number); const end = to.slice(0, 7);
    for (;;) { const k = `${y}-${String(m).padStart(2, '0')}`; map.set(k, 0); if (k >= end) break; m += 1; if (m > 12) { m = 1; y += 1; } }
  }
  for (const s of live) { const k = bucket(s.date); if (map.has(k)) map.set(k, map.get(k) + s.totalC); }
  for (const r of rets) { const k = bucket(r.date); if (map.has(k)) map.set(k, map.get(k) - r.valueC); }
  return { kind, points: [...map].map(([key, value]) => ({ key, value })) };
}

// Benta (after refunds) and number of orders for each hour of the day, added up over every day given.
// points = the hours from the usual shop hours (6 AM to 9 PM), widened if something was sold outside them.
export function hourSeries({ sales = [], refunds = [] }) {
  const hourOf = (t) => Math.min(23, Math.max(0, parseInt(String(t || '12:00').slice(0, 2), 10) || 0));
  const vals = new Array(24).fill(0); const counts = new Array(24).fill(0);
  for (const s of sales) if (s.status === 'ok') { const h = hourOf(s.time); vals[h] += s.totalC; counts[h] += 1; }
  for (const r of refunds) if (r.kind === 'return') vals[hourOf(r.time)] -= r.valueC;
  let lo = 6; let hi = 21;
  vals.forEach((v, i) => { if (v !== 0 || counts[i]) { lo = Math.min(lo, i); hi = Math.max(hi, i); } });
  const points = [];
  for (let i = lo; i <= hi; i++) points.push({ key: i, value: vals[i], count: counts[i] });
  return { points, vals, counts };
}

// The busiest hour by number of orders (a tie goes to the bigger sales). null when there are too few sales to say.
export function peakHour(series, minOrders = 10) {
  const total = series.counts.reduce((a, b) => a + b, 0);
  if (total < minOrders) return null;
  let best = -1;
  series.counts.forEach((c, i) => { if (c > 0 && (best < 0 || c > series.counts[best] || (c === series.counts[best] && series.vals[i] > series.vals[best]))) best = i; });
  return best < 0 ? null : { hour: best, count: series.counts[best], salesC: series.vals[best] };
}

// The foods sold most (by number of orders), at most n.
export function topFoods(rows, n = 6) {
  return rows.filter((r) => r.qty > 0).sort((a, b) => b.qty - a.qty || b.salesC - a.salesC || a.name.localeCompare(b.name)).slice(0, n);
}

// Gastos added up by type, biggest first: [{ category, amountC }]
export function expensesByCategory(expenses) {
  const map = new Map();
  for (const e of expenses) map.set(e.category, (map.get(e.category) || 0) + e.amountC);
  return [...map].map(([category, amountC]) => ({ category, amountC })).sort((a, b) => b.amountC - a.amountC);
}
