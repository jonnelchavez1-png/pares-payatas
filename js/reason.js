// A pop-up that asks for a written reason (needed for I-void and Mag-refund). Resolves the reason text, or null if cancelled.
import { h, openSheet, closeTopSheet, selectBox } from './ui.js';
import { T } from './text.js';

const OTHER = '__other';

// The reason as one dropdown of common answers. The last choice opens a box to type your own.
// chips: the common answers. When the list has its own "other" answer, an empty box is saved as that word (as before).
export function reasonField({ chips = [], placeholder, onChange, onEnter } = {}) {
  const hasOther = chips.includes(T.refund.other);
  const select = h('select', { id: 'reason', class: 'text-input' },
    h('option', { value: '', disabled: true, selected: true }, T.refund.pickReason),
    chips.filter((c) => c !== T.refund.other).map((c) => h('option', { value: c }, c)),
    h('option', { value: OTHER }, T.refund.otherReason));
  const input = h('input', { id: 'reason-text', class: 'text-input', type: 'text', maxlength: '120', autocomplete: 'off', hidden: true,
    placeholder: placeholder || T.refund.reasonPlaceholder, 'aria-label': placeholder || T.refund.reasonPlaceholder });
  select.addEventListener('change', () => {
    input.hidden = select.value !== OTHER;
    if (!input.hidden) input.focus();
    if (onChange) onChange();
  });
  input.addEventListener('input', () => { if (onChange) onChange(); });
  if (onEnter) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } });
  return {
    select,
    nodes: [selectBox(select), input],
    value() {
      if (select.value !== OTHER) return select.value;
      return input.value.replace(/\s+/g, ' ').trim() || (hasOther ? T.refund.other : '');
    },
    missing: () => (select.value === OTHER ? T.refund.needReason : T.refund.needPick),
    focus: () => (input.hidden ? select : input).focus(),
  };
}

export function askReason({ title, message, extra, chips = [], label, placeholder, confirm, danger = false }) {
  return new Promise((resolve) => {
    let answer = null;
    const err = h('div', { class: 'pin-msg', role: 'alert' });
    const go = () => {
      const text = field.value();
      if (!text) { err.textContent = field.missing(); field.focus(); return; }
      answer = text;
      closeTopSheet();
    };
    const field = reasonField({ chips, placeholder, onChange: () => { err.textContent = ''; }, onEnter: go });
    openSheet(
      h('div', { class: 'sheet-body stack' },
        h('h2', null, title),
        message ? h('p', null, message) : null,
        extra || null,
        h('label', { for: 'reason', class: 'label' }, label || T.refund.reasonLabel),
        field.nodes, err,
        h('div', { class: 'row end' },
          h('button', { class: 'btn secondary big', type: 'button', onclick: closeTopSheet }, T.pin.cancel),
          h('button', { class: 'btn big' + (danger ? ' danger' : ''), type: 'button', onclick: go }, confirm))),
      { label: title, onClose: () => resolve(answer) });
    field.focus();
  });
}
