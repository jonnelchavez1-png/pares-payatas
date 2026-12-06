// The three parts of Benta, always at the top: Order | Mga Mesa (not yet paid) | Kaha.
import { h } from './ui.js';
import { icon } from './icons.js';
import { T } from './text.js';

const PARTS = [['sell', 'sell'], ['tables', 'receipt'], ['cash', 'cash']];

export function sellSwitch(active, openCount = 0) {
  return h('nav', { class: 'sell-switch', 'aria-label': T.sellNav.label }, PARTS.map(([id, ic]) =>
    h('a', { class: 'sw-link' + (active === id ? ' on' : ''), href: '#/' + id, 'data-view': id, 'aria-current': active === id ? 'page' : null },
      icon(ic, 20), h('span', null, T.sellNav[id]),
      id === 'tables' && openCount > 0 ? h('b', { class: 'sw-count', id: 'open-count' }, String(openCount)) : null)));
}
