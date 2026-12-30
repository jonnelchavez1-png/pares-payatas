// BENTA (sell) screen: food buttons, the running order, "Mamaya" (pay later, per table) and "Bayad".
// Phones and narrow screens: a bar at the bottom always shows the count and the total; tapping it opens the order.
// Wide landscape tablets: the order sits at the side.
// Food buttons keep the same place every day (the order set in Paninda), so the cashier learns where they are.
import { h, toast, openSheet, closeTopSheet, confirmSheet, menuButton, sheetOpen } from './ui.js';
import { icon } from './icons.js';
import { fmt } from './money.js';
import { getMenu, saveSale, getCustomers, getOrders, addToOpenOrder, saveOpenOrder, localParts, getSales, countSales } from './db.js';
import { counterMode } from './pin.js';
import { openGuide, guideSeen, markGuideSeen } from './guide.js';
import { FOOD_CATS, CAT_ICONS, foodState, effectiveMenu, isCombo, saleState, tableNumber } from './sales.js';
import { showSale } from './records.js';
import { openPayment } from './pay.js';
import { openHold, showSlipDone, newUid, stockMessage, renderTables } from './orders.js';
import { getQr } from './qr.js';
import { saleDoneNode } from './done.js';
import { autoPrint } from './print.js';
import { sellSwitch, tablesOn, tableFirst, deliveryList, cashierList, currentCashier, setCurrentCashier } from './sellnav.js';
import { T } from './text.js';
import { productPhoto } from './product-images.js';

const DRAFT_KEY = 'grace-paresan.draft'; // internal name, kept from the earlier version
const UNSENT_KEY = 'grace-paresan.unsent'; // food picked for a table and not yet sent
const UNSENT_MAX_MS = 12 * 60 * 60 * 1000; // older than this is from another day: forgotten
const MAX_QTY = 99;

const draft = new Map(); // menu id -> { qty, note }  (the new order)
const extra = new Map(); // the same, for food being added to a table that already has an order
let target = null;       // { id, tag } while adding to a table; { tag } (no id) for a table's first order
let takeout = false;     // restaurant: an order that has no table
let draftLoaded = false;
let search = '';
let catFilter = 'all';
let searchOpen = false; // the search box stays behind a magnifier until it is wanted

const TAP_GUARD_MS = 350;
const LAST_SALE_MS = 10 * 60 * 1000; // how long the last sale stays on the Benta screen
let hiddenSaleNo = 0;

const pack = (cart) => [...cart].map(([id, l]) => [id, l.qty, l.note]);
function unpack(cart, rows) {
  for (const [id, qty, note] of rows) {
    if (Number.isInteger(qty) && qty > 0) cart.set(id, { qty: Math.min(qty, MAX_QTY), note: String(note || '') });
  }
}
function loadDraft() {
  if (draftLoaded) return;
  draftLoaded = true;
  try { unpack(draft, JSON.parse(localStorage.getItem(DRAFT_KEY) || '[]')); } catch { /* no saved draft: fine */ }
}
// The phone may close the app at any time (a call, another app), so a table's unsent food is kept too.
function keepUnsent() {
  try {
    if (target && extra.size) localStorage.setItem(UNSENT_KEY, JSON.stringify({ ...target, lines: pack(extra), at: Date.now() }));
    else localStorage.removeItem(UNSENT_KEY);
  } catch { /* storage blocked: fine */ }
}
function restoreUnsent() {
  try {
    const saved = JSON.parse(localStorage.getItem(UNSENT_KEY) || 'null');
    if (!saved || !(Date.now() - saved.at < UNSENT_MAX_MS)) return;
    unpack(extra, saved.lines);
    if (extra.size) target = { id: saved.id, tag: String(saved.tag), opId: saved.opId };
  } catch { /* nothing usable was saved: fine */ }
}
restoreUnsent(); // at start, because the tables screen asks about unsent food before the sell screen is ever drawn
function saveDraft() {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(pack(draft))); } catch { /* storage blocked: fine */ }
  keepUnsent();
}

export const ordering = () => !!target || takeout;

// From the table screen to the food. The address may already be #/sell, so the screen is then redrawn by hand.
function openMenu() {
  if (location.hash === '#/sell') window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = '#/sell';
}
const goFloor = () => { if (location.hash !== '#/tables') location.replace('#/tables'); };

