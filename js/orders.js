// Table orders that are eaten first and paid later:
//   openHold()     the "Bayad Mamaya" window (pick a table, save, send to the kitchen)
//   renderTables() the "Mga Mesa" screen (pay, add food, bill, kitchen slip, remove)
import { h, openSheet, closeTopSheet, closeAllSheets, toast, hintify, selectBox } from './ui.js';
import { icon } from './icons.js';
import { fmt } from './money.js';
import { getOrders, getOrder, saveOpenOrder, removeFromOpenOrder, saveSale, getCustomers, localParts } from './db.js';
import { getPrintCfg, printNodes, orderSlipNode, billNode, autoPrint } from './print.js';
import { openPayment } from './pay.js';
import { saleDoneNode } from './done.js';
import { getQr } from './qr.js';
import { reasonField } from './reason.js';
import { requirePin } from './pin.js';
import { sellSwitch, currentCashier, tableCount, noTables, tableFirst } from './sellnav.js';
import { startAdding, startTable, startTakeout, hasUnsent, mayDropUnsent } from './sell.js';
import { T } from './text.js';

export const newUid = () => (crypto.randomUUID ? crypto.randomUUID() : 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2));
export const stockMessage = (e) => T.sell.short((e.items || []).map((x) => T.sell.shortItem(x.name, x.left)).join(', '));

export async function printSlip(order, items, kind) {
  try { await printNodes([orderSlipNode(order, items, kind)], await getPrintCfg()); } catch { toast(T.print.failed, 'bad'); }
}
async function printBill(order) {
  try { const cfg = await getPrintCfg(); await printNodes([billNode(order, cfg)], cfg); } catch { toast(T.print.failed, 'bad'); }
}
// Prints by itself only when "slip sa kusina" is turned on in Setting.
async function autoSlip(order, items, kind) {
  try { if ((await getPrintCfg()).kitchen) await printSlip(order, items, kind); } catch { /* the buttons still work */ }
}

// The "saved" window after an order or an addition: big table name, kitchen button, DONE.
export function showSlipDone(sheet, order, items, kind, onClose) {
  sheet.replaceChildren(h('div', { class: 'sheet-body stack done-box', id: 'hold-done' },
    h('div', { class: 'done-head' }, h('span', { class: 'done-tick' }, icon('check', 26)), h('h2', null, kind === 'add' ? T.hold.added : T.hold.saved)),
    h('div', { class: 'done-big exact' }, h('strong', { class: 'done-amt' }, order.tag), h('span', { class: 'done-sub' }, T.hold.unpaid(fmt(order.totalC)))),
    h('div', { class: 'done-btns' },
      h('button', { class: 'btn secondary big', type: 'button', id: 'hold-kitchen', onclick: () => printSlip(order, items, kind) }, icon('print', 20), T.done.kitchen),
      h('button', { class: 'btn big', type: 'button', id: 'hold-ok', onclick: () => { closeTopSheet(); if (onClose) onClose(); } }, T.done.done))));
  sheet.focus();
  autoSlip(order, items, kind);
}

