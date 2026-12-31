// PANINDA tab: all foods and drinks. Anyone can add stock ("Dagdag") or mark "Ubos na".
// Changing a price or puhunan, adding or removing a food needs the PIN.
import { h, openSheet, closeTopSheet, toast } from './ui.js';
import { icon } from './icons.js';
import { fmt } from './money.js';
import { getMenu, adjustStock, setSoldOut, setMenuHidden, addStarterItems, setLowAt, getChanges, localParts } from './db.js';
import { FOOD_CATS, CAT_ICONS, foodState, lowLimit, LOW_STOCK, effectiveMenu, isCombo } from './sales.js';
import { openFoodEditor } from './menu.js';
import { productPhoto } from './product-images.js';
import { requirePin } from './pin.js';
import { openShop, getShop } from './shop.js';
import { askReason } from './reason.js';
import { niceDate, niceTime } from './dates.js';
import { T } from './text.js';

let search = '';
let catFilter = 'all';

function productLabel(name) {
  const match = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(name);
  return match ? { name: match[1].trim(), variant: match[2].trim() } : { name, variant: '' };
}

export async function renderFoods(root) {
  const refresh = () => renderFoods(root);
  const menu = effectiveMenu(await getMenu()); // a combo shows the stock and cost that follow from its parts
  const usedCats = FOOD_CATS.filter((c) => menu.some((m) => m.cat === c));
  if (catFilter !== 'all' && !usedCats.includes(catFilter)) catFilter = 'all';
  const list = h('div', { class: 'menu-list' });
  const countEl = h('p', { class: 'muted', role: 'status' });

  const chips = h('div', { class: 'filters cats' }, ['all', ...usedCats].map((c) =>
    h('button', { class: 'chip' + (catFilter === c ? ' on' : '') + ' cat-chip-' + c, type: 'button', 'data-cat': c, 'aria-pressed': String(catFilter === c),
      onclick: () => { catFilter = c; refresh(); } }, icon(CAT_ICONS[c], 16), T.cats[c])));

  function stockTag(m) {
    const st = foodState(m);
    if (st === 'out') return h('span', { class: 'tag out' }, T.foods.outTag);
    if (m.stock == null) return h('span', { class: 'tag soft' }, T.foods.notCounted);
    return h('span', { class: 'tag ' + (st === 'low' ? 'low' : 'good') }, T.foods.left(m.stock) + (st === 'low' ? ' · ' + T.foods.lowTag : ''));
  }

  async function toggleOut(m) {
    try {
      await setSoldOut(m.id, !m.soldOut);
      toast(m.soldOut ? T.foods.markedBack(m.name) : T.foods.markedOut(m.name), 'ok');
    } catch { toast(T.foods.fail, 'bad'); }
    refresh();
  }

  async function toggleHidden(m) {
    try {
      await setMenuHidden(m.id, !m.hidden);
      toast(m.hidden ? T.foods.shownInSell(m.name) : T.foods.hiddenFromSell(m.name), 'ok');
    } catch { toast(T.foods.fail, 'bad'); }
    refresh();
  }

  // One tap on a food opens its actions (add stock, sold out, hide, edit), so the list stays short and easy to scan.
  function openActions(m) {
    let next = null; // what to open once this pop-up is gone (opening one while another is closing would close the new one too)
    const then = (fn) => { next = fn; closeTopSheet(); };
    openSheet(
      h('div', { class: 'sheet-body stack', id: 'food-actions' },
        h('div', { class: 'row between' }, h('h2', null, m.name), h('button', { class: 'pbtn', type: 'button', title: T.menu.close, 'aria-label': T.menu.close, onclick: closeTopSheet }, icon('close', 22))),
        h('div', { class: 'row wrap tags' }, isCombo(m) ? h('span', { class: 'tag soft' }, T.combo.tag) : null, stockTag(m), m.hidden ? h('span', { class: 'tag partial' }, T.menu.hiddenTag) : null),
        h('p', { class: 'muted num' }, fmt(m.priceC) + ' · ' + (m.costC == null ? T.menu.noCost : T.menu.costShort(fmt(m.costC)))),
        isCombo(m) ? h('p', { class: 'muted', id: 'combo-parts' }, T.combo.has(m.parts.map((p) => (menu.find((f) => f.id === p.id) || { name: '?' }).name + (p.qty > 1 ? ' ×' + p.qty : '')).join(' + '))) : h('button', { class: 'act-tile primary', type: 'button', 'data-act': 'stock', onclick: () => then(() => openStock(m, refresh)) }, icon('box', 26), h('span', null, T.foods.stockBtn)),
        m.stock === 0 ? null : h('button', { class: 'act-tile', type: 'button', 'data-act': 'out', onclick: async () => { await toggleOut(m); closeTopSheet(); } }, icon(m.soldOut ? 'check' : 'close', 26), h('span', null, m.soldOut ? T.foods.backBtn : T.foods.outBtn)),
        h('button', { class: 'act-tile', type: 'button', 'data-act': 'visibility', onclick: async () => { await toggleHidden(m); closeTopSheet(); } }, icon('eye', 26), h('span', null, m.hidden ? T.foods.showInSell : T.foods.hideFromSell)),
        h('button', { class: 'act-tile', type: 'button', 'data-act': 'edit', onclick: async () => { if (await requirePin()) then(() => openFoodEditor(m, refresh)); } }, icon('edit', 26), h('span', null, T.foods.edit))),
      { label: m.name, onClose: () => { if (next) setTimeout(next, 0); } });
  }

  function paintList() {
    const q = search.trim().toLowerCase();
    const rows = menu.filter((m) => (catFilter === 'all' || m.cat === catFilter) && (!q || m.name.toLowerCase().includes(q)));
    countEl.textContent = T.foods.count(rows.length);
    list.replaceChildren(...(rows.length ? rows.map((m) => {
      const label = productLabel(m.name);
      const photo = m.photo || productPhoto(m.name);
      return h('button', { class: 'menu-row2' + (m.hidden ? ' is-hidden' : ''), type: 'button', 'data-id': m.id, 'aria-label': m.name, onclick: () => openActions(m) },
        photo ? h('img', { class: 'menu-thumb', src: photo, alt: '', loading: 'lazy', decoding: 'async' })
          : h('span', { class: 'menu-thumb menu-thumb-icon cat-icon-' + (m.cat || 'pares') }, icon(CAT_ICONS[m.cat || 'pares'], 22)),
        h('span', { class: 'menu-main' },
          h('strong', null, label.name, label.variant ? h('small', { class: 'product-variant' }, ' ' + label.variant) : null),
          h('span', { class: 'menu-sub' },
            h('span', { class: 'num menu-price' }, fmt(m.priceC) + (m.hidden ? ' · ' + T.menu.hiddenTag : '')),
            m.stock == null && foodState(m) !== 'out' ? (isCombo(m) ? h('span', { class: 'tag soft' }, T.combo.tag) : null) : stockTag(m))),
        icon('more', 18));
    }) : [h('p', { class: 'empty-state' }, menu.length ? T.foods.noMatch : T.foods.none)]));
  }

  async function addStarter() {
    if (!(await requirePin())) return;
    try { toast(T.foods.starterDone(await addStarterItems()), 'ok'); } catch { toast(T.foods.fail, 'bad'); }
    refresh();
  }

  const toBuy = (await getShop()).length;
  const searchBox = h('input', { type: 'search', class: 'text-input', id: 'foods-search', 'aria-label': T.foods.search, placeholder: T.foods.search, autocomplete: 'off', value: search,
    oninput: (e) => { search = e.target.value; paintList(); } });

  root.replaceChildren(h('section', { class: 'page foods-page' },
    h('h2', { class: 'sr-only' }, T.foods.title),
    h('button', { class: 'btn fab', type: 'button', id: 'add-food', onclick: async () => { if (await requirePin()) openFoodEditor(null, refresh); } }, icon('plus', 22), T.foods.add),
    searchBox, chips,
    h('div', { class: 'row between count-row' }, countEl,
      h('button', { class: 'btn small secondary', type: 'button', id: 'open-shop', onclick: () => openShop(refresh) }, icon('cart', 18), T.plan.shop.btn(toBuy))),
    list,
    h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, T.foods.intro),
      h('p', { class: 'muted small' }, T.foods.starterHint),
      h('button', { class: 'btn secondary', type: 'button', id: 'add-starter', onclick: addStarter }, T.foods.starter),
      h('button', { class: 'btn secondary', type: 'button', id: 'open-history', onclick: openHistory }, T.history.title))));
  paintList();
}

