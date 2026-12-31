// The ONLY file that talks to IndexedDB. Screens call these functions and never touch the database directly.
// Keeping it in one place means we can add optional cloud sync later without rewriting the screens.
//
// Stores:  sales (key: no)   menu (key: id)   expenses (key: id)   meta (key: key)
//          customers (key: ckey)  = people who have utang (name + optional phone)
//          payments (key: uid)    = money received later for utang (one row per payment, each can cover several sales)
// A sale keeps its own copy of each item's name, price and cost at that moment (old sales never change).
//          refunds (key: uid)     = every time money/items went back: kind 'return' (items refunded) or 'void' (whole sale cancelled)
// A sale also keeps: paidC (money kept so far), balanceC (still owed), unpaid (1 while balanceC > 0),
//   payC0 (what was paid at the moment of the sale), returnedC (value of items refunded), refundedC (cash handed back),
//   returns [] (the refunds, for the detail screen), voidReason/voidTs when voided (status 'cancelled').
// Version 2 upgrade: sales saved by version 1 get the new fields filled in; nothing is lost.

import { cleanPhoto } from './photo.js';
import { cleanName, customerKey, cleanPhone, planReturn, EXPENSE_CATS, cleanPlatform, cleanBp, discountC, DISC_TYPES, cleanParts, stockLines, isCombo, cleanCashier, promoC, PROMO_MODES, MAX_TIP_C, serviceC, cleanChanges } from './sales.js';
import { isYmd } from './dates.js';
import { DATA_STORES, SAVED_META } from './backup.js';
import { FOOD_CATS, guessCat } from './sales.js';

// The internal name stays as it was, so data saved by the earlier version of the app is not lost.
const DB_NAME = 'grace-paresan-pos';
const DB_VERSION = 3; // 3 = open table orders, cash drawer count, Pares Payatas menu

// [name, price in centavos, category], in the order shown on the Sell screen.
// The first 24 come from the Pares Payatas menu board; the owner can change any of them in Paninda.
export const BOARD_MENU = [
  ['Beef Classic Pares', 9900, 'pares'], ['Beef Pata Bulalo', 9900, 'pares'], ['Bagnet', 9900, 'pares'], ['Beef Mami', 8900, 'mami'],
  ['Sizzling Pares', 15900, 'sizzling'], ['Pares con Lechon', 16900, 'sizzling'], ['Sizzling Liempo', 13900, 'sizzling'], ['Sizzling Pork Chop', 13900, 'sizzling'],
  ['Sizzling Pares Fried Chicken', 16900, 'sizzling'], ['Sizzling Fried Chicken', 13900, 'sizzling'], ['Sizzling Hungarian Sausage', 13900, 'sizzling'], ['Sizzling Hotdog', 12900, 'sizzling'],
  ['Sizzling Sisig', 13900, 'sizzling'], ['Sizzling Burger Steak', 10900, 'sizzling'], ['Garlic Buttered Shrimp', 20900, 'sizzling'], ['Sizzling Kare Kare', 15900, 'sizzling'],
  ['Sizzling Salmon Belly', 15900, 'sizzling'], ['Special Pancit Guisado', 10900, 'mami'],
  ['Bangsilog', 10900, 'silog'], ['Hotsilog', 9900, 'silog'], ['Tapsilog', 10900, 'silog'], ['Porksilog', 10900, 'silog'], ['Chicksilog', 10900, 'silog'], ['Tosilog', 10900, 'silog'],
];
export const DEFAULT_MENU = [
  ...BOARD_MENU,
  ['Pares with Kanin', 8500, 'pares'],
  ['Pares Overload', 13000, 'pares'],
  ['Pares Mami', 8000, 'mami'],
  ['Goto', 5000, 'mami'],
  ['Lugaw', 2500, 'mami'],
  ['Kanin', 1500, 'kanin'],
  ['Sinangag', 2000, 'kanin'],
  ['Itlog', 1500, 'extra'],
  ["Tokwa't Baboy", 5000, 'extra'],
  ['Chicharon Bulaklak', 7000, 'extra'],
  ['Lechon Kawali', 8000, 'extra'],
  ['Bone Marrow', 6000, 'extra'],
  ['Siomai (4 pcs)', 3000, 'extra'],
  ['Lumpiang Toge', 1500, 'extra'],
  ['Extra Sabaw', 1000, 'extra'],
  ['Chili Garlic', 500, 'extra'],
  ['Softdrink Mismo', 2000, 'inumin'],
  ['Bottled Softdrink', 2500, 'inumin'],
  ['Gulaman', 2000, 'inumin'],
  ['Iced Tea', 2000, 'inumin'],
  ['Juice', 1500, 'inumin'],
  ['Bottled Water', 1500, 'inumin'],
  ['Takeout Container', 500, 'iba'],
];

// A device that already has the earlier menu gets the board items. A price the owner changed is left alone.
function addBoardMenu(store) {
  const req = store.getAll();
  req.onsuccess = () => {
    const byName = new Map(req.result.map((m) => [m.name.toLowerCase(), m]));
    for (const [old, name, was, priceC] of [['beef pares', 'Beef Classic Pares', 7000, 9900], ['bulalo', 'Beef Pata Bulalo', 15000, 9900], ['beef mami', 'Beef Mami', 6000, 8900]]) {
      const m = byName.get(old);
      if (!m || m.priceC !== was || (old !== name.toLowerCase() && byName.has(name.toLowerCase()))) continue;
      byName.delete(old);
      byName.set(name.toLowerCase(), { ...m, name, priceC });
    }
    const placed = new Set();
    BOARD_MENU.forEach(([name, priceC, cat], i) => {
      const old = byName.get(name.toLowerCase());
      const row = old ? { ...old, sort: i + 1 } : { id: 'pp' + (i + 1), name, priceC, costC: null, hidden: false, sort: i + 1, cat, stock: null, soldOut: false };
      placed.add(row.id);
      store.put(row);
    });
    for (const m of byName.values()) if (!placed.has(m.id)) store.put({ ...m, sort: (m.sort || 0) + 100 });
  };
}

// Gives a menu item from an older version the new fields (category, stock, sold out).
export function upgradeMenuItem(m) {
  if (m.cat !== undefined && m.stock !== undefined && m.soldOut !== undefined) return m;
  return { ...m, cat: m.cat || guessCat(m.name), stock: m.stock ?? null, soldOut: !!m.soldOut };
}

// Gives a sale from an older version the fields the newer screens expect.
export function upgradeSale(s) {
  if (s.returns && s.payC0 !== undefined) return s;
  const later = (s.payments || []).reduce((n, p) => n + p.amountC, 0);
  return { ...s, payC0: s.payC0 ?? Math.max(0, (s.paidC || 0) - later), returns: s.returns || [], returnedC: s.returnedC || 0, refundedC: s.refundedC || 0 };
}

