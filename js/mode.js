// "How do orders and payment go in your shop?" Asked once on a brand new app; the same choices are in Settings.
import { h, openSheet, closeTopSheet, toast, selectBox } from './ui.js';
import { setMeta } from './db.js';
import { ORDER_MODES, orderMode, setOrderMode, tableCount } from './sellnav.js';
import { MAX_TABLES, DEFAULT_TABLES } from './sales.js';
import { T } from './text.js';

export const needsCount = (mode) => mode === 'number' || mode === 'table';
export const tableSelect = () => h('select', { class: 'text-input num', id: 'table-count' },
  Array.from({ length: MAX_TABLES }, (_, i) => h('option', { value: String(i + 1), selected: i + 1 === (tableCount() || DEFAULT_TABLES) }, String(i + 1))));

// Resolves true when a choice was saved.
export function openModeChooser() {
  return new Promise((resolve) => {
    let mode = orderMode();
    let saved = false;
    const countIn = tableSelect();
    const countRow = h('div', { class: 'stack', hidden: !needsCount(mode) }, h('label', { class: 'label', for: 'table-count' }, T.mode.count), selectBox(countIn));
    const cards = ORDER_MODES.map((m) => h('label', { class: 'mode-card' },
      h('input', { type: 'radio', name: 'order-mode', id: 'mode-pick-' + m, value: m, checked: m === mode, onchange: () => { mode = m; countRow.hidden = !needsCount(m); } }),
      h('span', null, h('strong', null, T.mode[m].label), h('small', null, T.mode[m].flow))));
    const save = async () => {
      try { await setOrderMode(mode, Number(countIn.value)); saved = true; } catch { toast(T.sell.saveFail, 'bad'); return; }
      closeTopSheet();
    };
    openSheet(
      h('div', { class: 'sheet-body stack', id: 'mode-pick' },
        h('h2', null, T.mode.title),
        h('div', { class: 'mode-list', role: 'radiogroup', 'aria-label': T.mode.title }, cards),
        countRow,
        h('p', { class: 'muted small', id: 'mode-note' }, T.mode.note),
        h('button', { class: 'btn big wide', type: 'button', id: 'mode-save', onclick: save }, T.mode.save),
        h('button', { class: 'btn secondary wide', type: 'button', id: 'mode-skip', onclick: closeTopSheet }, T.mode.skip)),
      { label: T.mode.title, onClose: async () => { try { await setMeta('modeAsked', true); } catch { /* asked again next time */ } resolve(saved); } });
  });
}
