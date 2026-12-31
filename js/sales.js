// Pure helpers about sales, customers and utang (unpaid balances). No database, no screen: easy to test.
import { fmt } from './money.js';

export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
export const customerKey = (name) => cleanName(name).toLowerCase(); // "Aling  Nena" and "aling nena" are the same customer

// Keeps digits and a leading +. Returns '' when there is nothing usable (fewer than 5 digits).
export function cleanPhone(s) {
  const t = String(s ?? '').trim();
  const digits = t.replace(/\D/g, '');
  if (digits.length < 5) return '';
  return (t.startsWith('+') ? '+' : '') + digits.slice(0, 15);
}

// paid | partial | unpaid | cancelled
export function saleState(s) {
  if (s.status === 'cancelled') return 'cancelled';
  if (s.balanceC <= 0) return 'paid';
  return s.paidC > 0 ? 'partial' : 'unpaid';
}
// ---- foods: categories and stock ----
export const FOOD_CATS = ['pares', 'sizzling', 'silog', 'mami', 'kanin', 'inumin', 'extra', 'iba'];
export const CAT_ICONS = { all: 'basket', pares: 'ulam', sizzling: 'flame', silog: 'rice', mami: 'foods', kanin: 'rice', inumin: 'drink', extra: 'goods', iba: 'other' };
export const LOW_STOCK = 5; // at this many portions or fewer the screen says "Paubos na"
export function guessCat(name) {
  const n = String(name || '').toLowerCase();
  if (/sizzling|sisig/.test(n)) return 'sizzling';
  if (/silog/.test(n)) return 'silog';
  if (/mami|lugaw|goto|arroz|noodle|pancit/.test(n)) return 'mami';
  if (/pares|bulalo/.test(n)) return 'pares';
  if (/kanin|sinangag|rice/.test(n)) return 'kanin';
  if (/softdrink|tubig|water|juice|kape|iced|coke|royal|sprite|gulaman|inumin/.test(n)) return 'inumin';
  if (/itlog|tokwa|chicharon|marrow|siomai|lumpia|sabaw|chili|lechon|extra/.test(n)) return 'extra';
  if (/container|balot|plastic/.test(n)) return 'iba';
  return 'pares';
}
// ok | low | out  (a food that is not counted is "ok" unless marked Ubos na)
export const lowLimit = (m) => (Number.isInteger(m.lowAt) && m.lowAt >= 0 ? m.lowAt : LOW_STOCK); // this food's own number, or the usual 5
export function foodState(m) {
  if (m.soldOut || m.stock === 0) return 'out';
  if (m.stock != null && m.stock <= lowLimit(m)) return 'low';
  return 'ok';
}

// ---- expenses ----
export const EXPENSE_CATS = ['ingredients', 'grocery', 'gas', 'transport', 'packaging', 'utilities', 'other'];
// Sangkap and Grocery are already inside the food cost (puhunan), so they are not taken off again for net earnings.
export const IN_FOOD_COST = ['ingredients', 'grocery'];

// ---- refunds (same rules as AnyJuanPOS) ----
// returnedQty: how many of an item were already returned on this sale.
export function returnedQty(sale, id) {
  let n = 0;
  for (const r of sale.returns || []) for (const i of r.items) if (i.id === id) n += i.qty;
  return n;
}