// The starter menu: used the first time the app opens and after "Reset all".
function seedMenu(menu) {
  DEFAULT_MENU.forEach(([name, priceC, cat], i) => {
    menu.put({ id: 'm' + (i + 1), name, priceC, costC: null, hidden: false, sort: i + 1, cat, stock: null, soldOut: false });
  });
}

let opening = null;

export function openDb() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) { reject(new Error('NO_IDB')); return; }
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { reject(e); return; }
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      const tx = req.transaction;
      if (ev.oldVersion < 1) {
        const sales = db.createObjectStore('sales', { keyPath: 'no' });
        sales.createIndex('uid', 'uid', { unique: true }); // a sale can only be saved once
        sales.createIndex('date', 'date');
        sales.createIndex('unpaid', 'unpaid'); // 1 = still owes money: lets the utang list open fast however many sales exist
        db.createObjectStore('menu', { keyPath: 'id' });
        db.createObjectStore('expenses', { keyPath: 'id' });
        db.createObjectStore('meta', { keyPath: 'key' });
        db.createObjectStore('customers', { keyPath: 'ckey' });
        const pays = db.createObjectStore('payments', { keyPath: 'uid' }); // uid = one tap on "Tanggapin ang Bayad": can only be saved once
        pays.createIndex('ckey', 'ckey');
        pays.createIndex('date', 'date');
        seedMenu(tx.objectStore('menu'));
      }
      if (ev.oldVersion < 3) {
        db.createObjectStore('orders', { keyPath: 'id' }); // open table orders: eaten first, paid later
        db.createObjectStore('cash', { keyPath: 'id' }); // cash drawer count, one row per shift
        if (ev.oldVersion >= 1) addBoardMenu(tx.objectStore('menu'));
      }
      if (ev.oldVersion < 2) {
        tx.objectStore('expenses').createIndex('date', 'date');
        const refunds = db.createObjectStore('refunds', { keyPath: 'uid' });
        refunds.createIndex('date', 'date');
        refunds.createIndex('saleNo', 'saleNo');
        if (ev.oldVersion >= 1) { // fill the new fields on sales saved by version 1
          const cur = tx.objectStore('sales').openCursor();
          cur.onsuccess = () => {
            const c = cur.result;
            if (!c) return;
            c.update(upgradeSale(c.value));
            c.continue();
          };
        }
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error('OPEN_FAILED'));
    req.onblocked = () => reject(new Error('BLOCKED'));
  });
  opening.catch(() => { opening = null; });
  return opening;
}

// request -> promise. "soft" = an error here does not cancel the whole transaction (we handle it).
const rq = (request, soft) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = (ev) => {
    if (soft) { ev.preventDefault(); ev.stopPropagation(); }
    reject(request.error);
  };
});

function run(stores, mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    let out;
    t.oncomplete = () => resolve(out);
    t.onabort = () => reject(t.error || new Error('ABORTED'));
    Promise.resolve().then(() => fn(t)).then((v) => { out = v; }, (err) => {
      try { t.abort(); } catch { /* already finished */ }
      reject(err);
    });
  }));
}