// Food picked for a table but not sent yet. Leaving it behind asks first, so nothing disappears by accident.
export const hasUnsent = (id) => !!target && target.id === id && extra.size > 0;
export async function mayDropUnsent() {
  if (!target || !extra.size) return true;
  if (await confirmSheet({ title: `${target.tag} · ${T.mode.leaveTitle}`, message: T.mode.leaveMsg, yes: T.mode.leaveYes, no: T.sell.clearNo, danger: true })) {
    target = null; // "yes": it is gone now, so it is not asked about a second time
    extra.clear();
    keepUnsent();
    return true;
  }
  openMenu(); // "no, go back": show the picked food again
  return false;
}

// "Dagdag": the next food tapped goes to that order. Food already picked for the same order is kept.
export async function startAdding(order) {
  if (!target || target.id !== order.id) {
    if (!(await mayDropUnsent())) return;
    extra.clear();
    target = { id: order.id, tag: order.tag, opId: newUid() };
  }
  takeout = false;
  openMenu();
}
// Restaurant: a free table was tapped. Food already picked for the same table is kept.
export async function startTable(tag) {
  const n = tableNumber(tag);
  if (!target || target.id || (target.tag !== tag && !(n && tableNumber(target.tag) === n))) {
    if (!(await mayDropUnsent())) return;
    extra.clear();
    target = { tag, opId: newUid() };
  } else { target.tag = tag; keepUnsent(); } // same table, maybe named in the other language
  takeout = false;
  openMenu();
}
export async function startTakeout() {
  if (!(await mayDropUnsent())) return;
  target = null;
  extra.clear();
  takeout = true;
  openMenu();
}

