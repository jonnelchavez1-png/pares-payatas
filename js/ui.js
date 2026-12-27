import { T } from './text.js';
import { icon } from './icons.js';

// Small helpers for building screens. Text is always set as text (never as HTML), so a food name can never inject code.

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'disabled' || k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  const add = (kid) => {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) kid.forEach(add);
    else el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  };
  kids.forEach(add);
  return el;
}

// ---- toast (short message at the bottom) ----
let toastTimer = null;
const TOAST_ICONS = { ok: 'check', warn: 'alert', info: 'info' };

// Good news and heads-ups: a card at the top that leaves by itself. Problems (kind 'bad'): a box in the middle
// that stays until it is read. options: title, icon, again: { label, run } adds a "try again" button.
export function toast(message, kind = 'info', options = {}) {
  if (kind === 'bad') { alertBox(message, options); return; }
  const box = document.getElementById('toast');
  if (!box) return;
  const look = TOAST_ICONS[kind] ? kind : 'info';
  box.replaceChildren(h('span', { class: 'toast-ico' }, icon(TOAST_ICONS[look], 20)), h('span', { class: 'toast-text' }, message));
  box.className = 'toast show ' + look;
  box.onclick = () => { box.className = 'toast'; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = 'toast'; }, look === 'warn' ? 6000 : 3500);
}

let closeAlert = null;

// The box for problems. It does not use the sheet history, so a screen closing under it does not take it along.
function alertBox(message, { title = T.common.problem, icon: name = 'alert', again } = {}) {
  if (closeAlert) closeAlert();
  const before = document.activeElement;
  const openedAt = Date.now();
  const done = () => closeAlert && closeAlert();
  const ok = h('button', { class: 'btn big wide' + (again ? ' secondary' : ''), type: 'button', id: 'alert-ok', onclick: done }, again ? T.common.close : T.common.okay);
  const retry = again ? h('button', { class: 'btn big wide', type: 'button', id: 'alert-again', onclick: () => { done(); again.run(); } }, again.label) : null;
  const back = h('div', { class: 'alert-back', onclick: (e) => { if (e.target === back) done(); } },
    h('div', { class: 'alert-card', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'alert-title', 'aria-describedby': 'alert-text' },
      h('span', { class: 'alert-ico' }, icon(name, 28)),
      h('h2', { id: 'alert-title' }, title),
      h('p', { id: 'alert-text' }, message),
      h('div', { class: 'alert-btns' }, retry, ok)));
  // the keys belong to the box while it is open (the payment keypad must not react underneath)
  const onKey = (e) => {
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); done(); }
    else if (e.key === 'Tab') {
      e.preventDefault();
      const all = [...back.querySelectorAll('button')];
      all[(all.indexOf(document.activeElement) + 1) % all.length].focus();
    } else if (!back.contains(document.activeElement)) e.preventDefault();
  };
  const onLeave = () => { if (Date.now() - openedAt > 600) done(); }; // the Android Back button
  document.body.append(back);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('popstate', onLeave);
  closeAlert = () => {
    closeAlert = null;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('popstate', onLeave);
    back.remove();
    if (before && before.isConnected) before.focus({ preventScroll: true });
  };
  // after the key press that may have caused this, so that Enter does not close it at once
  setTimeout(() => { if (back.isConnected) (retry || ok).focus({ preventScroll: true }); }, 0);
}

// ---- sheets (pop-up screens). The Android Back button closes the sheet instead of leaving the app. ----
const stack = [];

// dialog: a small question box in the middle of the screen, not a panel from the bottom.
export function openSheet(content, { label = T.common.dialog, onClose, wide = false, dialog = false } = {}) {
  const sheet = h('div', { class: 'sheet' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex: '-1' }, content);
  const back = h('div', { class: 'sheet-back' + (dialog ? ' center' : '') }, sheet);
  const note = document.getElementById('toast');
  if (note) note.className = 'toast'; // an old message must not sit on top of a new pop-up
  document.body.append(back);
  history.pushState({ sheet: stack.length + 1 }, '');
  stack.push({ back, onClose });
  sheet.focus();
  return sheet;
}

export function closeTopSheet() {
  if (stack.length) history.back(); // the popstate handler below does the removing
}

// Close every open pop-up at once (e.g. after saving a payment).
export function closeAllSheets() {
  if (stack.length) history.go(-stack.length);
}

export function sheetOpen() { return stack.length > 0; }

window.addEventListener('popstate', () => {
  const depth = (history.state && history.state.sheet) || 0; // how many pop-ups should still be open
  while (stack.length > depth) {
    const top = stack.pop();
    top.back.remove();
    if (top.onClose) top.onClose();
  }
});