export function localParts(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

// Who is on the cash register right now ('' when the shop does not list cashiers).
const actor = async (t) => cleanCashier((await rq(t.objectStore('meta').get('cashier')))?.value);

// Adds one line to the history of stock and price edits, inside the same transaction as the edit itself.
async function logChange(t, entry) {
  const meta = t.objectStore('meta');
  const by = await actor(t);
  const list = (await rq(meta.get('changes')))?.value || [];
  list.push({ ts: Date.now(), ...entry, ...(by ? { by } : {}) });
  await rq(meta.put({ key: 'changes', value: cleanChanges(list) }));
}
export const getChanges = async () => cleanChanges(await getMeta('changes')).reverse(); // newest first

// Saves one sale. The number is given inside the same transaction, so two sales never share a number.
// input: { uid, ts, date, time, items, totalC, cashC, customer?, phone?, status? }  (all money in centavos)
//   cashC >= totalC  -> paid in full, the rest is change (sukli)
//   cashC <  totalC  -> partial or full utang: a customer name is required, the rest is owed
// A second save of the same sale (double tap) is ignored: returns { duplicate: true }.
export function saveSale(input) {
  const { totalC, cashC } = input;
  if (!Number.isInteger(totalC) || totalC <= 0 || !Number.isInteger(cashC) || cashC < 0) return Promise.reject(new Error('BAD_AMOUNT'));
  // Tip / service charge came in with the cash (or QR) amount: the bill is paid from what is left after it.
  const tipC = input.tipC == null ? 0 : input.tipC;
  if (!Number.isInteger(tipC) || tipC < 0 || tipC > MAX_TIP_C || cashC < tipC) return Promise.reject(new Error('BAD_AMOUNT'));
  const billCashC = cashC - tipC;
  const paidC = Math.min(billCashC, totalC);
  const balanceC = totalC - paidC;
  const changeC = Math.max(0, billCashC - totalC);
  const status = input.status || 'ok';
  const customer = balanceC > 0 ? cleanName(input.customer) : '';
  if (balanceC > 0 && !customer) return Promise.reject(new Error('CUSTOMER_REQUIRED'));
  const ckey = customer ? customerKey(customer) : null;
  const phone = cleanPhone(input.phone);
  const deliv = input.orderType === 'deliv';
  const platform = deliv ? cleanPlatform(input.platform) : '';
  if (deliv && (balanceC > 0 || !platform || input.orderId)) return Promise.reject(new Error('BAD_AMOUNT')); // a delivery is paid in full by the platform: no utang, no table
  let tipExtra = {};
  if (tipC > 0) {
    const svc = input.tipKind === 'service';
    if (deliv || balanceC > 0 || (svc && serviceC(totalC, input.svcBp) !== tipC)) return Promise.reject(new Error('BAD_AMOUNT')); // tips only with a full payment; a service charge must match its rate
    tipExtra = { tipC, tipKind: svc ? 'service' : 'tip', ...(svc ? { svcBp: input.svcBp } : {}) };
  }
  // Senior/PWD discount: the total must be exactly the items minus 20% of the covered part, so nothing can be saved out of step.
  const discType = DISC_TYPES.includes(input.discType) ? input.discType : '';
  let discExtra = {};
  if (discType) {
    const grossC = sumC(input.items);
    const promo = discType === 'promo';
    const mode = PROMO_MODES.includes(input.discMode) ? input.discMode : '';
    const baseC = promo ? grossC : Math.min(grossC, Number.isInteger(input.discBaseC) && input.discBaseC > 0 ? input.discBaseC : grossC);
    const discC = promo ? promoC(grossC, mode, input.discVal) : discountC(baseC);
    if (deliv || input.orderId || discC <= 0 || totalC !== grossC - discC) return Promise.reject(new Error('BAD_AMOUNT'));
    discExtra = { discType, discC, grossC, discBaseC: baseC, discId: cleanPlatform(input.discId), ...(promo ? { discMode: mode, discVal: input.discVal } : {}) };
  } else if (totalC !== sumC(input.items)) return Promise.reject(new Error('BAD_AMOUNT')); // without a discount the total is exactly what the items cost
  const sale = {
    ...discExtra,
    ...tipExtra,
    ...(cleanCashier(input.cashier) ? { cashier: cleanCashier(input.cashier) } : {}),
    uid: input.uid, ts: input.ts, date: input.date, time: input.time,
    items: input.items.map((i) => (i.note ? { ...i, note: cleanNote(i.note) } : i)),
    totalC, cashC, changeC, paidC, balanceC, customer: customer || null, ckey, payments: [],
    method: deliv || (input.method === 'qr' && balanceC === 0) ? 'qr' : 'cash', via: deliv ? platform : input.method === 'qr' && balanceC === 0 ? String(input.via || '').slice(0, 30) : '',
    payC0: paidC, returns: [], returnedC: 0, refundedC: 0,
    orderType: deliv ? 'deliv' : input.orderType === 'take' ? 'take' : input.orderType === 'dine' ? 'dine' : '',
    ...(deliv ? { platform, commBp: cleanBp(input.commBp) } : {}),
    tag: String(input.tag || '').replace(/\s+/g, ' ').trim().slice(0, 30),
    unpaid: status === 'ok' && balanceC > 0 ? 1 : 0, status,
  };
  return run(['sales', 'meta', 'customers', 'menu', 'orders'], 'readwrite', async (t) => {
    const sales = t.objectStore('sales');
    const meta = t.objectStore('meta');
    const counter = await rq(meta.get('saleCounter'));
    const last = await new Promise((res, rej) => {
      const r = sales.openKeyCursor(null, 'prev');
      r.onsuccess = () => res(r.result ? r.result.key : 0);
      r.onerror = () => rej(r.error);
    });
    const no = Math.max(counter ? counter.value : 0, last) + 1;
    // Daily queue number (Order #1, #2 ... starts again every day) so the cook and the customer can call it out. Cancelled sales keep theirs.
    const today = await rq(sales.index('date').getAll(sale.date));
    const q = today.reduce((m, s) => Math.max(m, s.q || 0), 0) + 1;
    try {
      await rq(sales.add({ ...sale, no, q }), true);
    } catch (e) {
      if (e && e.name === 'ConstraintError') {
        const dup = await rq(sales.index('uid').get(sale.uid));
        return { duplicate: true, no: dup ? dup.no : null };
      }
      throw e;
    }
    if (input.orderId) { // paying a table order: its food was already taken from stock when it was ordered
      const orders = t.objectStore('orders');
      const order = await rq(orders.get(input.orderId));
      if (!order || order.status !== 'open') throw new Error('ORDER_GONE');
      if (order.totalC !== totalC) throw new Error('ORDER_CHANGED');
      await rq(orders.delete(input.orderId));
    } else {
      await takeStock(t.objectStore('menu'), sale.items); // throws OUT_OF_STOCK: the whole sale is then cancelled, nothing is saved
    }
    await rq(meta.put({ key: 'saleCounter', value: no }));
    if (ckey) {
      const store = t.objectStore('customers');
      const old = await rq(store.get(ckey));
      await rq(store.put({ ...(old || {}), ckey, name: customer, phone: phone || (old && old.phone) || '' }));
    }
    return { no, q, paidC, balanceC, changeC, customer: customer || null };
  });
}

// ---------- open table orders (bayad mamaya) ----------
// { id, ticket, ts, date, time, status: 'open' | 'cancelled', tag, orderType, items, totalC, ops, removed, cancelReason, cancelTs, cancelDate }
const cleanNote = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
const cleanTag = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
const sumC = (items) => items.reduce((n, i) => n + i.priceC * i.qty, 0);
const cleanItems = (items) => items.filter((i) => Number.isInteger(i.qty) && i.qty > 0)
  .map((i) => ({ id: i.id, name: i.name, priceC: i.priceC, costC: i.costC ?? null, qty: i.qty, note: cleanNote(i.note), ...(cleanParts(i.parts) ? { parts: cleanParts(i.parts) } : {}) }));

// One line per food. A food ordered again keeps its first price; both notes are kept.
function mergeItems(base, extra) {
  const out = base.map((i) => ({ ...i }));
  for (const x of extra) {
    const found = out.find((i) => i.id === x.id);
    if (!found) { out.push({ ...x }); continue; }
    found.qty += x.qty;
    if (x.note && !String(found.note || '').split('; ').includes(x.note)) found.note = cleanNote([found.note, x.note].filter(Boolean).join('; '));
  }
  return out;
}

export function getOrders() {
  return run(['orders'], 'readonly', async (t) => (await rq(t.objectStore('orders').getAll())).sort((a, b) => a.ts - b.ts));
}
export function getOrder(id) {
  return run(['orders'], 'readonly', (t) => rq(t.objectStore('orders').get(id)));
}

// New order for a table. When that table already has an open order, the food is added to it.
// Returns { order, added, merged, duplicate }.
// autoName(ticket) names an order left blank (shops without tables).
export function saveOpenOrder({ id, items, orderType, tag, autoName, ts = Date.now() }) {
  const added = cleanItems(items);
  const name = cleanTag(tag);
  if (!added.length) return Promise.reject(new Error('BAD_AMOUNT'));
  if (!name && !autoName) return Promise.reject(new Error('NEED_TAG'));
  return run(['orders', 'menu', 'meta'], 'readwrite', async (t) => {
    const store = t.objectStore('orders');
    const all = await rq(store.getAll());
    const done = all.find((o) => o.id === id || (o.ops || []).includes(id));
    if (done) return { order: done, added: [], merged: false, duplicate: true };
    await takeStock(t.objectStore('menu'), added);
    const same = name ? all.find((o) => o.status === 'open' && o.tag.toLowerCase() === name.toLowerCase()) : null;
    if (same) {
      same.items = mergeItems(same.items, added);
      same.totalC = sumC(same.items);
      same.ops = [...(same.ops || []), id];
      await rq(store.put(same));
      return { order: same, added, merged: true };
    }
    const meta = t.objectStore('meta');
    const counter = await rq(meta.get('ticketCounter'));
    const ticket = (counter ? counter.value : 0) + 1;
    await rq(meta.put({ key: 'ticketCounter', value: ticket }));
    const order = { id, ticket, ts, ...localParts(ts), status: 'open', tag: name || cleanTag(autoName(ticket)), orderType: orderType === 'take' ? 'take' : 'dine', items: added, totalC: sumC(added), ops: [id], removed: [] };
    await rq(store.put(order));
    return { order, added, merged: false };
  });
}

export function addToOpenOrder({ id, items, opId }) {
  const added = cleanItems(items);
  if (!added.length) return Promise.reject(new Error('BAD_AMOUNT'));
  return run(['orders', 'menu'], 'readwrite', async (t) => {
    const store = t.objectStore('orders');
    const order = await rq(store.get(id));
    if (!order || order.status !== 'open') throw new Error('ORDER_GONE');
    if ((order.ops || []).includes(opId)) return { order, added: [], duplicate: true };
    await takeStock(t.objectStore('menu'), added);
    order.items = mergeItems(order.items, added);
    order.totalC = sumC(order.items);
    order.ops = [...(order.ops || []), opId];
    await rq(store.put(order));
    return { order, added };
  });
}

// Takes food off an open order (all of it when "all" is true). A reason is required and stays on record.
export function removeFromOpenOrder({ id, itemId, qty = 1, all = false, reason }) {
  const why = cleanNote(reason);
  if (!why) return Promise.reject(new Error('REASON_REQUIRED'));
  return run(['orders', 'menu'], 'readwrite', async (t) => {
    const store = t.objectStore('orders');
    const order = await rq(store.get(id));
    if (!order || order.status !== 'open') throw new Error('ORDER_GONE');
    const gone = [];
    order.items = order.items.map((i) => {
      if (!all && i.id !== itemId) return i;
      const n = all ? i.qty : Math.min(qty, i.qty);
      gone.push({ ...i, qty: n });
      return { ...i, qty: i.qty - n };
    }).filter((i) => i.qty > 0);
    if (!gone.length) throw new Error('BAD_AMOUNT');
    const ts = Date.now();
    await giveStock(t.objectStore('menu'), gone);
    order.removed = [...(order.removed || []), ...gone.map((i) => ({ name: i.name, qty: i.qty, priceC: i.priceC, ts, reason: why }))];
    if (!order.items.length) Object.assign(order, { status: 'cancelled', cancelReason: why, cancelTs: ts, cancelDate: localParts(ts).date });
    else order.totalC = sumC(order.items);
    await rq(store.put(order));
    return { order, removed: gone };
  });
}

// ---------- cash drawer (kaha) ----------
// One row per shift: { id, openTs, closeTs (null = still open), openC, addC, takeC, countedC (null = not counted), note }
export function getShifts() {
  return run(['cash'], 'readonly', async (t) => (await rq(t.objectStore('cash').getAll())).sort((a, b) => b.openTs - a.openTs));
}
export function saveShift(row) {
  const money = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  if (!row.id || !Number.isFinite(row.openTs)) return Promise.reject(new Error('BAD_SHIFT'));
  const clean = { id: String(row.id), openTs: row.openTs, closeTs: Number.isFinite(row.closeTs) ? row.closeTs : null, openC: money(row.openC), addC: money(row.addC), takeC: money(row.takeC),
    countedC: Number.isInteger(row.countedC) && row.countedC >= 0 ? row.countedC : null, note: cleanNote(row.note) };
  return run(['cash'], 'readwrite', async (t) => {
    const store = t.objectStore('cash');
    if (clean.closeTs == null && (await rq(store.getAll())).some((x) => x.closeTs == null && x.id !== clean.id)) throw new Error('ALREADY_OPEN');
    await rq(store.put(clean));
    return clean;
  });
}

// ---------- stock (Natitira) ----------
// Lowers the stock of counted foods. Nothing is changed if any food is sold out or short.
async function takeStock(menu, items) {
  const short = [];
  const rows = [];
  for (const it of items) { // a combo that the owner marked "Ubos na" itself is also refused
    if (!cleanParts(it.parts)) continue;
    const row = await rq(menu.get(it.id));
    if (row && row.soldOut) short.push({ name: row.name, left: 0 });
  }
  for (const it of stockLines(items.map((i) => ({ ...i, parts: cleanParts(i.parts) })))) { // a combo takes the stock of each of its parts
    const row = await rq(menu.get(it.id));
    if (!row) continue; // food was removed from the menu: the sale still goes through
    const m = upgradeMenuItem(row);
    if (m.soldOut) short.push({ name: m.name, left: 0 });
    else if (m.stock != null && it.qty > m.stock) short.push({ name: m.name, left: m.stock });
    rows.push([m, it.qty]);
  }
  if (short.length) { const e = new Error('OUT_OF_STOCK'); e.items = short; throw e; }
  for (const [m, qty] of rows) if (m.stock != null) await rq(menu.put({ ...m, stock: m.stock - qty }));
}

// Gives stock back (void, or a refund the owner chose to put back). Foods that are no longer counted or no longer exist are skipped.
async function giveStock(menu, lines) {
  for (const it of stockLines(lines.map((i) => ({ ...i, parts: cleanParts(i.parts) })))) {
    const row = await rq(menu.get(it.id));
    if (!row) continue;
    const m = upgradeMenuItem(row);
    if (m.stock != null) await rq(menu.put({ ...m, stock: Math.min(MAX_STOCK, m.stock + it.qty) }));
  }
}

// { id, add } adds portions (starts counting if it was not counted). { id, set } sets the exact number (null = stop counting).
// Adding portions also clears "Ubos na".
export function adjustStock({ id, add, set, why }) {
  return run(['menu', 'meta'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const row = await rq(store.get(id));
    if (!row) throw new Error('NOT_FOUND');
    const m = upgradeMenuItem(row);
    let stock = m.stock;
    if (set !== undefined) {
      if (set !== null && (!Number.isInteger(set) || set < 0 || set > MAX_STOCK)) throw new Error('BAD_STOCK');
      stock = set;
    } else {
      if (!Number.isInteger(add) || add <= 0 || add > MAX_STOCK) throw new Error('BAD_STOCK');
      stock = Math.min(MAX_STOCK, (m.stock || 0) + add);
    }
    const out = { ...m, stock, soldOut: (stock != null && stock > 0) || (set === undefined) ? false : m.soldOut };
    await rq(store.put(out));
    const reason = cleanName(why || '');
    if (stock !== m.stock) await logChange(t, { id, name: out.name, what: 'stock', from: m.stock, to: stock, ...(reason ? { why: reason } : {}) });
    return out;
  });
}

// The "Paubos na" number for one food (null = use the usual one).
export function setLowAt(id, lowAt) {
  return run(['menu'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const row = await rq(store.get(id));
    if (!row) throw new Error('NOT_FOUND');
    if (lowAt !== null && (!Number.isInteger(lowAt) || lowAt < 0 || lowAt > MAX_STOCK)) throw new Error('BAD_STOCK');
    const out = { ...upgradeMenuItem(row), lowAt };
    await rq(store.put(out));
    return out;
  });
}

// "Ubos na" on or off for one food (for foods that are not counted, or to stop selling what is left).
export function setSoldOut(id, soldOut) {
  return run(['menu'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const row = await rq(store.get(id));
    if (!row) throw new Error('NOT_FOUND');
    const out = { ...upgradeMenuItem(row), soldOut: !!soldOut };
    await rq(store.put(out));
    return out;
  });
}

// Hide/show a product on the Sell screen without deleting it or changing its sales history.
export function setMenuHidden(id, hidden) {
  return run(['menu'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const row = await rq(store.get(id));
    if (!row) throw new Error('NOT_FOUND');
    const out = { ...upgradeMenuItem(row), hidden: !!hidden };
    await rq(store.put(out));
    return out;
  });
}

// Adds the usual paresan foods and drinks that are not on the menu yet (matched by name). Returns how many were added.
export function addStarterItems() {
  return run(['menu'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const all = await rq(store.getAll());
    const have = new Set(all.map((x) => x.name.toLowerCase()));
    let sort = Math.max(0, ...all.map((x) => x.sort));
    let n = 0;
    for (const [name, priceC, cat] of DEFAULT_MENU) {
      if (have.has(name.toLowerCase())) continue;
      sort += 1; n += 1;
      await rq(store.put({ id: 'm' + Date.now().toString(36) + n, name, priceC, costC: null, hidden: false, sort, cat, stock: null, soldOut: false }));
    }
    return n;
  });
}

// Money received later for utang. amountC is in centavos.
//   { saleNo, amountC, uid }  -> pays that one sale
//   { ckey,   amountC, uid }  -> pays that person's oldest unpaid sales first
// The same uid can only be saved once (a double tap cannot take the money twice).
// Returns { duplicate: true } or { who, owedBefore, owedAfter, applied: [{ no, amountC }] }.
// owedAfter = everything that person still owes after this payment (all their sales).
export function receivePayment({ saleNo, ckey, amountC, method = 'cash', uid }) {
  return run(['sales', 'payments', 'customers', 'meta'], 'readwrite', async (t) => {
    const sales = t.objectStore('sales');
    const pays = t.objectStore('payments');
    if (await rq(pays.get(uid))) return { duplicate: true };
    if (!Number.isInteger(amountC) || amountC <= 0) throw new Error('BAD_AMOUNT');
    if (!['cash', 'qr'].includes(method)) throw new Error('BAD_METHOD');
    let targets;
    if (saleNo != null) {
      const s = await rq(sales.get(saleNo));
      targets = s ? [s] : [];
    } else {
      const open = await rq(sales.index('unpaid').getAll(1));
      targets = open.filter((s) => s.ckey === ckey).sort((a, b) => a.no - b.no);
    }
    targets = targets.filter((s) => s.status === 'ok' && s.balanceC > 0);
    const owedBefore = targets.reduce((sum, s) => sum + s.balanceC, 0);
    if (!targets.length || amountC > owedBefore) throw new Error('BAD_AMOUNT');
    const ts = Date.now();
    const { date, time } = localParts(ts);
    let left = amountC;
    const applied = [];
    const by = await actor(t);
    const signed = by ? { by } : {};
    for (const s of targets) {
      if (left <= 0) break;
      const pay = Math.min(left, s.balanceC);
      s.paidC += pay;
      s.balanceC -= pay;
      s.unpaid = s.balanceC > 0 ? 1 : 0;
      s.payments = [...(s.payments || []), { uid, ts, date, time, amountC: pay, method, ...signed }];
      await rq(sales.put(s));
      applied.push({ no: s.no, amountC: pay });
      left -= pay;
    }
    const known = await rq(t.objectStore('customers').get(targets[0].ckey));
    const who = (known && known.name) || targets[0].customer; // the newest spelling of the name
    await rq(pays.add({ uid, ckey: targets[0].ckey, name: who, ts, date, time, amountC, method, applied, ...signed }));
    // what this person still owes in total (even when only one sale was paid)
    const stillOpen = await rq(sales.index('unpaid').getAll(1));
    const owedAfter = stillOpen.filter((s) => s.ckey === targets[0].ckey).reduce((sum, s) => sum + s.balanceC, 0);
    if (owedAfter === 0 && known && known.promise) {
      const { promise, ...rest } = known;
      await rq(t.objectStore('customers').put(rest));
    }
    return { who, owedBefore, owedAfter, applied };
  });
}

// Every sale that still owes money, oldest first.
export function getUnpaidSales() {
  return run(['sales'], 'readonly', async (t) => {
    const rows = await rq(t.objectStore('sales').index('unpaid').getAll(1));
    return rows.map(upgradeSale).sort((a, b) => a.no - b.no);
  });
}

export function getCustomers() {
  return run(['customers'], 'readonly', (t) => rq(t.objectStore('customers').getAll()));
}

// Credit limit (centavos, 0 = none) and the date the person promised to pay ('' = none).
export function setCustomerTerms(ckey, name, { limitC = 0, promise = '' }) {
  if (!Number.isInteger(limitC) || limitC < 0 || (promise && !/^\d{4}-\d{2}-\d{2}$/.test(promise))) return Promise.reject(new Error('BAD_AMOUNT'));
  return run(['customers'], 'readwrite', async (t) => {
    const store = t.objectStore('customers');
    const { limitC: _l, promise: _p, ...old } = (await rq(store.get(ckey))) || { ckey, name, phone: '' };
    await rq(store.put({ ...old, ...(limitC ? { limitC } : {}), ...(promise ? { promise } : {}) }));
  });
}

// Fixes a sale that was recorded as Cash but paid by QR, or the other way round. Only a fully paid sale of
// today with nothing returned, so a drawer that was already counted and closed never changes.
export function changeTender(saleNo, method, via = '') {
  if (method !== 'cash' && method !== 'qr') return Promise.reject(new Error('BAD_AMOUNT'));
  return run(['sales'], 'readwrite', async (t) => {
    const store = t.objectStore('sales');
    const row = await rq(store.get(saleNo));
    if (!row || !canChangeTender(upgradeSale(row), localParts(Date.now()).date)) throw new Error('CANNOT_CHANGE');
    const got = row.totalC + (row.tipC || 0);
    await rq(store.put({ ...row, method, via: method === 'qr' ? String(via).slice(0, 30) : '', cashC: got, changeC: 0 }));
  });
}

export function canChangeTender(s, today) {
  return !!s && s.status === 'ok' && s.date === today && s.balanceC === 0 && !s.customer && s.orderType !== 'deliv'
    && !(s.payments && s.payments.length) && !(s.returns && s.returns.length) && !s.returnedC;
}

// Payments received for utang, newest first. Pass a ckey to see one person's payments.
export function getPayments(ckey) {
  return run(['payments'], 'readonly', async (t) => {
    const store = t.objectStore('payments');
    const rows = ckey ? await rq(store.index('ckey').getAll(ckey)) : await rq(store.getAll());
    return rows.sort((a, b) => b.ts - a.ts);
  });
}

// from/to are "YYYY-MM-DD" (inclusive). No arguments = every sale. Newest first.
export function getSales(from, to) {
  return run(['sales'], 'readonly', async (t) => {
    const store = t.objectStore('sales');
    const rows = from && to
      ? await rq(store.index('date').getAll(IDBKeyRange.bound(from, to)))
      : await rq(store.getAll());
    return rows.map(upgradeSale).sort((a, b) => b.no - a.no);
  });
}

// The first (oldest) sale or expense date, without reading every sale. null when there is none.
export function firstDate() {
  return run(['sales', 'expenses'], 'readonly', async (t) => {
    const first = (name) => new Promise((res, rej) => {
      const r = t.objectStore(name).index('date').openKeyCursor(null, 'next');
      r.onsuccess = () => res(r.result ? r.result.key : null);
      r.onerror = () => rej(r.error);
    });
    const dates = (await Promise.all([first('sales'), first('expenses')])).filter(Boolean).sort();
    return dates[0] || null;
  });
}

export function countSales() {
  return run(['sales'], 'readonly', (t) => rq(t.objectStore('sales').count()));
}

export function getMenu() {
  return run(['menu'], 'readonly', async (t) => {
    const rows = (await rq(t.objectStore('menu').getAll())).map(upgradeMenuItem);
    return rows.sort((a, b) => a.sort - b.sort);
  });
}

export function getMeta(key) {
  return run(['meta'], 'readonly', async (t) => {
    const row = await rq(t.objectStore('meta').get(key));
    return row ? row.value : undefined;
  });
}

export function delMeta(key) {
  return run(['meta'], 'readwrite', (t) => rq(t.objectStore('meta').delete(key)));
}
export function setMeta(key, value) {
  return run(['meta'], 'readwrite', (t) => rq(t.objectStore('meta').put({ key, value })));
}


// Infer a legacy sale's tender only when its entire saved collection history is one known method.
// Mixed or incomplete histories are intentionally not guessed.
export function inferLegacySaleTenderMethod(sale) {
  const methods = new Set();
  const initial = Math.max(0, sale.payC0 || 0);
  if (initial > 0) methods.add(['cash', 'qr'].includes(sale.method) ? sale.method : 'unknown');
  for (const p of (sale.payments || [])) {
    if (!(p.amountC > 0)) continue;
    methods.add(['cash', 'qr'].includes(p.method) ? p.method : 'unknown');
  }
  return methods.size === 1 && (methods.has('cash') || methods.has('qr')) ? [...methods][0] : null;
}

// Allocate an actual refund proportionally across the remaining tender components.
// All values are integer centavos; any rounding centavo is assigned by largest remainder.
export function refundTenderSplit(sale, refundC) {
  let ambiguousPrior = false;
  const prior = (sale.returns || []).reduce((a, r) => {
    if (Number.isInteger(r.cashRefundC) || Number.isInteger(r.qrRefundC) || Number.isInteger(r.unclassifiedRefundC)) {
      const cash = r.cashRefundC || 0; const qr = r.qrRefundC || 0; const unknown = r.unclassifiedRefundC || 0;
      if (cash + qr + unknown === (r.refundC || 0)) { a.cash += cash; a.qr += qr; a.unknown += unknown; }
      else { a.unknown += r.refundC || 0; ambiguousPrior = true; }
    } else {
      const method = inferLegacySaleTenderMethod(sale);
      if (method) a[method] += r.refundC || 0;
      else { a.unknown += r.refundC || 0; ambiguousPrior = true; }
    }
    return a;
  }, { cash: 0, qr: 0, unknown: 0 });
  const initial = Math.max(0, sale.payC0 || 0);
  const gross = {
    cash: sale.method === 'cash' ? initial : 0,
    qr: sale.method === 'qr' ? initial : 0,
    unknown: ['cash', 'qr'].includes(sale.method) ? 0 : initial,
  };
  for (const p of (sale.payments || [])) {
    if (p.method === 'cash') gross.cash += Math.max(0, p.amountC || 0);
    else if (p.method === 'qr') gross.qr += Math.max(0, p.amountC || 0);
    else gross.unknown += Math.max(0, p.amountC || 0);
  }
  const parts = ambiguousPrior
    ? { cash: 0, qr: 0, unknown: Math.max(0, gross.cash + gross.qr + gross.unknown - prior.cash - prior.qr - prior.unknown) }
    : {
        cash: Math.max(0, gross.cash - prior.cash),
        qr: Math.max(0, gross.qr - prior.qr),
        unknown: Math.max(0, gross.unknown - prior.unknown),
      };
  const available = parts.cash + parts.qr + parts.unknown;
  const amount = Math.max(0, refundC);
  if (!amount) return { cashRefundC: 0, qrRefundC: 0, unclassifiedRefundC: 0 };
  // Allocate only against documented remaining tender. Any excess (or a refund
  // with no traceable original tender) stays Unclassified instead of being guessed.
  const allocatable = Math.min(amount, available);
  if (!available) return { cashRefundC: 0, qrRefundC: 0, unclassifiedRefundC: amount };
  const raw = ['cash', 'qr', 'unknown'].map((k) => ({ key: k, exact: allocatable * parts[k] / available }));
  const out = Object.fromEntries(raw.map(x => [x.key, Math.floor(x.exact)]));
  const remainder = allocatable - Object.values(out).reduce((a, b) => a + b, 0);
  raw.sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)));
  for (let i = 0; i < remainder; i++) out[raw[i % raw.length].key]++;
  out.unknown += amount - allocatable;
  return { cashRefundC: out.cash, qrRefundC: out.qr, unclassifiedRefundC: out.unknown };
}