// The "pay later" window (no table to pick: a name if wanted, else the order number).
// items: the current order. onSaved(): clear the order and redraw. after(): runs when the "saved" window is closed.
export async function openHold(items, totalC, onSaved, { orderType: startType = 'dine', after } = {}) {
  const open = (await getOrders()).filter((o) => o.status === 'open');
  const id = newUid(); // one id per window: a double tap saves once
  let orderType = startType;
  let busy = false;
  let saved = false;
  const err = h('div', { class: 'pin-msg', role: 'alert' });
  const tagInput = h('input', { class: 'text-input', id: 'hold-tag', type: 'text', maxlength: '30', autocomplete: 'off', placeholder: T.hold.namePlaceholder, oninput: () => paint() });
  const typeBtns = ['dine', 'take'].map((t) => h('button', { class: 'seg-btn' + (t === orderType ? ' on' : ''), type: 'button', id: 'hold-' + t,
    onclick: () => { orderType = t; paint(); } }, T.order[t]));
  const has = (name) => open.some((o) => o.tag.toLowerCase() === name.trim().toLowerCase());
  const note = h('p', { class: 'note', hidden: true, role: 'status' });
  const saveBtn = h('button', { class: 'btn big wide', type: 'button', id: 'hold-save', onclick: go }, T.hold.save);

  function paint() {
    const name = tagInput.value.trim();
    for (const b of typeBtns) b.classList.toggle('on', b.id === 'hold-' + orderType);
    note.hidden = !has(name);
    note.textContent = has(name) ? T.hold.merge(name) : '';
    err.textContent = '';
  }

  async function go() {
    if (busy) return;
    busy = true;
    saveBtn.disabled = true;
    try {
      const res = await saveOpenOrder({ id, items, orderType, tag: tagInput.value, autoName: T.noTable.autoName });
      if (res.duplicate) { closeTopSheet(); return; }
      saved = true;
      onSaved();
      showSlipDone(sheet, res.order, res.added, res.merged ? 'add' : 'new');
    } catch (e) {
      busy = false;
      saveBtn.disabled = false;
      err.textContent = e && e.message === 'OUT_OF_STOCK' ? stockMessage(e) : T.hold.fail;
    }
  }

  const sheet = openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' }, h('h2', null, T.hold.title), h('button', { class: 'pbtn', type: 'button', title: T.common.back, 'aria-label': T.common.back, onclick: closeTopSheet }, icon('close', 22))),
      h('div', { class: 'due' }, h('span', null, T.hold.total), h('strong', { class: 'num' }, fmt(totalC))),
      h('div', { class: 'seg', role: 'group', 'aria-label': T.order.label }, typeBtns),
      h('div', { class: 'field' }, h('label', { for: 'hold-tag', class: 'label' }, T.noTable.name), tagInput),
      note, err, saveBtn),
    { label: T.hold.title, onClose: () => { if (saved && after) setTimeout(after, 0); } });
}

const minutes = (ts) => Math.max(0, Math.floor((Date.now() - ts) / 60000));
// "Mesa 3" or "Table 3" (either language) -> 3. Any other name -> 0.
const tableNumber = (tag) => Number(/^\s*(?:mesa|table)\s+(\d{1,3})\s*$/i.exec(tag || '')?.[1] || 0);

