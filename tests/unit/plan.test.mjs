import test from 'node:test';
import assert from 'node:assert/strict';
import { goalProgress, margin, servingCostC, usePerDay, daysLeft, cleanShop, shopTotalC, cleanGoalC } from '../../js/plan.js';

test('goal progress counts the orders still needed from the average sale', () => {
  assert.deepEqual(goalProgress({ goalC: 300000, salesC: 29700, count: 3 }), { pct: 9, leftC: 270300, ordersLeft: 28 });
  assert.deepEqual(goalProgress({ goalC: 10000, salesC: 12000, count: 1 }), { pct: 100, leftC: 0, ordersLeft: 0 });
  assert.equal(goalProgress({ goalC: 10000, salesC: 0 }).ordersLeft, null);
  assert.equal(goalProgress({ goalC: 0, salesC: 100 }), null);
  assert.equal(cleanGoalC('5000'), 0);
});

test('profit per plate and cost from a pack', () => {
  assert.deepEqual(margin(9900, 4500), { profitC: 5400, pct: 55 });
  assert.deepEqual(margin(5000, 6000), { profitC: -1000, pct: -20 });
  assert.equal(margin(9900, null), null);
  assert.equal(servingCostC(10000, 3), 3334); // rounded up: profit is never overstated
  assert.equal(servingCostC(10000, 0), null);
  assert.equal(servingCostC(null, 3), null);
});

test('portions used per selling day, combos by their parts, cancelled sales left out', () => {
  const use = usePerDay([
    { date: '2026-01-01', items: [{ id: 'a', qty: 4 }] },
    { date: '2026-01-02', items: [{ id: 'c', qty: 2, parts: [{ id: 'a', qty: 1 }, { id: 'b', qty: 2 }] }] },
    { date: '2026-01-03', status: 'cancelled', items: [{ id: 'a', qty: 99 }] },
  ]);
  assert.equal(use.get('a'), 3);
  assert.equal(use.get('b'), 2);
  assert.equal(daysLeft(6, use.get('a')), 2);
  assert.equal(daysLeft(null, 3), null);
  assert.equal(daysLeft(5, undefined), null);
});

test('a shopping list is cleaned before it is kept or restored', () => {
  const list = cleanShop([{ id: '1', name: '  Baka ', qty: 3, priceC: 45000 }, { name: '' }, null, { name: 'Sibuyas', qty: -2, priceC: 'x', menuId: 'm1' }]);
  assert.deepEqual(list, [{ id: '1', name: 'Baka', qty: 3, priceC: 45000 }, { id: 's1', name: 'Sibuyas', qty: 1, priceC: null, menuId: 'm1' }]);
  assert.equal(shopTotalC(list), 135000);
  assert.deepEqual(cleanShop('nope'), []);
});