// ---------- refunds and void ----------

// Refund some items of a sale. picks: [{ id, qty }]. reason is required.
// The value first reduces what the customer still owes; only extra paid money is handed back (see planReturn).
// The same uid can only be saved once. Returns { duplicate: true } or { refundC, valueC, owedAfterC, debtCutC, no }.
export function returnItems({ saleNo, picks, reason, uid, restock = false }) {
  const why = String(reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!why) return Promise.reject(new Error('REASON_REQUIRED'));
  return run(['sales', 'refunds', 'menu', 'meta'], 'readwrite', async (t) => {
    const sales = t.objectStore('sales');
    const refunds = t.objectStore('refunds');
    if (await rq(refunds.get(uid))) return { duplicate: true };
    const raw = await rq(sales.get(saleNo));
    const sale = raw ? upgradeSale(raw) : null;
    if (!sale || sale.status !== 'ok') throw new Error('NOT_ALLOWED');
    const plan = planReturn(sale, picks);
    const tender = refundTenderSplit(sale, plan.refundC);
    const ts = Date.now();
    const { date, time } = localParts(ts);
    const by = await actor(t);
    const signed = by ? { by } : {};
    sale.returnedC += plan.valueC;
    sale.paidC -= plan.refundC;
    sale.refundedC += plan.refundC;
    sale.balanceC = plan.owedAfterC;
    sale.unpaid = sale.balanceC > 0 ? 1 : 0;
    sale.returns = [...sale.returns, { uid, ts, date, time, items: plan.lines, valueC: plan.valueC, refundC: plan.refundC, ...tender, reason: why, restock: !!restock, ...signed }];
    await rq(sales.put(sale));
    if (restock) await giveStock(t.objectStore('menu'), plan.lines);
    await rq(refunds.add({ uid, kind: 'return', saleNo, customer: sale.customer, method: null, ...tender, ...(sale.commBp ? { platform: sale.platform, commBp: sale.commBp } : {}), ...(sale.cashier ? { cashier: sale.cashier } : {}), ts, date, time, items: plan.lines, valueC: plan.valueC, costC: plan.costC, refundC: plan.refundC, reason: why, ...signed }));
    return { no: saleNo, refundC: plan.refundC, valueC: plan.valueC, owedAfterC: plan.owedAfterC, debtCutC: plan.debtCutC };
  });
}