// What a refund is worth BEFORE saving it (the screen shows this, db.js saves exactly the same numbers).
//  1. The value of the returned items first reduces what the customer still owes.
//  2. Only money paid beyond what they now owe is handed back as cash.
// picks: [{ id, qty }]  ->  { lines, valueC, costC (null if any cost is unknown), refundC, debtCutC, owedAfterC }
export function planReturn(sale, picks) {
  if (!picks || !picks.length) throw new Error('EMPTY');
  const seen = new Set();
  const lines = [];
  let valueC = 0; let costC = 0; let costKnown = true;
  for (const p of picks) {
    if (seen.has(p.id)) throw new Error('BAD_QTY');
    seen.add(p.id);
    const item = sale.items.find((i) => i.id === p.id);
    if (!item) throw new Error('NOT_IN_SALE');
    if (!Number.isInteger(p.qty) || p.qty <= 0) throw new Error('BAD_QTY');
    if (p.qty > item.qty - returnedQty(sale, p.id)) throw new Error('TOO_MANY');
    lines.push({ id: item.id, name: item.name, priceC: item.priceC, costC: item.costC ?? null, qty: p.qty, ...(item.parts ? { parts: item.parts } : {}) });
    valueC += item.priceC * p.qty;
    if (item.costC == null) costKnown = false; else costC += item.costC * p.qty;
  }
  const returnedBefore = sale.returnedC || 0;
  // A discounted sale (Senior/PWD) was paid less than its items add up to, so a return is worth the same share of what was paid.
  // The last piece gives back exactly what is left, so the centavos always add up.
  if (sale.grossC && sale.grossC !== sale.totalC) {
    const left = sale.items.every((i) => i.qty - returnedQty(sale, i.id) - (picks.find((p) => p.id === i.id)?.qty || 0) === 0);
    valueC = left ? sale.totalC - returnedBefore : Math.min(Math.round(valueC * sale.totalC / sale.grossC), sale.totalC - returnedBefore);
  }
  const net = sale.totalC - returnedBefore - valueC;   // what the sale is worth after this refund
  const owedBefore = Math.max(0, sale.totalC - returnedBefore - sale.paidC);
  const owed = net - sale.paidC;                       // negative = they paid more than the sale is now worth
  const refundC = Math.max(-owed, 0);
  const owedAfterC = Math.max(owed, 0);
  return { lines, valueC, costC: costKnown ? costC : null, refundC, owedAfterC, debtCutC: Math.max(0, owedBefore - owedAfterC) };
}

const ymdToDate = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d, 12); };

// Whole days between a "YYYY-MM-DD" date and today (never negative).
export function daysOld(ymd, todayYmd) {
  if (!ymd) return 0;
  return Math.max(0, Math.round((ymdToDate(todayYmd) - ymdToDate(ymd)) / 86400000));
}

// Group unpaid sales by customer. customers = rows from the customers store (for phone numbers).
// Returns { groups, total, count }. Biggest balance first.
export function groupUnpaid(sales, customers = []) {
  const phones = new Map(customers.map((c) => [c.ckey, c.phone || '']));
  const map = new Map();
  let total = 0; let count = 0;
  for (const s of sales) {
    if (s.status !== 'ok' || s.balanceC <= 0 || !s.ckey) continue;
    let g = map.get(s.ckey);
    if (!g) { g = { ckey: s.ckey, name: s.customer, phone: phones.get(s.ckey) || '', total: 0, count: 0, oldest: s.date, sales: [] }; map.set(s.ckey, g); }
    g.total += s.balanceC; g.count += 1; total += s.balanceC; count += 1;
    if (s.date < g.oldest) g.oldest = s.date;
    g.sales.push(s);
  }
  const groups = [...map.values()];
  for (const g of groups) { g.sales.sort((a, b) => a.no - b.no); g.name = g.sales[g.sales.length - 1].customer; } // newest spelling of the name
  groups.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return { groups, total, count };
}

// 'late' = past the promised date, 'old' = owing over 30 days, 'good' = has paid before and is neither, '' = new.
export function payerState({ oldest, promise, paidBefore, today }) {
  if (promise && promise < today) return 'late';
  if (oldest && daysOld(oldest, today) > 30) return 'old';
  return paidBefore ? 'good' : '';
}

// Centavos by which owing this much more would pass the person's limit (0 = within it, or no limit).
export function overLimitC({ limitC, owedC, addC }) {
  return limitC > 0 && addC > 0 ? Math.max(0, owedC + addC - limitC) : 0;
}

