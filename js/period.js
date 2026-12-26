// ONE date filter for the three Ulat screens (Dashboard, Buong Kita at Benta, Mga Gastos).
// The choice is kept while you move between them, so every screen always shows the same dates.
import { h, openSheet, closeTopSheet, menuButton } from './ui.js';
import { icon } from './icons.js';
import { periodRange, isYmd, niceDate } from './dates.js';
import { firstDate, localParts } from './db.js';
import { T } from './text.js';

const state = { period: 'today', custom: { from: '', to: '' } };
const SEGMENTS = ['yesterday', 'today', 'month', 'year'];

// { today, from, to, bad, all }  bad = the "from" date is after the "to" date
export async function currentRange() {
  const today = localParts(Date.now()).date;
  const { period, custom } = state;
  if (period === 'all') {
    return { today, period, from: (await firstDate()) || today, to: today, bad: false, all: true };
  }
  const r = periodRange(period, today, custom);
  const bad = period === 'custom' && isYmd(custom.from) && isYmd(custom.to) && custom.from > custom.to;
  return { today, period, from: r.from, to: r.to, bad, all: false };
}

// "Today", "Mar 3 – Mar 9, 2026", "All dates"
export function rangeText(r) {
  if (r.all) return T.dash.allDates;
  return r.from === r.to ? niceDate(r.from) : `${niceDate(r.from)} – ${niceDate(r.to)}`;
}

// One pill, "Today ▾". The list holds Kahapon, Ngayon, Buwan, Taon and your own dates.
export function dateBar(r, refresh, { label = null, tool = null } = {}) {
  const custom = state.period === 'custom' || state.period === 'all';
  const now = custom ? rangeText(r) : T.dash.seg[state.period];
  const pick = menuButton({ id: 'period-pick', label: T.dash.segLabel, cls: 'period-pick',
    content: [icon('calendar', 18), h('span', { class: 'period-now' }, now), icon('chevron', 18)],
    items: () => [
      ...SEGMENTS.map((p) => ({ icon: 'calendar', label: T.dash.seg[p], on: state.period === p, data: { 'data-period': p }, onclick: () => { state.period = p; refresh(); } })),
      { id: 'pick-date', icon: 'edit', label: T.dash.calendar, on: state.period === 'custom', onclick: () => openDatePicker(r, refresh) },
    ] });
  pick.dataset.period = state.period;
  const text = label || rangeText(r);
  return h('div', { class: 'datebar' }, pick,
    h('p', { class: 'period-label', role: 'status', 'aria-label': T.dash.periodLabel }, text === now ? '' : text),
    tool);
}

function openDatePicker(r, refresh) {
  const { today } = r;
  const fromIn = h('input', { type: 'date', class: 'date-input', id: 'd-from', max: today, value: r.from });
  const toIn = h('input', { type: 'date', class: 'date-input', id: 'd-to', max: today, value: r.to });
  const err = h('p', { class: 'note bad', role: 'alert', hidden: true }, T.dash.badRange);
  const choose = (p) => { state.period = p; closeTopSheet(); refresh(); };
  const quick = (p, text) => h('button', { class: 'chip' + (state.period === p ? ' on' : ''), type: 'button', 'data-period': p, onclick: () => choose(p) }, text);
  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' }, h('h2', null, T.dash.pickTitle), h('button', { class: 'pbtn', type: 'button', title: T.common.close, 'aria-label': T.common.close, onclick: closeTopSheet }, icon('close', 22))),
      h('div', { class: 'row wrap' }, quick('yesterday', T.dash.filters.yesterday)),
      h('div', { class: 'row wrap dates' },
        h('label', { class: 'field' }, h('span', { class: 'label' }, T.dash.from), fromIn),
        h('label', { class: 'field' }, h('span', { class: 'label' }, T.dash.to), toIn)),
      err,
      h('button', { class: 'btn big wide', type: 'button', id: 'd-apply', onclick: () => {
        if (!isYmd(fromIn.value) || !isYmd(toIn.value)) return;
        if (fromIn.value > toIn.value) { err.hidden = false; return; }
        state.custom.from = fromIn.value; state.custom.to = toIn.value;
        choose('custom');
      } }, T.dash.apply)),
    { label: T.dash.pickTitle });
}