// Cancel a whole sale. It stays in Talaan, marked Na-void, and is left out of every total.
// A sale that already has a refund cannot be voided (same as AnyJuanPOS). Money received so far is handed back.
// Returns { duplicate: true } or { no, refundC }.
export function voidSale({ saleNo, reason, uid }) {
  const why = String(reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!why) return Promise.reject(new Error('REASON_REQUIRED'));
  return run(['sales', 'refunds', 'menu', 'meta'], 'readwrite', async (t) => {
    const sales = t.objectStore('sales');
    const refunds = t.objectStore('refunds');
    if (await rq(refunds.get(uid))) return { duplicate: true };
    const raw = await rq(sales.get(saleNo));
    const sale = raw ? upgradeSale(raw) : null;
    if (!sale || sale.status !== 'ok') throw new Error('NOT_ALLOWED');
    if (sale.returnedC > 0) throw new Error('HAS_RETURNS');
    const ts = Date.now();
    const { date, time } = localParts(ts);
    const refundC = sale.paidC;
    const tipC = sale.tipC || 0; // the tip / service charge goes back with the bill: a void means the sale did not happen
    const tender = refundTenderSplit(sale, refundC);
    const by = await actor(t);
    if (by) sale.voidBy = by;
    sale.status = 'cancelled';
    sale.voidReason = why;
    sale.voidTs = ts;
    sale.voidRefundC = refundC;
    sale.refundedC += refundC;
    sale.paidC = 0;
    sale.balanceC = 0;
    sale.unpaid = 0;
    await rq(sales.put(sale));
    await giveStock(t.objectStore('menu'), sale.items); // a cancelled sale: the food was not really sold
    await rq(refunds.add({ uid, kind: 'void', saleNo, customer: sale.customer, method: null, ...tender, ...(sale.commBp ? { platform: sale.platform, commBp: sale.commBp } : {}), ...(sale.cashier ? { cashier: sale.cashier } : {}), ts, date, time, items: [], valueC: 0, costC: 0, refundC, ...(tipC ? { tipC, tipMethod: sale.method } : {}), reason: why, ...(by ? { by } : {}) }));
    return { no: saleNo, refundC, tipC };
  });
}

