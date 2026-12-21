// "Paano gamitin?" — the short guide behind the ? button. Anyone can open it (no PIN).
import { h, openSheet, closeTopSheet } from './ui.js';
import { T } from './text.js';
import { icon } from './icons.js';

export function openHelp() {
  openSheet(
    h('div', { class: 'sheet-body stack', id: 'help-sheet' },
      h('div', { class: 'row between' }, h('h2', null, T.help.title), h('button', { class: 'pbtn', type: 'button', title: T.common.close, 'aria-label': T.common.close, onclick: closeTopSheet }, icon('close', 22))),
      T.help.parts.map(([title, steps]) => h('div', { class: 'card stack' }, h('h3', null, title), h('ol', { class: 'help-steps' }, steps.map((s) => h('li', null, s)))))),
    { label: T.help.title });
}