// Who changed which stock, price or cost, and when. Sales and refunds are not listed here: they are in Reports.
function changeText(c) {
  const H = T.history;
  if (c.what === 'added') return H.added(fmt(c.to));
  if (c.what === 'removed') return H.removed;
  if (c.what === 'name') return H.name(c.from, c.to);
  const show = (v) => (v == null ? H.none : c.what === 'stock' ? String(v) : fmt(v));
  return H[c.what](show(c.from), show(c.to));
}
async function openHistory() {
  let rows = [];
  try { rows = (await getChanges()).slice(0, 100); } catch { toast(T.foods.fail, 'bad'); return; }
  openSheet(
    h('div', { class: 'sheet-body stack', id: 'history' },
      h('div', { class: 'row between' }, h('h2', null, T.history.title), h('button', { class: 'pbtn', type: 'button', title: T.menu.close, 'aria-label': T.menu.close, onclick: closeTopSheet }, icon('close', 22))),
      rows.length ? rows.map((c) => {
        const at = localParts(c.ts);
        return h('div', { class: 'refund-item' },
          h('div', { class: 'kv' }, h('strong', null, c.name), h('span', { class: 'muted small' }, niceDate(at.date) + ' · ' + niceTime(at.time))),
          h('small', { class: 'muted' }, [changeText(c), c.why, c.by ? T.history.by(c.by) : ''].filter(Boolean).join(' · ')));
      }) : h('p', { class: 'empty-state' }, T.history.empty)),
    { label: T.history.title });
}