export function getRefunds(from, to) {
  return run(['refunds', 'sales'], 'readonly', async (t) => {
    const store = t.objectStore('refunds');
    const rows = from && to ? await rq(store.index('date').getAll(IDBKeyRange.bound(from, to))) : await rq(store.getAll());
    // Older refund rows predate the method field. Resolve their original tender
    // from the saved sale, including sales outside the selected report period.
    const sales = t.objectStore('sales');
    const methods = new Map();
    return Promise.all(rows.map(async (r) => {
      if (r.method) return r;
      if (!methods.has(r.saleNo)) methods.set(r.saleNo, rq(sales.get(r.saleNo)).then((s) => s ? inferLegacySaleTenderMethod(upgradeSale(s)) : null));
      return { ...r, method: await methods.get(r.saleNo) };
    }));
  });
}

// ---------- utang payments in a period (for Buod) ----------
export function getPaymentsBetween(from, to) {
  return run(['payments'], 'readonly', (t) => rq(t.objectStore('payments').index('date').getAll(IDBKeyRange.bound(from, to))));
}

// ---------- expenses ----------
// { id, category, amountC, date, note, ts }
export function getExpenses(from, to) {
  return run(['expenses'], 'readonly', async (t) => {
    const store = t.objectStore('expenses');
    const rows = from && to ? await rq(store.index('date').getAll(IDBKeyRange.bound(from, to))) : await rq(store.getAll());
    return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.ts - a.ts));
  });
}

