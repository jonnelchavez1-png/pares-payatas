// Mag-refund (return some items) and I-void ang Benta (cancel the whole sale). Both need the PIN and a written reason.
// Same rules as AnyJuanPOS: a refund first reduces what the customer still owes, only extra paid money is handed back;
// a sale that already has a refund cannot be voided; voided and refunded sales stay in Talaan.
import { h, openSheet, closeTopSheet, closeAllSheets, toast, selectBox } from './ui.js';
import { fmt } from './money.js';
import { returnItems, voidSale, getMenu } from './db.js';
import { planReturn, returnedQty } from './sales.js';
import { requirePin } from './pin.js';
import { askReason, reasonField } from './reason.js';
import { T } from './text.js';
import { icon } from './icons.js';

const newUid = () => (crypto.randomUUID ? crypto.randomUUID() : 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2));

const problem = (e) => (e && e.message === 'NOT_ALLOWED' ? T.refund.gone : e && e.message === 'HAS_RETURNS' ? T.refund.hasReturns : T.refund.fail);

export async function startVoid(sale, onDone) {
  if ((sale.returnedC || 0) > 0) { toast(T.refund.hasReturns, 'bad'); return; }
  if (!(await requirePin())) return;
  const tracked = new Set((await getMenu()).filter((m) => m.stock != null).map((m) => m.id));
  const money = (sale.paidC > 0 ? T.refund.voidMoney(fmt(sale.paidC + (sale.tipC || 0))) : T.refund.voidNoMoney) + (sale.items.some((i) => tracked.has(i.id)) ? ' ' + T.refund.voidStock : '');
  const reason = await askReason({
    title: T.refund.voidTitle(sale.no), message: T.refund.voidMsg, extra: h('p', { class: 'void-money' }, money),
    chips: T.refund.voidReasons, confirm: T.refund.voidConfirm, danger: true,
  });
  if (!reason) return;
  try {
    const res = await voidSale({ saleNo: sale.no, reason, uid: newUid() });
    closeAllSheets();
    const back = (res.refundC || 0) + (res.tipC || 0);
    toast(T.refund.voidDone(sale.no, back > 0 ? fmt(back) : ''), 'ok');
    if (onDone) onDone();
  } catch (e) { toast(problem(e), 'bad'); }
}

export async function startRefund(sale, onDone) {
  if (!(await requirePin())) return;
  const picks = new Map(); // item id -> how many to return
  const tracked = new Set((await getMenu()).filter((m) => m.stock != null).map((m) => m.id)); // foods whose stock is counted
  const restock = h('input', { id: 'restock', type: 'checkbox' });
  const restockRow = h('div', { class: 'stack', hidden: true },
    h('label', { class: 'check', for: 'restock' }, restock, h('span', null, T.refund.restock)),
    h('small', { class: 'muted' }, T.refund.restockHint));
  const uid = newUid();
  let busy = false;

  const lines = h('div', { class: 'detail-lines' });
  const summary = h('div', { role: 'status' });
  const err = h('div', { class: 'pin-msg', role: 'alert' });
  const reason = reasonField({ chips: T.refund.reasons, onChange: () => { err.textContent = ''; } });
  const okBtn = h('button', { class: 'btn big wide', type: 'button', onclick: go }, T.refund.confirm);

  const left = (i) => i.qty - returnedQty(sale, i.id);
  const plan = () => {
    const list = [...picks].filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty }));
    if (!list.length) return null;
    try { return planReturn(sale, list); } catch { return null; }
  };

  // One dropdown per food: how many of it come back.
  lines.replaceChildren(...sale.items.map((i) => {
    const remain = left(i);
    const pick = remain > 0 ? h('select', { class: 'text-input num', 'data-pick': i.id, 'aria-label': T.refund.howMany(i.name), onchange: (e) => { picks.set(i.id, Number(e.target.value)); err.textContent = ''; paint(); } },
      Array.from({ length: remain + 1 }, (_, n) => h('option', { value: String(n) }, String(n)))) : null;
    return h('div', { class: 'line', 'data-id': i.id },
      h('div', { class: 'line-name' }, h('span', null, `${i.name} · ${fmt(i.priceC)}`), h('small', { class: 'muted' }, remain > 0 ? T.refund.left(remain) : T.refund.allReturned)),
      pick ? selectBox(pick, 'qty-pick') : null);
  }));

  function paint() {
    const p = plan();
    summary.className = 'refund-sum' + (p ? ' has' : '');
    const row = (label, c) => h('div', null, h('span', null, label), h('strong', { class: 'num' }, fmt(c)));
    summary.replaceChildren(...(!p ? [h('p', { class: 'muted' }, T.refund.needItems)] : [row(T.refund.worth, p.valueC),
      p.debtCutC > 0 ? row(T.refund.reduceDebt, p.debtCutC) : null,
      p.refundC > 0 ? row(T.refund.cashBack, p.refundC) : null].filter(Boolean)));
    restockRow.hidden = !(p && p.lines.some((l) => tracked.has(l.id)));
    okBtn.disabled = busy || !p;
  }

  async function go() {
    const p = plan();
    const why = reason.value();
    if (!p) { err.textContent = T.refund.needItems; return; }
    if (!why) { err.textContent = reason.missing(); reason.focus(); return; }
    if (busy) return;
    busy = true; paint();
    try {
      const res = await returnItems({ saleNo: sale.no, picks: p.lines.map((l) => ({ id: l.id, qty: l.qty })), reason: why, uid, restock: restock.checked && !restockRow.hidden });
      closeAllSheets();
      toast(res.duplicate ? T.refund.gone : T.refund.done(sale.no, res.refundC > 0 ? fmt(res.refundC) : '', res.debtCutC > 0 ? fmt(res.debtCutC) : ''), 'ok');
      if (onDone) onDone();
    } catch (e) { busy = false; paint(); err.textContent = problem(e); }
  }

  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' }, h('h2', null, T.refund.title(sale.no)), h('button', { class: 'pbtn', type: 'button', title: T.common.back, 'aria-label': T.common.back, onclick: () => { if (!busy) closeTopSheet(); } }, icon('close', 22))),
      h('p', { class: 'muted' }, T.refund.intro),
      lines, summary,
      h('label', { for: 'reason', class: 'label' }, T.refund.reasonLabel),
      reason.nodes,
      restockRow, err, okBtn),
    { label: T.refund.title(sale.no) });
  paint();
}