// Yes/No question. Resolves true or false.
export function confirmSheet({ title, message, yes = T.common.yes, no = T.common.no, danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const done = (v) => { answer = v; closeTopSheet(); };
    openSheet(
      h('div', { class: 'sheet-body stack ask' },
        h('span', { class: 'alert-ico' + (danger ? '' : ' soft') }, icon(danger ? 'alert' : 'help', 28)),
        h('h2', null, title),
        message ? h('p', null, message) : null,
        h('div', { class: 'row end' },
          h('button', { class: 'btn secondary big', type: 'button', onclick: () => done(false) }, no),
          h('button', { class: 'btn big' + (danger ? ' danger' : ''), type: 'button', onclick: () => done(true) }, yes))),
      { label: title, dialog: true, onClose: () => resolve(answer) });
  });
}

// Long explanations stay out of sight behind a small (i) button, so a screen shows only what you act on.
export function hintify(body) {
  const ps = [...body.querySelectorAll('p, small.muted')].filter((p) => !p.id && !p.hasAttribute('role') && !p.closest('[hidden]') && !/\b(note|bad|ok)\b/.test(p.className)
    && !p.children.length && p.textContent.trim().length >= 45);
  if (!ps.length) return body;
  for (const p of ps) p.hidden = true;
  const btn = h('button', { class: 'pbtn hint-btn', type: 'button', title: 'Info', 'aria-label': 'Info', 'aria-expanded': 'false' }, icon('info', 20));
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    for (const p of ps) p.hidden = !open;
  });
  // in a pop-up it sits beside the close button; in a section it goes last, so it never lies over a field
  const close = body.querySelector(':scope > .row.between > .pbtn:last-child');
  if (close) {
    const tools = h('div', { class: 'row hint-tools' }, btn);
    close.before(tools);
    tools.append(close);
  } else body.append(h('div', { class: 'hint-row' }, btn));
  return body;
}

// ---- three-dots / drop-down menu: secondary actions stay out of sight until they are asked for ----
// items: [{ id?, icon?, label, onclick, danger?, on?, data? }] or a function returning that (read each time it opens).
let closeOpenMenu = null;
export function closeMenu(refocus = false) { if (closeOpenMenu) closeOpenMenu(refocus); }

// A dropdown that matches the other fields, with its own down arrow.
export const selectBox = (select, cls = '') => h('div', { class: ('select-wrap ' + cls).trim() }, select, icon('chevron', 20));

export function menuButton({ id, label, items, cls = 'pbtn', content = null }) {
  const btn = h('button', { class: cls + ' menu-btn', type: 'button', id, title: label, 'aria-label': label, 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, content || icon('more', 22));
  btn.addEventListener('click', () => {
    if (btn.getAttribute('aria-expanded') === 'true') closeMenu(true);
    else showMenu(btn, typeof items === 'function' ? items() : items, label);
  });
  return btn;
}

function showMenu(btn, items, label) {
  closeMenu();
  const list = h('div', { class: 'pop', role: 'menu', 'aria-label': label, id: btn.id ? btn.id + '-menu' : null },
    items.filter(Boolean).map((it) => h('button', { class: 'pop-item' + (it.danger ? ' danger' : '') + (it.on ? ' on' : ''), type: 'button', role: 'menuitem', id: it.id, ...it.data,
      onclick: () => { closeMenu(true); it.onclick(); } },
      it.icon ? icon(it.icon, 20) : null, h('span', { class: 'pop-label' }, it.label), it.on ? icon('check', 18) : null)));
  const veil = h('div', { class: 'pop-veil', onclick: () => closeMenu(true) });
  // while the menu is open the keys belong to it (the payment keypad must not react underneath)
  const onKey = (e) => {
    e.stopPropagation();
    const all = [...list.querySelectorAll('.pop-item')];
    const at = all.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); all[(at + 1) % all.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); all[(at - 1 + all.length) % all.length].focus(); }
    else if (e.key === 'Tab') closeMenu(true);
  };
  const onAway = () => closeMenu();
  document.body.append(veil, list);
  btn.setAttribute('aria-expanded', 'true');
  const r = btn.getBoundingClientRect();
  const w = list.offsetWidth; const hh = list.offsetHeight;
  const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
  const below = r.bottom + 6;
  list.style.left = left + 'px';
  list.style.top = (below + hh <= window.innerHeight - 8 ? below : Math.max(8, r.top - hh - 6)) + 'px';
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('popstate', onAway);
  window.addEventListener('hashchange', onAway);
  window.addEventListener('resize', onAway);
  closeOpenMenu = (refocus) => {
    closeOpenMenu = null;
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('popstate', onAway);
    window.removeEventListener('hashchange', onAway);
    window.removeEventListener('resize', onAway);
    veil.remove(); list.remove();
    btn.setAttribute('aria-expanded', 'false');
    if (refocus && btn.isConnected) btn.focus({ preventScroll: true });
  };
  const first = list.querySelector('.pop-item');
  if (first) first.focus({ preventScroll: true });
}