export function saveExpense(e) {
  if (!EXPENSE_CATS.includes(e.category)) return Promise.reject(new Error('BAD_CATEGORY'));
  if (!Number.isInteger(e.amountC) || e.amountC <= 0) return Promise.reject(new Error('BAD_AMOUNT'));
  if (!isYmd(e.date)) return Promise.reject(new Error('BAD_DATE'));
  const row = { id: e.id, category: e.category, amountC: e.amountC, date: e.date, note: String(e.note ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 100), ts: e.ts || Date.now(), fromDrawer: e.fromDrawer !== false };
  return run(['expenses'], 'readwrite', async (t) => { await rq(t.objectStore('expenses').put(row)); return row; });
}

export function deleteExpense(id) {
  return run(['expenses'], 'readwrite', (t) => rq(t.objectStore('expenses').delete(id)));
}

// ---------- menu ----------
// { id, name, priceC, costC (null = not set), hidden, sort, cat, stock (null = not counted), soldOut }
const MAX_STOCK = 9999;
function cleanMenuItem(m) {
  const name = String(m.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!name) throw new Error('NEED_NAME');
  if (!Number.isInteger(m.priceC) || m.priceC <= 0 || m.priceC > 99999999) throw new Error('BAD_PRICE');
  if (m.costC != null && (!Number.isInteger(m.costC) || m.costC < 0 || m.costC > 99999999)) throw new Error('BAD_COST');
  if (m.stock !== undefined && m.stock !== null && (!Number.isInteger(m.stock) || m.stock < 0 || m.stock > MAX_STOCK)) throw new Error('BAD_STOCK');
  if (m.lowAt != null && (!Number.isInteger(m.lowAt) || m.lowAt < 0 || m.lowAt > MAX_STOCK)) throw new Error('BAD_STOCK');
  const cat = FOOD_CATS.includes(m.cat) ? m.cat : guessCat(name);
  const parts = cleanParts(m.parts, m.id); // a combo: its cost and stock come from its parts, so none are kept on the combo itself
  return { id: m.id, name, priceC: m.priceC, costC: parts ? null : m.costC ?? null, hidden: !!m.hidden, sort: m.sort, cat, stock: parts ? null : m.stock, lowAt: parts ? null : m.lowAt, soldOut: !!m.soldOut, photo: cleanPhoto(m.photo), ...(parts ? { parts } : {}) };
}