export async function renderTables(root) {
  const refresh = () => { if (root.isConnected) renderTables(root); };
  const all = await getOrders();
  const today = localParts(Date.now()).date;
  const open = all.filter((o) => o.status === 'open');
  const cancelled = all.filter((o) => o.status === 'cancelled' && o.cancelDate === today).reverse();
  const K = T.tables;

  const meta = (o) => {
    const mins = minutes(o.ts);
    return `${T.order[o.orderType] || ''} · T-${o.ticket} · ${mins < 60 ? K.mins(mins) : K.hours(Math.floor(mins / 60))}`;
  };
  const lines = (o) => h('ul', { class: 'order-items' }, o.items.map((i) => h('li', null, h('span', null, `${i.qty}× ${i.name}`), i.note ? h('em', null, i.note) : null)));
  // what can be done with an unpaid order. run(fn) does it (the table window closes itself first).
  const actions = (o, run) => {
    const tile = (act, ic, label, short, fn, cls = '') => h('button', { class: 'act-tile' + cls, type: 'button', 'data-act': act, title: label, 'aria-label': label, onclick: () => run(fn) }, icon(ic, 24), h('span', null, short));
    return [
      h('button', { class: 'btn big wide', type: 'button', 'data-act': 'pay', onclick: () => run(() => pay(o.id, refresh)) }, icon('cash', 22), K.pay),
      h('div', { class: 'act-grid four order-actions' },
        tile('add', 'plus', K.add, T.short.add, () => startAdding(o)),
        tile('bill', 'print', K.bill, T.short.bill, () => printBill(o)),
        tile('kitchen', 'foods', K.kitchen, T.short.kitchen, () => printSlip(o, o.items, 'again')),
        tile('remove', 'trash', K.remove, T.short.remove, () => openRemove(o, refresh), ' danger')),
    ];
  };
  const card = (o) => h('div', { class: 'card order-card', 'data-id': o.id, 'data-tag': o.tag },
    h('div', { class: 'row between' },
      h('div', null, h('strong', { class: 'order-tag-big' }, o.tag), h('small', { class: 'muted block' }, meta(o))),
      h('strong', { class: 'num order-total' }, fmt(o.totalC))),
    lines(o), ...actions(o, (fn) => fn()));

  // one window for a table that has an order
  function openTable(o) {
    let next = null;
    openSheet(
      h('div', { class: 'sheet-body stack', id: 'table-sheet', 'data-tag': o.tag },
        h('div', { class: 'row between' }, h('div', null, h('h2', null, o.tag), h('small', { class: 'muted block' }, meta(o))),
          h('button', { class: 'pbtn', type: 'button', title: T.common.back, 'aria-label': T.common.back, onclick: closeTopSheet }, icon('close', 22))),
        lines(o),
        h('div', { class: 'total-row' }, h('span', null, T.sell.total), h('strong', { class: 'num total-amt' }, fmt(o.totalC))),
        ...actions(o, (fn) => { next = fn; closeTopSheet(); })),
      { label: o.tag, onClose: () => { if (next) setTimeout(next, 0); } });
  }

  const summary = open.length ? h('p', { class: 'muted', role: 'status', id: 'tables-summary' }, K.summary(open.length, fmt(open.reduce((n, o) => n + o.totalC, 0)))) : null;
  const gone = cancelled.length ? h('details', { class: 'acc' }, h('summary', { class: 'acc-sum' }, h('span', { class: 'acc-title' }, K.cancelledToday), h('span', { class: 'acc-right' }, String(cancelled.length)), icon('chevron', 20)),
    h('div', { class: 'acc-body' }, cancelled.map((o) => h('div', { class: 'kv' }, h('span', null, `${o.tag} · ${(o.removed || []).map((r) => `${r.qty}× ${r.name}`).join(', ')}`), h('small', { class: 'muted' }, o.cancelReason || ''))))) : null;

  // Restaurant: all the tables at a glance. An empty one starts an order, a busy one opens its window.
  const floor = () => {
    const names = Array.from({ length: tableCount() }, (_, i) => T.hold.table(i + 1));
    // matched by number, so an order saved as "Mesa 3" still sits on table 3 after the language is changed
    const byNo = new Map();
    for (const o of open) {
      const n = tableNumber(o.tag);
      if (n >= 1 && n <= names.length && !byNo.has(n)) byNo.set(n, o);
    }
    const tile = (name, big, o, n) => h('button', { class: 'floor-tile' + (o ? ' busy' : ''), type: 'button', 'data-table': n, 'data-tag': name, 'aria-label': `${name}: ${o ? fmt(o.totalC) : T.mode.free}`,
      onclick: () => (o ? openTable(o) : startTable(name)) },
    h('strong', null, big),
    o ? h('span', { class: 'num' }, fmt(o.totalC)) : h('small', null, T.mode.free),
    o ? h('small', null, minutes(o.ts) < 60 ? K.mins(minutes(o.ts)) : K.hours(Math.floor(minutes(o.ts) / 60))) : null);
    const seated = new Set(byNo.values());
    const others = open.filter((o) => !seated.has(o));
    return [
      h('button', { class: 'btn secondary big wide', type: 'button', id: 'floor-takeout', onclick: () => startTakeout() }, icon('sell', 22), T.mode.takeout),
      summary,
      h('div', { class: 'floor-grid' }, names.map((name, i) => tile(byNo.get(i + 1)?.tag || name, String(i + 1), byNo.get(i + 1), String(i + 1)))),
      others.length ? [h('h3', { class: 'group-head' }, T.mode.others), h('div', { class: 'floor-grid named' }, others.map((o) => tile(o.tag, o.tag, o, null)))] : null,
      gone,
    ];
  };
  const list = () => [
    open.length
      ? [summary, h('div', { class: 'order-cards' }, open.map(card))]
      : hintify(h('div', { class: 'card stack empty-card' }, h('h2', null, K.noneTitle), h('p', null, noTables() ? T.noTable.noneText : K.noneText), h('a', { class: 'btn big wide', href: '#/sell' }, K.newOrder))),
    gone,
  ];

  root.replaceChildren(h('div', { class: 'sell-wrap' },
    sellSwitch('tables', open.length),
    h('section', { class: 'page' }, tableFirst() ? floor() : list())));
}

