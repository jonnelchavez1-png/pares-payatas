// The four parts of Ulat, always at the top: Buod | Mga Benta | Gastos | Utang.
// Plain links, so the Back button and the old addresses keep working. Every one has an icon AND a word.
import { h } from './ui.js';
import { icon } from './icons.js';
import { T } from './text.js';

const PARTS = [['dashboard', 'report'], ['records', 'cash'], ['expenses', 'wallet'], ['utang', 'utang']];

export function reportSwitch(active) {
  return h('nav', { class: 'report-switch', 'aria-label': T.reportSwitch }, PARTS.map(([id, ic]) =>
    h('a', { class: 'seg-link' + (active === id ? ' on' : ''), href: '#/' + id, 'data-view': id, 'aria-current': active === id ? 'page' : null },
      icon(ic, 24), h('span', null, T.reportNav[id]))));
}