export function saveMenuItem(m) {
  return run(['menu', 'meta'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const row = cleanMenuItem(m);
    const all = await rq(store.getAll());
    if (all.some((x) => x.id !== row.id && x.name.toLowerCase() === row.name.toLowerCase())) throw new Error('DUP_NAME');
    if (row.parts) { // every part must be an existing food that is not a combo itself (no combo inside a combo), and a combo with parts must have at least 2 pieces in all
      const bad = row.parts.some((p) => { const f = all.find((x) => x.id === p.id); return !f || isCombo(f); });
      if (bad || (row.parts.length === 1 && row.parts[0].qty < 2)) throw new Error('BAD_PARTS');
    }
    if (row.parts && all.some((x) => x.id !== row.id && isCombo(x) && x.parts.some((p) => p.id === row.id))) throw new Error('BAD_PARTS'); // a food used inside a combo cannot become a combo
    if (!all.some((x) => x.id === row.id)) row.sort = Math.max(0, ...all.map((x) => x.sort)) + 1; // new items go to the end
    else if (row.sort == null) row.sort = all.find((x) => x.id === row.id).sort;
    const old = all.find((x) => x.id === row.id);
    if (row.stock === undefined) row.stock = old && old.stock !== undefined ? old.stock : null; // not given = keep what is saved
    if (row.lowAt === undefined) row.lowAt = old && old.lowAt !== undefined ? old.lowAt : null; // same for the "paubos na" number
    await rq(store.put(row));
    const note = (what, from, to) => logChange(t, { id: row.id, name: row.name, what, from, to });
    if (!old) await note('added', null, row.priceC);
    else {
      if (old.name !== row.name) await note('name', old.name, row.name);
      if (old.priceC !== row.priceC) await note('price', old.priceC, row.priceC);
      if ((old.costC ?? null) !== (row.costC ?? null)) await note('cost', old.costC ?? null, row.costC ?? null);
      if ((old.stock ?? null) !== (row.stock ?? null)) await note('stock', old.stock ?? null, row.stock ?? null);
    }
    return row;
  });
}

export function deleteMenuItem(id) {
  return run(['menu', 'meta'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const old = await rq(store.get(id));
    await rq(store.delete(id));
    if (old) await logChange(t, { id, name: old.name, what: 'removed', from: old.priceC, to: null });
  });
}

// Moves one item up (-1) or down (+1) by swapping its place with the neighbour.
export function moveMenuItem(id, dir) {
  return run(['menu'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const all = (await rq(store.getAll())).sort((a, b) => a.sort - b.sort);
    const i = all.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= all.length) return false;
    [all[i].sort, all[j].sort] = [all[j].sort, all[i].sort];
    await rq(store.put(all[i])); await rq(store.put(all[j]));
    return true;
  });
}

// ---------- backup, restore, reset ----------
const ALL_STORES = ['sales', 'menu', 'expenses', 'customers', 'payments', 'refunds', 'orders', 'cash', 'meta'];

export function getSale(no) {
  return run(['sales'], 'readonly', async (t) => {
    const row = await rq(t.objectStore('sales').get(no));
    return row ? upgradeSale(row) : null;
  });
}

// Everything the owner would miss, in one read (one consistent snapshot). The PIN is left out on purpose.
export function exportAll() {
  return run([...DATA_STORES, 'meta'], 'readonly', async (t) => {
    const stores = {};
    for (const n of DATA_STORES) stores[n] = await rq(t.objectStore(n).getAll());
    const meta = {};
    for (const k of SAVED_META) { const row = await rq(t.objectStore('meta').get(k)); if (row) meta[k] = row.value; }
    return { stores, meta };
  });
}

// Replaces ALL data with a backup that checkBackup() already accepted. One transaction: if anything fails, nothing changes.
export function importAll({ stores, meta }) {
  return run(ALL_STORES, 'readwrite', async (t) => {
    for (const n of DATA_STORES) {
      const store = t.objectStore(n);
      await rq(store.clear());
      for (const row of stores[n]) {
        const clean = n === 'menu' ? { ...upgradeMenuItem(row), photo: cleanPhoto(row.photo) } : n === 'sales' ? upgradeSale(row) : row;
        store.put(clean); // queued, not awaited one by one (60,000 sales restore in seconds); a failed put aborts the whole transaction
      }
    }
    const m = t.objectStore('meta');
    for (const k of SAVED_META) { await rq(m.delete(k)); if (k in meta) await rq(m.put({ key: k, value: meta[k] })); }
    // the sale counter must never be behind the biggest sale number
    const top = stores.sales.reduce((m, r) => Math.max(m, r.no), 0); // not Math.max(...all): too many sales would overflow the call stack
    const c = await rq(m.get('saleCounter'));
    if (!c || c.value < top) await rq(m.put({ key: 'saleCounter', value: top }));
    await rq(m.put({ key: 'lastBackup', value: Date.now() }));
  });
}

// Wipes sales, gastos, utang, payments, refunds and the menu (the starter menu comes back). Keeps the PIN and the language.
export function resetAll() {
  return run(ALL_STORES, 'readwrite', async (t) => {
    for (const n of DATA_STORES) await rq(t.objectStore(n).clear());
    seedMenu(t.objectStore('menu'));
    const m = t.objectStore('meta');
    for (const k of ['saleCounter', 'ticketCounter', 'print', 'qr', 'lastBackup', 'shopList', 'changes']) await rq(m.delete(k));
    await rq(m.put({ key: 'installedAt', value: Date.now() }));
  });
}