async function pay(id, refresh) {
  if (hasUnsent(id) && !(await mayDropUnsent())) return; // food picked but not sent is not on the bill
  const order = await getOrder(id);
  if (!order || order.status !== 'open') { toast(T.tables.gone, 'bad'); refresh(); return; }
  let customers = [];
  try { customers = await getCustomers(); } catch { /* suggestions are optional */ }
  const qr = await getQr();
  openPayment(order.totalC, async ({ cashC, customer, phone, method, via, orderType, tag, tipC, tipKind, svcBp }, { show }) => {
    const ts = Date.now();
    let res;
    try {
      res = await saveSale({ uid: 'o-' + order.id, orderId: order.id, ts, ...localParts(ts), items: order.items, totalC: order.totalC, cashC, customer, phone, method, via, orderType, tag, tipC, tipKind, svcBp, cashier: currentCashier(), status: 'ok' });
    } catch (e) {
      if (e && (e.message === 'ORDER_GONE' || e.message === 'ORDER_CHANGED')) { closeTopSheet(); toast(T.tables.gone, 'bad'); refresh(); return; }
      throw e;
    }
    refresh();
    if (res.duplicate) { closeTopSheet(); return; }
    show(saleDoneNode(res, { totalC: order.totalC, cashC, method, tipC }));
    autoPrint(res.no, { kitchen: false }); // the cook already has the slip
  }, { customers, qr, orderType: order.orderType, tag: order.tag });
}

// Taking food off an order needs the PIN and a reason, so nothing disappears without a record.
// Take something off an unpaid order: pick what, pick why, one button.
async function openRemove(order, refresh) {
  if (!(await requirePin())) return;
  const K = T.tables;
  let busy = false;
  const err = h('div', { class: 'pin-msg', role: 'alert' });
  const clear = () => { err.textContent = ''; };
  const what = h('select', { id: 'remove-what', class: 'text-input', onchange: clear },
    h('option', { value: '', disabled: true, selected: true }, K.pickWhat),
    order.items.map((i) => h('option', { value: 'i:' + i.id }, `${K.minusOne}: ${i.name} (${i.qty}×)`)),
    h('option', { value: 'all' }, K.cancelAll));
  const reason = reasonField({ chips: K.reasons, placeholder: K.reasonPlaceholder, onChange: clear });
  const go = async () => {
    if (busy) return;
    if (!what.value) { err.textContent = K.pickWhat; what.focus(); return; }
    const why = reason.value();
    if (!why) { err.textContent = reason.missing(); reason.focus(); return; }
    busy = true;
    try {
      const res = await removeFromOpenOrder({ id: order.id, reason: why, ...(what.value === 'all' ? { all: true } : { itemId: what.value.slice(2), qty: 1 }) });
      closeAllSheets();
      toast(K.removed, 'ok');
      refresh();
      // closing the window takes a moment; print after it, so a printer message is not closed with it
      setTimeout(() => autoSlip(res.order, res.removed, 'cancel'), 300);
    } catch { toast(K.gone, 'bad'); closeAllSheets(); refresh(); }
  };
  openSheet(
    h('div', { class: 'sheet-body stack', id: 'remove-sheet' },
      h('div', { class: 'row between' }, h('h2', null, `${K.remove} · ${order.tag}`), h('button', { class: 'pbtn', type: 'button', title: T.common.back, 'aria-label': T.common.back, onclick: closeTopSheet }, icon('close', 22))),
      h('label', { for: 'remove-what', class: 'label' }, K.what), selectBox(what),
      h('label', { for: 'reason', class: 'label' }, T.refund.reasonLabel), reason.nodes,
      err,
      h('button', { class: 'btn big danger wide', type: 'button', id: 'remove-go', onclick: go }, K.removeConfirm)),
    { label: K.remove });
}
