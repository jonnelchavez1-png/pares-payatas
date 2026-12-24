// The window after a sale is saved: the change (or the online / utang result) in BIG letters, then "I-print ang Resibo" and "DONE".
// It replaces the small message, so the cashier cannot miss the sukli. The sale is already saved when this shows.
import { h, toast, closeTopSheet } from './ui.js';
import { icon } from './icons.js';
import { fmt } from './money.js';
import { commissionC } from './sales.js';
import { printSale, shareReceipt } from './print.js';
import { T } from './text.js';

// res: what saveSale gave back. cashC: cash the customer handed over. method: 'qr' for an online payment.
export function saleDoneNode(res, { totalC, cashC, method, platform = '', commBp = 0, discC = 0, discType = '', discMode = '', discVal = 0, tipC = 0 }) {
  const D = T.done;
  const owed = res.balanceC > 0;
  let kind, big, note;
  const deliv = !!platform && !owed;
  const commC = deliv ? commissionC(totalC, commBp) : 0;
  if (deliv) {
    kind = 'online';
    big = [h('span', { class: 'done-label' }, T.deliv.doneLabel(platform)), h('strong', { class: 'num done-amt' }, fmt(totalC))];
  } else if (owed) {
    kind = 'owed';
    big = [h('span', { class: 'done-label' }, D.owed), h('strong', { class: 'num done-amt' }, fmt(res.balanceC)), h('span', { class: 'done-sub' }, D.owedBy(res.customer || ''))];
    note = res.paidC > 0 ? D.partial(fmt(res.paidC), fmt(res.balanceC)) : '';
  } else if (method === 'qr') {
    kind = 'online';
    big = [h('span', { class: 'done-label' }, D.online), h('strong', { class: 'num done-amt' }, fmt(totalC))];
  } else if (res.changeC > 0) {
    kind = 'change';
    big = [h('span', { class: 'done-label' }, D.change), h('strong', { class: 'num done-amt' }, fmt(res.changeC))];
  } else {
    kind = 'exact';
    big = [h('span', { class: 'done-sub' }, D.noChange)];
  }
  const received = method === 'qr' ? totalC : owed ? res.paidC : cashC;
  return h('div', { class: 'sheet-body stack done-box', id: 'sale-done-box' },
    h('div', { class: 'done-head' }, h('span', { class: 'done-tick' }, icon('check', 26)), h('h2', null, D.saved(res.no))),
    res.q ? h('div', { class: 'done-q', id: 'done-q' }, D.queue(res.q)) : null,
    h('div', { class: 'done-big ' + kind, role: 'status', id: 'done-big' }, big),
    note ? h('p', { class: 'done-note' }, note) : null,
    h('div', { class: 'done-rows' },
      discC > 0 ? h('div', { id: 'done-disc' }, h('span', null, T.disc.line(discType, discMode, discVal)), h('strong', { class: 'num' }, '− ' + fmt(discC))) : null,
      h('div', null, h('span', null, D.total), h('strong', { class: 'num' }, fmt(totalC))),
      tipC > 0 ? h('div', { id: 'done-tip' }, h('span', null, T.tip.label), h('strong', { class: 'num' }, '+ ' + fmt(tipC))) : null,
      deliv ? h('div', { id: 'done-comm' }, h('span', null, T.deliv.comm(commBp / 100)), h('strong', { class: 'num' }, commC ? '− ' + fmt(commC) : fmt(0))) : null,
      deliv ? h('div', { id: 'done-net' }, h('span', null, T.deliv.net), h('strong', { class: 'num' }, fmt(totalC - commC))) : null,
      !deliv && received > 0 ? h('div', null, h('span', null, D.received), h('strong', { class: 'num' }, fmt(received))) : null),
    h('div', { class: 'done-btns' },
      h('div', { class: 'act-grid three' },
        h('button', { class: 'act-tile', type: 'button', id: 'sale-print', title: T.done.print, 'aria-label': T.done.print, onclick: () => { printSale(res.no).catch(() => toast(T.print.failed, 'bad')); } }, icon('print', 24), h('span', null, T.short.receipt)),
        h('button', { class: 'act-tile', type: 'button', id: 'sale-kitchen', title: T.done.kitchen, 'aria-label': T.done.kitchen, onclick: () => { printSale(res.no, { receipt: false, kitchen: true }).catch(() => toast(T.print.failed, 'bad')); } }, icon('foods', 24), h('span', null, T.short.kitchen)),
        h('button', { class: 'act-tile', type: 'button', id: 'sale-share', title: T.sharer.button, 'aria-label': T.sharer.button, onclick: () => shareReceipt(res.no) }, icon('share', 24), h('span', null, T.sharer.button))),
      h('button', { class: 'btn big wide-row', type: 'button', id: 'sale-done', onclick: closeTopSheet }, icon('check', 22), T.done.done)));
}