export function sortGroups(groups, how) {
  const list = [...groups];
  if (how === 'oldest') list.sort((a, b) => (a.oldest < b.oldest ? -1 : a.oldest > b.oldest ? 1 : b.total - a.total));
  else if (how === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
  else list.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return list;
}

// A friendly message the owner can edit, copy or send. lang: 'en' | 'tl'
export function reminderText({ lang = 'en', name = '', owedC = 0, shop = 'Pares Payatas' }) {
  const who = cleanName(name);
  const amount = fmt(owedC);
  if (lang === 'tl') {
    return `Magandang araw po${who ? ', ' + who : ''}! Paalala lang po mula sa ${shop}: may natitira pa po kayong balanse na ${amount}. Pakibayaran po kapag may pagkakataon na. Maraming salamat po!`;
  }
  return `Hi${who ? ' ' + who : ''}, this is a friendly reminder from ${shop}: you have an unpaid balance of ${amount}. Please let us know when you can settle it. Thank you!`;
}

// ---------- Delivery (GrabFood, Foodpanda ...) ----------
// The platform keeps a commission, so the shop does not really earn the full price. Each delivery sale remembers its own rate
// (commBp, in basis points: 1 500 = 15%) so changing the rate later never changes old sales.
export const MAX_PLATFORMS = 4;
export const DEFAULT_DELIVERY = [{ name: 'GrabFood', pct: 0 }, { name: 'Foodpanda', pct: 0 }, { name: 'Iba pa', pct: 0 }];
export const cleanPlatform = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30);
export const cleanBp = (v) => (Number.isInteger(v) && v >= 0 && v <= 10000 ? v : 0);
// "15", "15.5", "15,5" -> basis points. null when it is not a number from 0 to 100.
export function pctToBp(text) {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const bp = Math.round(parseFloat(t) * 100);
  return bp >= 0 && bp <= 10000 ? bp : null;
}
export const bpToPct = (bp) => String(cleanBp(bp) / 100);
// Commission in centavos for an amount at a rate. Always a whole number.
export const commissionC = (amountC, bp) => Math.round((amountC || 0) * cleanBp(bp) / 10000);
// Whatever was saved (or restored from a backup) becomes a short, safe list: [{ name, bp }], at least one.
export function cleanDelivery(v) {
  const list = Array.isArray(v) ? v : [];
  const out = [];
  for (const p of list.slice(0, MAX_PLATFORMS)) {
    if (!p || typeof p !== 'object') continue;
    const name = cleanPlatform(p.name);
    if (!name || out.some((o) => o.name.toLowerCase() === name.toLowerCase())) continue;
    out.push({ name, bp: cleanBp(p.bp) });
  }
  return out.length ? out : DEFAULT_DELIVERY.map((p) => ({ name: p.name, bp: p.pct }));
}
export const isDeliv = (s) => !!s && s.orderType === 'deliv';
// Commission still kept by the platform on one sale, after returns (same rounding as the Buod numbers).
export const saleCommissionC = (s) => (isDeliv(s)
  ? commissionC(s.totalC, s.commBp) - (s.returns || []).reduce((n, r) => n + commissionC(r.valueC, s.commBp), 0) : 0);

// ---------- Senior / PWD discount (20%, by law) ----------
export const DISCOUNT_BP = 2000;
export const DISC_TYPES = ['senior', 'pwd', 'promo'];
// Discount on the part of the order that belongs to the Senior/PWD (base, in centavos).
export const discountC = (baseC) => Math.round((baseC || 0) * DISCOUNT_BP / 10000);
// Promo / voucher / owner's own discount on the WHOLE order: a percent (basis points, 1..9900) or a fixed peso amount (centavos).
// 0 when the value is not usable or would make the order free. Senior/PWD stay at 20%.
export const PROMO_MODES = ['pct', 'flat'];
export function promoC(grossC, mode, val) {
  if (!Number.isInteger(grossC) || grossC <= 0 || !Number.isInteger(val) || val <= 0) return 0;
  const d = mode === 'pct' ? (val <= 9900 ? Math.round(grossC * val / 10000) : 0) : mode === 'flat' ? val : 0;
  return d > 0 && d < grossC ? d : 0;
}
// Tip or service charge: extra money handed over with the bill. It is not a sale (never in totals or profit); it belongs to the crew.
export const MAX_TIP_C = 100000000; // P1,000,000
export const MAX_SERVICE_BP = 3000;  // up to 30%
export const cleanServiceBp = (v) => (Number.isInteger(v) && v > 0 && v <= MAX_SERVICE_BP ? v : 0);
// Tables for "eat first, pay later". 0 = the shop has no tables: orders are kept by name or order number.
export const MAX_TABLES = 40;
export const DEFAULT_TABLES = 12;
// "Mesa 3" or "Table 3" (either language) -> 3. Any other name -> 0.
export const tableNumber = (tag) => Number(/^\s*(?:mesa|table)\s+(\d{1,3})\s*$/i.exec(tag || '')?.[1] || 0);
export const cleanTableCount = (v) => (Number.isInteger(v) && v >= 0 && v <= MAX_TABLES ? v : DEFAULT_TABLES);
export const serviceC = (totalC, bp) => (Number.isInteger(totalC) && totalC > 0 && cleanServiceBp(bp) ? Math.round(totalC * bp / 10000) : 0);
export const isDisc = (s) => !!s && DISC_TYPES.includes(s.discType) && s.discC > 0;

