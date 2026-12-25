// The one-line "how far is today's goal" bar, used on Benta and on the Summary.
import { h } from './ui.js';
import { fmt } from './money.js';
import { T } from './text.js';

export function goalBar(goal, { goalC, salesC, title, href }) {
  const G = T.plan.goal;
  const left = goal.leftC === 0 ? G.reached : goal.ordersLeft ? G.orders(goal.ordersLeft) : G.left(fmt(goal.leftC));
  return h(href ? 'a' : 'div', { class: 'goal-bar' + (goal.leftC === 0 ? ' reached' : ''), id: 'goal-bar', ...(href ? { href } : {}) },
    title ? h('strong', { class: 'goal-title' }, title) : null,
    h('span', { class: 'num goal-amt' }, `${fmt(salesC)} / ${fmt(goalC)}`),
    h('progress', { max: '100', value: String(goal.pct), 'aria-label': goal.pct + '%' }),
    h('small', { class: 'goal-left' }, left));
}
