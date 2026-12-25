// "Bibilhin": the shopping list, opened from Paninda. When something arrives, one tap takes it off the list,
// adds the portions to a counted food and (if wanted) writes the money into Gastos.
import { h, openSheet, closeTopSheet, toast } from './ui.js';
import { icon } from './icons.js';
import { fmt, parseMoney } from './money.js';
import { getMeta, setMeta, adjustStock, saveExpense, getMenu, localParts } from './db.js';
import { foodState, effectiveMenu, isCombo } from './sales.js';
import { cleanShop, shopTotalC, MAX_SHOP } from './plan.js';
import { T } from './text.js';

const KEY = 'shopList';
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const getShop = async () => cleanShop(await getMeta(KEY));
const saveShop = (list) => setMeta(KEY, cleanShop(list));

// onDone() runs when the list is closed, so the screen behind it shows the new stock.
export async function openShop(onDone) {
  const S = T.plan.shop;
  let list = await getShop();
  let busy = false;
  const rows = h('div', { class: 'shop-list', id: 'shop-list' });
  const total = h('strong', { class: 'num', id: 'shop-total' });
  const toExpense = h('input', { type: 'checkbox', id: 'shop-to-exp', checked: true });
  const fromDrawer = h('input', { type: 'checkbox', id: 'shop-drawer', checked: true });
  toExpense.addEventListener('change', () => { fromDrawer.disabled = !toExpense.checked; });
  const nameIn = h('input', { class: 'text-input', id: 'shop-name', type: 'text', maxlength: '40', autocomplete: 'off', placeholder: S.namePh, 'aria-label': S.name });
  const qtyIn = h('input', { class: 'text-input num', id: 'shop-qty', type: 'text', inputmode: 'numeric', maxlength: '4', autocomplete: 'off', placeholder: S.qtyPh, 'aria-label': S.qty });
  const priceIn = h('input', { class: 'text-input num', id: 'shop-price', type: 'text', inputmode: 'decimal', maxlength: '9', autocomplete: 'off', placeholder: S.pricePh, 'aria-label': S.price });
  const lowBox = h('div', { class: 'row wrap', id: 'shop-low' });
  const menu = effectiveMenu(await getMenu());

  async function commit(next) {
    try { await saveShop(next); list = await getShop(); } catch { toast(T.sell.saveFail, 'bad'); }
    paint();
  }

  async function arrived(item) {
    if (busy) return;
    busy = true;
    try {
      // Off the list first, so a second tap can never add the stock or the expense twice.
      await saveShop((await getShop()).filter((x) => x.id !== item.id));
      if (item.menuId && menu.some((m) => m.id === item.menuId && m.stock != null && !isCombo(m))) await adjustStock({ id: item.menuId, add: item.qty });
      if (toExpense.checked && item.priceC) {
        const ts = Date.now();
        await saveExpense({ id: 'x' + newId(), ts, category: 'ingredients', amountC: item.priceC * item.qty, date: localParts(ts).date, note: item.name, fromDrawer: fromDrawer.checked });
      }
      list = await getShop();
      toast(S.done(item.name), 'ok');
    } catch { toast(T.sell.saveFail, 'bad'); }
    busy = false;
    paint();
  }

  function add(name, qty, priceC, menuId) {
    if (list.length >= MAX_SHOP) { toast(S.full, 'bad'); return false; }
    commit([...list, { id: newId(), name, qty, priceC, ...(menuId ? { menuId } : {}) }]);
    return true;
  }

  function addTyped() {
    const name = nameIn.value.trim();
    if (!name) { nameIn.focus(); return; }
    const qty = qtyIn.value.trim() === '' ? 1 : Number(qtyIn.value.trim());
    if (!Number.isInteger(qty) || qty < 1) { qtyIn.focus(); toast(S.badQty, 'bad'); return; }
    const priceC = priceIn.value.trim() === '' ? null : parseMoney(priceIn.value);
    if (priceIn.value.trim() !== '' && !priceC) { priceIn.focus(); toast(S.badPrice, 'bad'); return; }
    const food = menu.find((m) => m.stock != null && !isCombo(m) && m.name.toLowerCase() === name.toLowerCase());
    if (add(name, qty, priceC, food?.id)) { nameIn.value = ''; qtyIn.value = ''; priceIn.value = ''; nameIn.focus(); }
  }
  for (const el of [nameIn, qtyIn, priceIn]) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } });

  function paint() {
    rows.replaceChildren(...(list.length ? list.map((x) => h('div', { class: 'shop-row', 'data-shop': x.name },
      h('span', { class: 'shop-main' }, h('strong', null, x.name),
        h('small', { class: 'muted num' }, (x.priceC ? `${x.qty} × ${fmt(x.priceC)} = ${fmt(x.priceC * x.qty)}` : S.times(x.qty)) + (x.menuId ? ' · ' + S.toStock(x.qty) : ''))),
      h('button', { class: 'btn small', type: 'button', 'data-act': 'arrived', onclick: () => arrived(x) }, icon('check', 18), S.arrived),
      h('button', { class: 'pbtn', type: 'button', 'data-act': 'remove', title: T.short.remove, 'aria-label': T.short.remove + ': ' + x.name, onclick: () => commit(list.filter((y) => y.id !== x.id)) }, icon('close', 18))))
      : [h('p', { class: 'muted empty-state' }, S.empty)]));
    total.textContent = fmt(shopTotalC(list));
    // foods that are running out and are not on the list yet: one tap puts them on it
    const low = menu.filter((m) => !m.hidden && !isCombo(m) && foodState(m) !== 'ok' && !list.some((x) => x.name.toLowerCase() === m.name.toLowerCase())).slice(0, 8);
    lowBox.hidden = !low.length;
    lowBox.replaceChildren(...(low.length ? [h('span', { class: 'label shop-low-title' }, S.lowTitle),
      ...low.map((m) => h('button', { class: 'chip', type: 'button', 'data-low': m.id, onclick: () => { nameIn.value = m.name; qtyIn.focus(); } }, '+ ' + m.name))] : []));
  }
  paint();

  openSheet(h('div', { class: 'sheet-body stack', id: 'shop-sheet' },
    h('div', { class: 'row between' }, h('h2', null, S.title),
      h('button', { class: 'pbtn', type: 'button', title: T.common.close, 'aria-label': T.common.close, onclick: closeTopSheet }, icon('close', 22))),
    lowBox,
    rows,
    h('div', { class: 'total-row' }, h('span', null, T.sell.total), total),
    h('div', { class: 'shop-add' }, nameIn, qtyIn, priceIn,
      h('button', { class: 'btn secondary', type: 'button', id: 'shop-add', onclick: addTyped }, icon('plus', 20), S.add)),
    h('label', { class: 'check-row' }, toExpense, h('span', null, S.toExpense)),
    h('label', { class: 'check-row' }, fromDrawer, h('span', null, S.fromDrawer))),
  { label: S.title, onClose: onDone });
}