export async function renderSell(root) {
  loadDraft();
  const [rawMenu, orders] = await Promise.all([getMenu(), getOrders()]);
  const openOrders = orders.filter((o) => o.status === 'open');
  if (!tableFirst()) { takeout = false; if (target && !target.id) { target = null; extra.clear(); } }
  if (target && target.id && !openOrders.some((o) => o.id === target.id)) { target = null; extra.clear(); }
  if (target && orders.some((o) => (o.ops || []).includes(target.opId))) { target = null; extra.clear(); } // it was sent just before the app closed
  if (tableFirst() && !ordering()) return renderTables(root); // the tables come first
  const cart = target ? extra : draft;
  const menu = effectiveMenu(rawMenu).filter((m) => !m.hidden).sort((a, b) => (a.sort || 0) - (b.sort || 0));
  const byId = new Map(menu.map((m) => [m.id, m]));
  for (const [id, l] of [...cart]) { // the menu may have changed since the order was started
    const m = byId.get(id);
    if (!m || foodState(m) === 'out') cart.delete(id);
    else if (m.stock != null && l.qty > m.stock) l.qty = m.stock;
  }
  saveDraft();

  const lines = () => [...cart].map(([id, l]) => ({ m: byId.get(id), qty: l.qty, note: l.note }));
  const total = () => lines().reduce((sum, l) => sum + l.m.priceC * l.qty, 0);
  const items = () => lines().map(({ m, qty, note }) => ({ id: m.id, name: m.name, priceC: m.priceC, costC: m.costC ?? null, qty, ...(isCombo(m) ? { parts: m.parts } : {}), ...(note ? { note } : {}) }));

  const catOf = (m) => (FOOD_CATS.includes(m.cat) ? m.cat : 'iba');
  const usedCats = FOOD_CATS.filter((c) => menu.some((m) => catOf(m) === c));
  if (catFilter !== 'all' && !usedCats.includes(catFilter)) catFilter = 'all';
  const grid = h('div', { class: 'menu-grid' });
  const chips = h('div', { class: 'filters cats' });
  const searchInput = h('input', { type: 'search', class: 'text-input search food-search', id: 'food-search', 'aria-label': T.sell.search, placeholder: T.sell.search, autocomplete: 'off', value: search,
    oninput: (e) => { search = e.target.value; drawGrid(); } });
  const findBtn = h('button', { class: 'pbtn find-btn', type: 'button', id: 'find-toggle', title: T.kebab.findFood, 'aria-label': T.kebab.findFood, onclick: () => { searchOpen = true; drawFind(); searchInput.focus(); } }, icon('search', 20));
  const closeFind = h('button', { class: 'pbtn', type: 'button', id: 'find-close', title: T.kebab.closeFind, 'aria-label': T.kebab.closeFind, onclick: () => { searchOpen = false; search = ''; searchInput.value = ''; drawFind(); drawGrid(); } }, icon('close', 20));
  const catRow = h('div', { class: 'tool-row cat-row' }, findBtn, chips);
  const findRow = h('div', { class: 'tool-row find-row' }, searchInput, closeFind);
  function drawFind() {
    const on = searchOpen || !!search;
    findRow.hidden = !on;
    catRow.hidden = on;
  }

  function drawChips() {
    chips.replaceChildren(...['all', ...usedCats].map((c) =>
      h('button', { class: 'chip' + (catFilter === c ? ' on' : '') + ' cat-chip-' + c, type: 'button', 'data-cat': c, 'aria-pressed': String(catFilter === c),
        onclick: () => { catFilter = c; drawChips(); drawGrid(); menuPane.scrollTop = 0; } }, icon(CAT_ICONS[c], 16), T.cats[c])));
  }

  // the card and its minus button side by side in one grid cell (a button cannot hold another button)
  function foodCell(m) {
    return h('div', { class: 'food-cell' }, foodButton(m),
      h('button', { class: 'food-minus', type: 'button', 'data-minus': m.id, hidden: true, 'aria-label': T.sell.lessOf(m.name), onclick: () => add(m.id, -1) }, '−'));
  }

  function foodButton(m) {
    const state = foodState(m);
    const note = state === 'out' ? T.sell.out : m.stock != null ? (state === 'low' ? T.sell.stockLow(m.stock) : T.sell.stockLeft(m.stock)) : isCombo(m) ? T.combo.tag : '';
    const cat = catOf(m);
    const photo = m.photo || productPhoto(m.name);
    return h('button', { class: 'food cat-' + cat + (photo ? ' has-photo' : '') + (state === 'out' ? ' out' : state === 'low' ? ' low' : ''), type: 'button', 'data-id': m.id, 'aria-disabled': state === 'out' ? 'true' : null, onclick: () => addFromMenu(m.id) },
      photo ? h('img', { class: 'food-photo', src: photo, alt: '', loading: 'lazy', decoding: 'async' }) : h('span', { class: 'food-icon' }, icon(CAT_ICONS[cat], 28)),
      h('span', { class: 'food-name' }, m.name),
      h('span', { class: 'food-price num' }, fmt(m.priceC)),
      note ? h('span', { class: 'food-stock' }, note) : null);
  }

  function drawGrid() {
    const q = search.trim().toLowerCase();
    const shown = menu.filter((m) => (catFilter === 'all' || catOf(m) === catFilter) && (!q || m.name.toLowerCase().includes(q)));
    let kids;
    if (!shown.length) kids = [h('p', { class: 'muted empty-state' }, menu.length ? T.sell.noMatch : T.sell.noFoods)];
    else if (catFilter === 'all' && !q) kids = usedCats.flatMap((c) => [h('h3', { class: 'group-head' }, T.cats[c]), ...shown.filter((m) => catOf(m) === c).map(foodCell)]);
    else kids = shown.map(foodCell);
    grid.replaceChildren(...kids);
    paintPicked(); // keep the badges after searching or changing category
  }

  function paintPicked() {
    for (const card of grid.querySelectorAll('.food')) {
      const l = cart.get(card.dataset.id);
      card.classList.toggle('picked', !!l);
      if (l) card.dataset.qty = String(l.qty); else delete card.dataset.qty;
      card.parentElement.querySelector('.food-minus').hidden = !l;
    }
  }

  // Every tap adds one. Nothing is recorded until payment is confirmed, so a wrong tap costs nothing.
  // A shaky or double tap on the same card counts only once.
  let lastTap = { id: null, at: 0 };
  function addFromMenu(id) {
    const at = Date.now();
    if (lastTap.id === id && at - lastTap.at < TAP_GUARD_MS) return;
    lastTap = { id, at };
    add(id, 1);
  }

  // Quantity controls in the Order Summary call this function directly.
  function add(id, delta) {
    const m = byId.get(id);
    const old = cart.get(id);
    const next = (old ? old.qty : 0) + delta;
    if (delta > 0 && m) {
      if (foodState(m) === 'out') { toast(T.sell.outToast(m.name), 'bad'); return; }
      if (m.stock != null && next > m.stock) { toast(T.sell.onlyLeft(m.name, m.stock), 'bad'); return; }
    }
    if (next <= 0) cart.delete(id);
    else cart.set(id, { qty: Math.min(next, MAX_QTY), note: old ? old.note : '' });
    saveDraft();
    paint();
  }

  // "Bilin": what the cook must know (walang sibuyas, extra taba...)
  function openNote(m) {
    const line = cart.get(m.id);
    if (!line) return;
    const input = h('input', { class: 'text-input', id: 'note-text', type: 'text', maxlength: '80', autocomplete: 'off', placeholder: T.note.placeholder, value: line.note });
    const parts = () => input.value.split(',').map((x) => x.trim()).filter(Boolean);
    const chipsEl = T.note.chips.map((c) => h('button', { class: 'chip', type: 'button', onclick: () => {
      const p = parts();
      input.value = (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]).join(', ').slice(0, 80);
      paintChips();
    } }, c));
    const paintChips = () => chipsEl.forEach((b, i) => b.classList.toggle('on', parts().includes(T.note.chips[i])));
    const save = () => { line.note = input.value.replace(/\s+/g, ' ').trim(); saveDraft(); paint(); closeTopSheet(); };
    input.addEventListener('input', paintChips);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    openSheet(
      h('div', { class: 'sheet-body stack', id: 'note-sheet' },
        h('div', { class: 'row between' }, h('h2', null, T.note.title(m.name)), h('button', { class: 'pbtn', type: 'button', title: T.common.back, 'aria-label': T.common.back, onclick: closeTopSheet }, icon('close', 22))),
        h('p', { class: 'muted' }, T.note.hint),
        h('div', { class: 'row wrap' }, chipsEl),
        input,
        h('button', { class: 'btn big wide', type: 'button', id: 'note-save', onclick: save }, T.note.save)),
      { label: T.note.title(m.name) });
    paintChips();
  }

  function lineRows() {
    return cart.size ? lines().map(({ m, qty, note }) =>
      h('div', { class: 'line', 'data-id': m.id },
        h('div', { class: 'line-name' }, h('span', null, m.name), h('small', { class: 'muted num' }, fmt(m.priceC * qty))),
        h('div', { class: 'stepper' },
          h('button', { class: 'step', type: 'button', 'aria-label': T.sell.lessOf(m.name), onclick: () => add(m.id, -1) }, '−'),
          h('span', { class: 'qty num' }, String(qty)),
          h('button', { class: 'step', type: 'button', 'aria-label': T.sell.moreOf(m.name), onclick: () => add(m.id, 1) }, '+'),
          menuButton({ label: T.kebab.more + ': ' + m.name, cls: 'step line-more', items: () => [
            { icon: 'edit', label: T.note.add.replace(/^✎\s*/, ''), data: { 'data-act': 'note' }, onclick: () => openNote(m) },
            { icon: 'trash', label: T.short.remove, danger: true, data: { 'data-act': 'remove' }, onclick: () => add(m.id, -MAX_QTY) },
          ] })),
        note ? h('button', { class: 'note-btn has', type: 'button', 'data-act': 'note', title: T.note.add, 'aria-label': T.note.add, onclick: () => openNote(m) }, icon('edit', 16), note) : null)
    ) : [h('p', { class: 'muted empty-order' }, T.sell.emptyOrder)];
  }

  let sheetList = null; // the order list inside the order pop-up, while it is open
  let sheetTotal = null;

  const list = h('div', { class: 'order-list' });
  const totalEl = h('strong', { class: 'num total-amt' });
  const barCount = h('span', { class: 'bar-count' });
  const barView = h('span', { class: 'bar-view' }, h('span', { class: 'bar-view-text' }, T.sell.viewHint), icon('chevronUp', 16));
  const barTotal = h('strong', { class: 'bar-total num', id: 'bar-total' });
  const actionButtons = (prefix, run) => (target
    ? [h('button', { class: 'btn big act-pay', type: 'button', id: prefix + (target.id ? '-add' : '-send'), onclick: () => run(target.id ? addToTable : sendToTable) },
      tableFirst() ? T.mode.send : T.hold.addTo(target.tag))]
    // "Mamaya" = the customer eats first and pays later (shops without tables, and a restaurant's take-out)
    : [!tablesOn() || (tableFirst() && !takeout) ? null : h('button', { class: 'btn secondary act-hold', type: 'button', id: prefix + '-hold', 'aria-label': T.hold.button, title: T.hold.button, onclick: () => run(startHold) },
        icon('receipt', 20), h('span', null, T.noTable.later)),
      h('button', { class: 'btn big act-pay', type: 'button', id: prefix + '-pay', onclick: () => run(startPayment) }, T.pay.title)]).filter(Boolean);
  const barActions = actionButtons('bar', (fn) => fn());
  const paneActions = actionButtons('pane', (fn) => fn());
  const bar = h('div', { class: 'checkbar', role: 'group', 'aria-label': T.sell.barLabel },
    h('button', { class: 'bar-sum', type: 'button', id: 'view-order', 'aria-label': T.sell.viewOrder, onclick: openOrder }, h('span', { class: 'bar-line' }, barCount, barView), barTotal),
    barActions);
  const clearBtn = h('button', { class: 'btn secondary', type: 'button', id: 'pane-clear', onclick: clearOrder }, icon('trash', 20), T.sell.clear);

  function paint() {
    paintPicked();
    list.replaceChildren(...lineRows());
    if (sheetList) { sheetList.replaceChildren(...lineRows()); sheetTotal.textContent = fmt(total()); }
    totalEl.textContent = fmt(total());
    const count = [...cart.values()].reduce((a, l) => a + l.qty, 0);
    barCount.textContent = count ? T.sell.inOrder(count) : T.sell.emptyBar;
    barView.hidden = !count;
    barTotal.textContent = fmt(total());
    for (const b of [...barActions, ...paneActions, clearBtn]) b.classList.toggle('dim', cart.size === 0);
    bar.classList.toggle('empty', cart.size === 0);
  }

  // Narrow screens: the order list opens as a pop-up from the bar.
  function openOrder() {
    sheetList = h('div', { class: 'order-list sheet-order' });
    sheetTotal = h('strong', { class: 'num total-amt', id: 'sheet-total' });
    let next = null; // what to do after this pop-up is gone
    const orderSheet = openSheet(
      h('div', { class: 'sheet-body order-summary-sheet' },
        h('div', { class: 'order-summary-head row between' },
          h('h2', null, target ? (target.id ? T.hold.addingTo(target.tag) : target.tag) : T.sell.order),
          h('div', { class: 'head-acts' },
            target ? null : menuButton({ id: 'order-more', label: T.kebab.more, items: [
              { id: 'sheet-clear', icon: 'trash', label: T.kebab.clearOrder, danger: true, onclick: () => { if (!cart.size) { toast(T.sell.alreadyEmpty); return; } next = clearOrder; closeTopSheet(); } },
            ] }),
            h('button', { class: 'pbtn', type: 'button', title: T.common.close, 'aria-label': T.common.close, onclick: closeTopSheet }, icon('close', 22)))),
        sheetList,
        h('div', { class: 'order-summary-footer' },
          h('div', { class: 'total-row' }, h('span', null, T.sell.total), sheetTotal),
          h('div', { class: 'order-btns' }, actionButtons('sheet', (fn) => { if (!cart.size) { toast(T.sell.needItem, 'bad'); return; } next = fn; closeTopSheet(); })))),
      { label: T.sell.order, onClose: () => { sheetList = null; sheetTotal = null; if (next) setTimeout(next, 0); } });
    orderSheet.classList.add('order-summary-modal');
    paint();
  }

  async function clearOrder() {
    if (!cart.size) { toast(T.sell.alreadyEmpty); return; }
    if (await confirmSheet({ title: T.sell.clearTitle, message: T.sell.clearMsg, yes: T.sell.clearYes, no: T.sell.clearNo, danger: true })) {
      cart.clear();
      saveDraft();
      paint();
    }
  }

  const redraw = () => { if (root.isConnected) renderSell(root); };
  const emptyCart = () => { cart.clear(); saveDraft(); };

  async function startHold() {
    if (!cart.size) { toast(T.sell.needItem, 'bad'); return; }
    const fromTables = takeout;
    await openHold(items(), total(), () => { emptyCart(); takeout = false; redraw(); }, fromTables ? { orderType: 'take', after: goFloor } : {});
  }

  // the "saved" window of a table order; a restaurant goes back to its tables when it closes
  function savedWindow(res, kind) {
    const sheet = openSheet(h('div', null), { label: T.hold.added, onClose: () => { if (tableFirst()) setTimeout(goFloor, 0); } });
    showSlipDone(sheet, res.order, res.added, kind);
  }
  function saveFailed(e) {
    if (e && e.message === 'OUT_OF_STOCK') { toast(stockMessage(e), 'bad'); redraw(); return; }
    if (e && e.message === 'ORDER_GONE') { target = null; extra.clear(); keepUnsent(); toast(T.tables.gone, 'bad'); redraw(); return; }
    toast(T.hold.fail, 'bad');
  }

  async function addToTable() {
    if (!cart.size) { toast(T.sell.needItem, 'bad'); return; }
    const t = target;
    try {
      const res = await addToOpenOrder({ id: t.id, items: items(), opId: t.opId });
      target = null;
      extra.clear();
      keepUnsent();
      if (res.duplicate) return;
      redraw();
      savedWindow(res, 'add');
    } catch (e) { saveFailed(e); }
  }

  // the first order of a table: straight to the kitchen, nothing more to pick
  async function sendToTable() {
    if (!cart.size) { toast(T.sell.needItem, 'bad'); return; }
    const t = target;
    try {
      const res = await saveOpenOrder({ id: t.opId, items: items(), orderType: 'dine', tag: t.tag });
      target = null;
      extra.clear();
      keepUnsent();
      if (res.duplicate) return;
      redraw();
      savedWindow(res, res.merged ? 'add' : 'new');
    } catch (e) { saveFailed(e); }
  }

  async function startPayment() {
    if (!cart.size) { toast(T.sell.needItem, 'bad'); return; }
    const sold = items();
    const totalC = sold.reduce((s, i) => s + i.priceC * i.qty, 0);
    const uid = newUid(); // one id per payment screen: saving twice can only ever make one sale
    let customers = [];
    try { customers = await getCustomers(); } catch { /* suggestions are optional */ }
    const qr = await getQr(); // null when the owner has not saved a QR
    openPayment(totalC, async ({ cashC, customer, phone, method, via, orderType, tag, platform, commBp, discType, discBaseC, discMode, discVal, discId, tipC, tipKind, svcBp, dueC }, { show }) => {
      const ts = Date.now();
      const { date, time } = localParts(ts);
      let res;
      try {
        res = await saveSale({ uid, ts, date, time, items: sold, totalC: dueC || totalC, cashC, customer, phone, method, via, orderType, tag, platform, commBp, discType, discBaseC, discMode, discVal, discId, tipC, tipKind, svcBp, cashier: currentCashier(), status: 'ok' });
      } catch (e) {
        if (e && e.message === 'OUT_OF_STOCK') { // someone else sold the last portions: nothing was saved
          closeTopSheet();
          toast(stockMessage(e), 'bad');
          redraw();
          return;
        }
        throw e;
      }
      emptyCart();
      if (takeout) { takeout = false; window.addEventListener('popstate', () => setTimeout(goFloor, 0), { once: true }); }
      redraw(); // stock numbers changed
      if (res.duplicate) { closeTopSheet(); return; }
      show(saleDoneNode(res, { totalC: dueC || totalC, cashC, method, platform, commBp, discC: discType ? totalC - (dueC || totalC) : 0, discType, discMode, discVal, tipC })); // the "saved" window: big sukli, print, DONE
      autoPrint(res.no); // only when turned on in Setting > Printer; a printing problem never undoes the sale
    }, { customers, qr, platforms: deliveryList(), discount: true, orderType: takeout ? 'take' : 'dine' });
  }

  async function leaveOrder() {
    if (target && cart.size && !(await confirmSheet({ title: T.mode.leaveTitle, message: T.mode.leaveMsg, yes: T.mode.leaveYes, no: T.sell.clearNo, danger: true }))) return;
    target = null;
    takeout = false;
    extra.clear();
    keepUnsent();
    if (tableFirst()) goFloor(); else redraw();
  }
  const bannerText = target ? (target.id ? T.hold.addingTo(target.tag) : T.mode.newFor(target.tag)) : takeout ? T.mode.takeout : '';
  const banner = bannerText ? h('div', { class: 'adding-banner', role: 'status', id: 'adding-banner' },
    h('strong', null, bannerText),
    h('button', { class: 'btn secondary small', type: 'button', id: 'adding-stop', onclick: leaveOrder }, tableFirst() ? T.mode.back : T.hold.stop)) : null;
  const menuPane = h('div', { class: 'menu-pane' }, h('div', { class: 'food-tools' }, catRow, findRow), grid);

  // Who is on the counter. Only shown when the owner listed names in Settings; it never blocks a sale.
  const cashierBar = !cashierList().length ? null : h('div', { class: 'cashier-bar', id: 'cashier-bar' },
    menuButton({ id: 'cashier-pick', label: T.cashier.label + (currentCashier() ? ': ' + currentCashier() : ''), cls: 'cashier-pick' + (currentCashier() ? ' on' : ''),
      content: [icon('user', 18), h('span', { class: 'cashier-name' }, currentCashier() || T.cashier.label), icon('chevron', 14)],
      items: () => cashierList().map((n) => ({ label: n, on: currentCashier() === n, data: { 'data-name': n }, onclick: async () => { await setCurrentCashier(currentCashier() === n ? '' : n); redraw(); } })) }));

  const today = localParts(Date.now()).date;
  const todays = await getSales(today, today);
  const last = target ? null : todays.reduce((a, s) => (!a || s.no > a.no ? s : a), null);
  // only on a brand new app, and only until it is opened or closed once
  let offer = null;
  if (!guideSeen() && !counterMode() && !target && !todays.length && (await countSales()) === 0) {
    const G = T.plan.guide;
    offer = h('div', { class: 'last-sale guide-offer', id: 'guide-offer' }, icon('help', 18), h('span', null, G.offer),
      h('button', { class: 'btn small', type: 'button', id: 'guide-open', onclick: () => { offer.remove(); openGuide(); } }, G.offerBtn),
      h('button', { class: 'pbtn', type: 'button', id: 'guide-no', title: G.dismiss, 'aria-label': G.dismiss, onclick: () => { markGuideSeen(); offer.remove(); } }, icon('close', 18)));
  }
  const lastBar = last && last.no !== hiddenSaleNo && saleState(last) !== 'cancelled' && Date.now() - last.ts < LAST_SALE_MS
    ? h('div', { class: 'last-sale', id: 'last-sale' }, icon('check', 18),
      h('span', { class: 'num' }, T.lastSale.label(last.no, fmt(last.totalC))),
      h('button', { class: 'btn secondary small', type: 'button', id: 'last-fix', onclick: () => showSale(last, redraw) }, T.lastSale.fix),
      h('button', { class: 'pbtn', type: 'button', id: 'last-hide', title: T.lastSale.hide, 'aria-label': T.lastSale.hide, onclick: () => { hiddenSaleNo = last.no; lastBar.remove(); } }, icon('close', 18)))
    : null;

  // Benta is for selling only. These two float over the screen, so nothing pushes the food down.
  if (lastBar) fadeAway(lastBar, last.no);
  root.replaceChildren(h('div', { class: 'sell-wrap' },
    h('div', { class: 'sell-top' }, sellSwitch('sell', openOrders.length), cashierBar),
    banner,
    h('section', { class: 'sell' },
      menuPane,
      h('aside', { class: 'order-pane', 'aria-label': T.sell.orderLabel },
        h('div', { class: 'order-head row between' }, h('h2', null, T.sell.order), clearBtn),
        list,
        h('div', { class: 'order-foot' },
          h('div', { class: 'total-row' }, h('span', null, T.sell.total), totalEl),
          h('div', { class: 'order-btns' }, paneActions))),
      bar),
    offer || lastBar ? h('div', { class: 'float-notes' }, offer, lastBar) : null));
  drawChips();
  drawGrid();
  drawFind();
  paint();
}

// The "last sale" note leaves by itself after a few seconds on screen (the bell still has it, to fix a mistake later).
function fadeAway(note, saleNo) {
  let seen = 0;
  const timer = setInterval(() => {
    if (!note.isConnected) { if (seen) clearInterval(timer); return; }
    if (!sheetOpen() && ++seen >= 8) { hiddenSaleNo = saleNo; note.remove(); clearInterval(timer); }
  }, 1000);
}
