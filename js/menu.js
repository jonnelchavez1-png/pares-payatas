// The editor for ONE food: name, price, puhunan (cost), category, optional stock count, shown/hidden, place in the list, remove.
// Old sales never change (each sale kept its own copy of the name, price and cost).
import { h, openSheet, closeTopSheet, confirmSheet, toast, hintify } from './ui.js';
import { icon } from './icons.js';
import { parseMoney, plain } from './money.js';
import { saveMenuItem, deleteMenuItem, moveMenuItem, getMenu } from './db.js';
import { FOOD_CATS, guessCat, isCombo, comboCostC, MAX_PARTS, MAX_PART_QTY } from './sales.js';
import { fmt } from './money.js';
import { T } from './text.js';
import { margin, servingCostC } from './plan.js';
import { shrinkPhoto } from './photo.js';
import { productPhoto } from './product-images.js';

const newId = () => 'm' + (crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
const pesos = (c) => (c % 100 ? plain(c) : String(c / 100));

// item = the food to change, or null for a new one. done() runs when the editor closes (to refresh the list behind it).
export async function openFoodEditor(item, done) {
  let all = [];
  try { all = await getMenu(); } catch { /* the combo part list is then empty; everything else still works */ }
  if (item) item = all.find((x) => x.id === item.id) || item; // always edit the saved row, never a display copy
  const isNew = !item;
  const nameInput = h('input', { id: 'm-name', class: 'text-input', type: 'text', maxlength: '40', autocomplete: 'off', value: item ? item.name : '' });
  const priceInput = h('input', { id: 'm-price', class: 'text-input num', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0', value: item ? pesos(item.priceC) : '' });
  const costInput = h('input', { id: 'm-cost', class: 'text-input num', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0', value: item && item.costC != null ? pesos(item.costC) : '' });
  const shown = h('input', { id: 'm-shown', type: 'checkbox', checked: item ? !item.hidden : true });
  const track = h('input', { id: 'm-track', type: 'checkbox', checked: !!(item && item.stock != null) });
  const stockInput = h('input', { id: 'm-stock', class: 'text-input num', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', value: item && item.stock != null ? String(item.stock) : '' });
  const stockBox = h('div', { class: 'field' }, h('label', { for: 'm-stock', class: 'label' }, T.menu.stockLabel), stockInput, h('small', { class: 'muted' }, T.menu.stockHint));
  let cat = item ? item.cat : '';
  // Combo: several foods sold together for one price. Its cost and stock come from its parts.
  const candidates = all.filter((f) => !isCombo(f) && (!item || f.id !== item.id)).sort((a, b) => (a.sort || 0) - (b.sort || 0));
  const usedAsPart = !!item && all.some((x) => x.id !== item.id && isCombo(x) && x.parts.some((p) => p.id === item.id)); // cannot be a combo itself then
  const qtys = new Map((item && isCombo(item) ? item.parts : []).map((p) => [p.id, p.qty]));
  const comboOn = h('input', { id: 'm-combo', type: 'checkbox', checked: !!(item && isCombo(item)), disabled: usedAsPart || !candidates.length });
  const comboCost = h('p', { class: 'muted num', id: 'combo-cost', role: 'status' });
  const partRows = candidates.map((f) => {
    const q = h('span', { class: 'num part-qty', 'data-qty': f.id }, String(qtys.get(f.id) || 0));
    const set = (n) => {
      const total = [...qtys.values()].filter((v) => v > 0).length;
      if (n > 0 && !(qtys.get(f.id) > 0) && total >= MAX_PARTS) { err.textContent = T.combo.tooMany(MAX_PARTS); return; }
      err.textContent = '';
      n = Math.max(0, Math.min(MAX_PART_QTY, n));
      if (n) qtys.set(f.id, n); else qtys.delete(f.id);
      q.textContent = String(n); row.classList.toggle('on', n > 0); paintCombo();
    };
    const row = h('div', { class: 'part-row' + (qtys.get(f.id) ? ' on' : ''), 'data-part': f.id },
      h('span', { class: 'part-name' }, f.name),
      h('button', { class: 'btn secondary small', type: 'button', 'aria-label': '−', 'data-act': 'minus', onclick: () => set((qtys.get(f.id) || 0) - 1) }, '−'),
      q,
      h('button', { class: 'btn secondary small', type: 'button', 'aria-label': '+', 'data-act': 'plus', onclick: () => set((qtys.get(f.id) || 0) + 1) }, '+'));
    return row;
  });
  const comboBox = h('div', { class: 'field combo-box', id: 'combo-box', hidden: true },
    h('span', { class: 'label' }, T.combo.partsLabel), h('small', { class: 'muted' }, T.combo.partsHint(MAX_PARTS)),
    h('div', { class: 'part-list' }, partRows), comboCost);
  const chosen = () => [...qtys].filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty }));
  const costField = h('div', { class: 'field', id: 'cost-field' });
  function paintCombo() {
    const on = comboOn.checked;
    comboBox.hidden = !on; costField.hidden = on; stockWrap.hidden = on;
    if (on) {
      const parts = chosen();
      const c = parts.length ? comboCostC({ parts }, new Map(all.map((f) => [f.id, f]))) : null;
      comboCost.textContent = !parts.length ? '' : c == null ? T.combo.costUnknown : T.combo.cost(fmt(c));
    }
  }
  const stockWrap = h('div', { class: 'stack', id: 'stock-wrap' });
  const err = h('div', { class: 'pin-msg', role: 'alert' });
  const warn = h('div', { class: 'pin-msg warn' });
  let busy = false;

  let photo = item ? item.photo || null : null;
  const preview = h('img', { class: 'photo-preview', alt: '' });
  const photoInput = h('input', { id: 'm-photo', type: 'file', accept: 'image/*' });
  const photoRemove = h('button', { class: 'btn secondary small', type: 'button', id: 'm-photo-remove', onclick: () => { photo = null; photoInput.value = ''; paintPhoto(); } }, T.menu.photoRemove);
  function paintPhoto() {
    const src = photo || productPhoto(nameInput.value);
    preview.hidden = !src;
    if (src) preview.src = src;
    photoRemove.hidden = !photo;
  }
  photoInput.addEventListener('change', async () => {
    const file = photoInput.files && photoInput.files[0];
    if (!file) return;
    try { photo = await shrinkPhoto(file); err.textContent = ''; paintPhoto(); } catch { err.textContent = T.menu.photoBad; }
  });
  nameInput.addEventListener('input', paintPhoto);

  const catBtns = new Map(FOOD_CATS.map((c) => [c, h('button', { class: 'chip', type: 'button', 'data-cat': c, onclick: () => { cat = c; paintCats(); } }, T.cats[c])]));
  function paintCats() { const shownCat = cat || guessCat(nameInput.value); for (const [c, b] of catBtns) { b.classList.toggle('on', c === shownCat); b.setAttribute('aria-pressed', String(c === shownCat)); } }
  function paintStock() { stockBox.hidden = !track.checked; }
  track.addEventListener('change', () => { paintStock(); if (track.checked) stockInput.focus(); });
  nameInput.addEventListener('input', paintCats);

  async function save() {
    if (busy) return;
    const name = nameInput.value.replace(/\s+/g, ' ').trim();
    const priceC = parseMoney(priceInput.value);
    const costText = costInput.value.trim();
    const costC = costText === '' ? null : parseMoney(costText);
    if (!name) { err.textContent = T.menu.needName; nameInput.focus(); return; }
    if (!priceC || priceC <= 0) { err.textContent = T.menu.needPrice; priceInput.focus(); return; }
    const parts = comboOn.checked ? chosen() : null;
    if (parts && (!parts.length || (parts.length === 1 && parts[0].qty < 2))) { err.textContent = T.combo.needParts; return; }
    if (!parts && costText !== '' && costC === null) { err.textContent = T.menu.badCost; costInput.focus(); return; }
    let stock; // undefined = leave the saved number alone
    if (parts) stock = null;
    else if (!track.checked) stock = null;
    else if (!item || item.stock == null || stockInput.value.trim() !== String(item.stock)) {
      const s = stockInput.value.trim();
      if (!/^\d{1,4}$/.test(s)) { err.textContent = T.menu.badStock; stockInput.focus(); return; }
      stock = parseInt(s, 10);
    }
    busy = true;
    try {
      await saveMenuItem({ id: item ? item.id : newId(), name, priceC, costC, hidden: !shown.checked, sort: item ? item.sort : undefined, cat: cat || guessCat(name), stock, soldOut: item ? item.soldOut : false, photo, ...(parts ? { parts } : {}) });
      toast(isNew ? T.menu.added : T.menu.saved, 'ok');
      closeTopSheet();
    } catch (e) {
      busy = false;
      err.textContent = e.message === 'DUP_NAME' ? T.menu.dupName : e.message === 'BAD_PRICE' ? T.menu.needPrice : e.message === 'BAD_COST' ? T.menu.badCost : e.message === 'BAD_STOCK' ? T.menu.badStock : e.message === 'BAD_PARTS' ? T.combo.badParts : e.message === 'NEED_NAME' ? T.menu.needName : T.menu.fail;
    }
  }

  async function remove() {
    if (!(await confirmSheet({ title: T.menu.removeTitle(item.name), message: T.menu.removeMsg, yes: T.menu.removeYes, no: T.menu.removeNo, danger: true }))) return;
    try { await deleteMenuItem(item.id); toast(T.menu.removed, 'ok'); closeTopSheet(); } catch { err.textContent = T.menu.fail; }
  }

  async function move(dir) {
    try { await moveMenuItem(item.id, dir); toast(T.menu.saved, 'ok'); } catch { err.textContent = T.menu.fail; }
  }

  const checkOver = () => {
    const p = parseMoney(priceInput.value); const c = costInput.value.trim() === '' ? null : parseMoney(costInput.value);
    warn.textContent = p && c != null && c > p ? T.menu.costOver : '';
    const m = margin(p, c);
    profitLine.textContent = !m ? '' : m.profitC < 0 ? T.plan.margin.loss(fmt(-m.profitC)) : T.plan.margin.profit(fmt(m.profitC), m.pct);
    profitLine.classList.toggle('loss', !!m && m.profitC < 0);
  };
  const profitLine = h('p', { class: 'margin-line num', id: 'margin-line', role: 'status' });
  const M = T.plan.margin;
  const packPrice = h('input', { id: 'pack-price', class: 'text-input num', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0' });
  const packCount = h('input', { id: 'pack-count', class: 'text-input num', type: 'text', inputmode: 'numeric', maxlength: '6', autocomplete: 'off', placeholder: '0' });
  const fromPack = () => {
    const c = servingCostC(parseMoney(packPrice.value), Number(packCount.value.trim()));
    if (c != null) { costInput.value = pesos(c); checkOver(); }
  };
  packPrice.addEventListener('input', fromPack); packCount.addEventListener('input', fromPack);
  const packBox = h('details', { class: 'more pack-box', id: 'pack-box' }, h('summary', null, M.pack),
    h('div', { class: 'pack-grid' },
      h('label', { class: 'field' }, h('span', { class: 'label' }, M.packPrice), packPrice),
      h('label', { class: 'field' }, h('span', { class: 'label' }, M.packCount), packCount)));
  priceInput.addEventListener('input', checkOver); costInput.addEventListener('input', checkOver);
  for (const el of [nameInput, priceInput, costInput, stockInput]) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });

  const body =
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' }, h('h2', null, isNew ? T.menu.newTitle : T.menu.editTitle(item.name)), h('button', { class: 'pbtn', type: 'button', title: T.menu.close, 'aria-label': T.menu.close, onclick: closeTopSheet }, icon('close', 22))),
      h('div', { class: 'field' }, h('label', { for: 'm-name', class: 'label' }, T.menu.name), nameInput),
      h('div', { class: 'field' }, h('label', { for: 'm-price', class: 'label' }, T.menu.price + ' (₱)'), priceInput),
      h('label', { class: 'check', for: 'm-combo' }, comboOn, h('span', null, usedAsPart ? T.combo.toggleUsed : T.combo.toggle)),
      comboBox,
      costField,
      warn,
      h('div', { class: 'field' }, h('label', { for: 'm-photo', class: 'label' }, T.menu.photo), preview, photoInput, h('div', { class: 'row wrap' }, photoRemove), h('small', { class: 'muted' }, T.menu.photoHint)),
      h('div', { class: 'field' }, h('span', { class: 'label' }, T.menu.cat), h('div', { class: 'row wrap' }, [...catBtns.values()])),
      stockWrap,
      h('label', { class: 'check', for: 'm-shown' }, shown, h('span', null, T.menu.visible)),
      err,
      h('button', { class: 'btn big wide', type: 'button', onclick: save }, T.menu.save),
      isNew ? null : h('div', { class: 'field' }, h('span', { class: 'label' }, T.menu.orderLabel),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn secondary small', type: 'button', 'data-act': 'up', onclick: () => move(-1) }, '▲ ' + T.menu.moveUp),
          h('button', { class: 'btn secondary small', type: 'button', 'data-act': 'down', onclick: () => move(1) }, '▼ ' + T.menu.moveDown))),
      isNew ? null : h('button', { class: 'btn secondary danger-text wide', type: 'button', onclick: remove }, T.menu.remove));
  costField.append(h('label', { for: 'm-cost', class: 'label' }, T.menu.cost + ' (₱)'), costInput, h('small', { class: 'muted' }, T.menu.costHint), profitLine, packBox);
  checkOver();
  stockWrap.append(h('label', { class: 'check', for: 'm-track' }, track, h('span', null, T.menu.track)), stockBox);
  openSheet(hintify(body), { label: isNew ? T.menu.newTitle : T.menu.editTitle(item.name), onClose: done });
  comboOn.addEventListener('change', () => { err.textContent = ''; paintCombo(); });
  paintCats(); paintStock(); paintPhoto(); paintCombo();
  nameInput.focus();
}