// "Dagdag": add portions after cooking or buying more, or fix the exact number.
function openStock(m, done) {
  const addInput = h('input', { id: 's-add', class: 'text-input num', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0' });
  const setInput = h('input', { id: 's-set', class: 'text-input num', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', value: m.stock != null ? String(m.stock) : '' });
  const err = h('div', { class: 'pin-msg', role: 'alert' });
  let busy = false;

  async function run(fn, okText) {
    if (busy) return;
    busy = true;
    try { await fn(); toast(okText(), 'ok'); closeTopSheet(); } catch (e) { busy = false; err.textContent = e && e.message === 'BAD_STOCK' ? T.foods.needNumber : T.foods.fail; }
  }
  function doAdd() {
    const s = addInput.value.trim();
    if (!/^\d{1,4}$/.test(s) || parseInt(s, 10) < 1) { err.textContent = T.foods.needNumber; addInput.focus(); return; }
    const n = parseInt(s, 10);
    return run(async () => { m = await adjustStock({ id: m.id, add: n }); }, () => T.foods.stockDone(m.name, m.stock));
  }
  function doSet() {
    const s = setInput.value.trim();
    if (!/^\d{1,4}$/.test(s)) { err.textContent = T.foods.needNumberSet; setInput.focus(); return; }
    const n = parseInt(s, 10);
    const save = (why) => run(async () => { m = await adjustStock({ id: m.id, set: n, why }); }, () => T.foods.stockDone(m.name, m.stock));
    if (busy || m.stock == null || n >= m.stock) return save();
    // the count goes down without a sale: keep why (spoiled, miscounted, given free)
    return askReason({ title: T.history.askTitle, message: T.history.askMsg(m.name, m.stock, n), chips: T.history.reasons, confirm: T.history.confirm })
      .then((why) => { if (why) setTimeout(() => save(why), 0); });
  }
  const lowInput = h('input', { id: 's-low', class: 'text-input num', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: String(LOW_STOCK), value: Number.isInteger(m.lowAt) ? String(m.lowAt) : '' });
  function doLow() {
    const s = lowInput.value.trim();
    if (s !== '' && !/^\d{1,4}$/.test(s)) { err.textContent = T.foods.needNumberSet; lowInput.focus(); return; }
    const n = s === '' ? null : parseInt(s, 10);
    return run(async () => { m = await setLowAt(m.id, n); }, () => T.foods.lowAtSaved(m.name, lowLimit(m)));
  }
  function doStop() { return run(async () => { await adjustStock({ id: m.id, set: null }); }, () => T.foods.stockStopped(m.name)); }
  addInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });
  lowInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doLow(); } });
  setInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doSet(); } });

  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' }, h('h2', null, T.foods.stockTitle(m.name)), h('button', { class: 'btn secondary', type: 'button', onclick: closeTopSheet }, T.menu.close)),
      h('p', { class: 'stock-now' }, m.stock != null ? T.foods.stockNow(m.stock) : T.foods.stockNone),
      h('p', { class: 'muted' }, T.foods.stockHint),
      h('div', { class: 'row wrap' }, [5, 10, 20, 30].map((n) => h('button', { class: 'chip', type: 'button', 'data-add': String(n), onclick: () => { addInput.value = String(n); err.textContent = ''; } }, '+' + n))),
      h('div', { class: 'field' }, h('label', { for: 's-add', class: 'label' }, T.foods.stockCustom), addInput),
      h('button', { class: 'btn big wide', type: 'button', id: 's-add-go', onclick: doAdd }, T.foods.stockAdd),
      err,
      h('div', { class: 'card stack' },
        h('h3', null, T.foods.stockSetTitle),
        h('p', { class: 'muted' }, T.foods.stockSetHint),
        h('div', { class: 'row wrap' }, setInput, h('button', { class: 'btn secondary', type: 'button', id: 's-set-go', onclick: doSet }, T.foods.stockSet)),
        m.stock != null ? h('button', { class: 'btn secondary danger-text', type: 'button', onclick: doStop }, T.foods.stockStop) : null),
      m.stock == null ? null : h('div', { class: 'card stack', id: 'low-card' },
        h('h3', null, T.foods.lowAtTitle),
        h('p', { class: 'muted' }, T.foods.lowAtHint(LOW_STOCK)),
        h('div', { class: 'row wrap' }, lowInput, h('button', { class: 'btn secondary', type: 'button', id: 's-low-go', onclick: doLow }, T.foods.lowAtSave)))),
    { label: T.foods.stockTitle(m.name), onClose: done });
  addInput.focus();
}