// ---------- Combo (several foods sold together for one price) ----------
// A combo is a menu item with parts: [{ id, qty }]. Its price is its own; its cost and "left" come from its parts, and a sale takes the
// stock of every part. A sale line keeps a copy of the parts (so history and returns do not depend on later menu changes).
export const MAX_PARTS = 6;
export const MAX_PART_QTY = 20;
export const isCombo = (m) => !!m && Array.isArray(m.parts) && m.parts.length > 0;
// Whatever comes in becomes a short, safe list, or null when there is nothing usable. A combo cannot contain itself.
export function cleanParts(parts, selfId = null) {
  if (!Array.isArray(parts)) return null;
  const out = [];
  for (const p of parts.slice(0, MAX_PARTS)) {
    if (!p || typeof p.id !== 'string' || !p.id || p.id === selfId || out.some((o) => o.id === p.id)) continue;
    if (!Number.isInteger(p.qty) || p.qty < 1 || p.qty > MAX_PART_QTY) continue;
    out.push({ id: p.id, qty: p.qty });
  }
  return out.length ? out : null;
}
// Cost of one combo = what its parts cost. null when any part is missing or has no cost yet (so profit shows "incomplete", never wrong).
export function comboCostC(m, byId) {
  let sum = 0;
  for (const p of m.parts) {
    const f = byId.get(p.id);
    if (!f || f.costC == null) return null;
    sum += f.costC * p.qty;
  }
  return sum;
}
// The menu as the Sell screen needs it: each combo gets the stock, sold-out flag and cost that follow from its parts.
export function effectiveMenu(menu) {
  const byId = new Map(menu.map((m) => [m.id, m]));
  return menu.map((m) => {
    if (!isCombo(m)) return m;
    let left = null; let out = false;
    for (const p of m.parts) {
      const f = byId.get(p.id);
      if (!f || isCombo(f) || f.soldOut || f.stock === 0 || (f.stock != null && f.stock < p.qty)) { out = true; continue; }
      if (f.stock != null) { const n = Math.floor(f.stock / p.qty); left = left == null ? n : Math.min(left, n); }
    }
    return { ...m, costC: comboCostC(m, byId), soldOut: out || !!m.soldOut, stock: out ? 0 : left };
  });
}
// Sale lines -> the foods whose stock really moves: a combo line becomes its parts. Same food from several lines is added together.
export function stockLines(lines) {
  const need = new Map();
  for (const it of lines) {
    for (const [id, qty] of isCombo(it) ? it.parts.map((p) => [p.id, p.qty * it.qty]) : [[it.id, it.qty]]) need.set(id, (need.get(id) || 0) + qty);
  }
  return [...need].map(([id, qty]) => ({ id, qty }));
}

// ---------- Cashier (who made the sale) ----------
// Not a login: the owner lists the names in Settings, and whoever is on the counter picks their name on the Sell screen.
export const MAX_CASHIERS = 8;
export const MAX_CHANGES = 2000; // the history of stock and price edits keeps this many, newest last
const CHANGE_KINDS = ['stock', 'price', 'cost', 'name', 'added', 'removed'];
export function cleanChanges(list) {
  return (Array.isArray(list) ? list : []).filter((c) => c && typeof c === 'object' && Number.isFinite(c.ts) && typeof c.name === 'string' && CHANGE_KINDS.includes(c.what)).slice(-MAX_CHANGES);
}
export const cleanCashier = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 20);
export function cleanCashiers(list) {
  const out = [];
  for (const v of Array.isArray(list) ? list : []) {
    const name = cleanCashier(v);
    if (name && !out.some((o) => o.toLowerCase() === name.toLowerCase())) out.push(name);
    if (out.length >= MAX_CASHIERS) break;
  }
  return out;
}
