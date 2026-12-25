// "Gabay": a short tour for the first day, then a checklist of what is set up. Nothing here is forced:
// it is offered on a brand new app and always sits in the ⋮ menu.
import { h, openSheet, closeTopSheet } from './ui.js';
import { icon } from './icons.js';
import { getMeta, getMenu } from './db.js';
import { getQr } from './qr.js';
import { printerName } from './printer-connection.js';
import { T } from './text.js';

const KEY = 'grace-paresan.guide';
export const guideSeen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
export const markGuideSeen = () => { try { localStorage.setItem(KEY, '1'); } catch { /* it will just be offered again */ } };

async function checklist() {
  const [menu, qr, lastBackup, print] = await Promise.all([getMenu(), getQr(), getMeta('lastBackup'), getMeta('print')]);
  const C = T.plan.guide.check;
  return [
    { id: 'pin', label: C.pin, done: true, to: '#/settings' },
    { id: 'cost', label: C.cost, done: menu.some((m) => m.costC != null), to: '#/foods' },
    { id: 'qr', label: C.qr, done: !!qr, to: '#/settings' },
    { id: 'printer', label: C.printer, done: !!print || !!printerName(), to: '#/settings' },
    { id: 'backup', label: C.backup, done: !!lastBackup, to: '#/settings' },
  ];
}

export async function openGuide() {
  markGuideSeen();
  const G = T.plan.guide;
  const pages = G.pages; // [{ title, lines }]
  const icons = ['sell', 'utang', 'report'];
  let at = 0;
  const body = h('div', { class: 'guide-body' });
  const items = await checklist();
  const back = h('button', { class: 'btn secondary', type: 'button', id: 'guide-back', onclick: () => { at -= 1; paint(); } }, G.back);
  const next = h('button', { class: 'btn big', type: 'button', id: 'guide-next', onclick: () => { if (at >= pages.length) closeTopSheet(); else { at += 1; paint(); } } });

  function paint() {
    const last = at >= pages.length;
    body.replaceChildren(...(last
      ? [h('h2', null, G.checkTitle),
        h('ul', { class: 'guide-check' }, items.map((x) => h('li', { 'data-check': x.id, class: x.done ? 'done' : '' },
          h('span', { class: 'guide-mark', 'aria-label': x.done ? G.done : G.todo }, x.done ? icon('check', 18) : ''),
          h('span', { class: 'guide-label' }, x.label),
          x.done ? null : h('button', { class: 'btn secondary small', type: 'button', onclick: () => { window.addEventListener('popstate', () => { location.hash = x.to; }, { once: true }); closeTopSheet(); } }, G.go))))]
      : [h('div', { class: 'guide-ic', 'aria-hidden': 'true' }, icon(icons[at] || 'help', 40)),
        h('h2', null, pages[at].title),
        h('ul', { class: 'guide-lines' }, pages[at].lines.map((l) => h('li', null, l)))]),
    h('div', { class: 'guide-dots', 'aria-hidden': 'true' }, [...pages, 0].map((_, i) => h('span', { class: i === at ? 'on' : '' }))));
    back.hidden = at === 0;
    next.textContent = last ? G.close : G.next;
  }
  paint();
  openSheet(h('div', { class: 'sheet-body stack', id: 'guide-sheet' },
    h('div', { class: 'row end' }, h('button', { class: 'pbtn', type: 'button', id: 'guide-skip', title: G.skip, 'aria-label': G.skip, onclick: closeTopSheet }, icon('close', 22))),
    body,
    h('div', { class: 'guide-nav' }, back, next)),
  { label: G.title });
}
