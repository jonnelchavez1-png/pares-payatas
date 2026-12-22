import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePeriod, pctChange } from '../../js/compare.js';
import { hourSeries, peakHour, salesSeries } from '../../js/stats.js';

const sale = (time, totalC, over = {}) => ({ status: 'ok', time, totalC, date: '2026-12-10', ...over });

test('compare: today is set against yesterday up to the same time', () => {
  const c = comparePeriod({ period: 'today', from: '2026-12-21', to: '2026-12-21', today: '2026-12-21', nowTime: '13:20' });
  assert.deepEqual([c.kind, c.from, c.to, c.cutoff], ['yesterday', '2026-12-20', '2026-12-20', '13:20']);
});

test('compare: yesterday is set against the day before, the whole day', () => {
  const c = comparePeriod({ period: 'yesterday', from: '2026-12-20', to: '2026-12-20', today: '2026-12-21', nowTime: '13:20' });
  assert.deepEqual([c.kind, c.from, c.cutoff], ['day', '2026-12-19', null]);
});

test('compare: a month still running is set against the same first days of last month', () => {
  const c = comparePeriod({ period: 'month', from: '2026-12-01', to: '2026-12-31', today: '2026-12-21' });
  assert.deepEqual([c.kind, c.from, c.to, c.partial], ['month', '2026-11-01', '2026-11-21', true]);
  const m = comparePeriod({ period: 'month', from: '2026-03-01', to: '2026-03-31', today: '2026-03-30' });
  assert.equal(m.to, '2026-02-28', 'February is shorter: the end is held at its last day');
  assert.equal(m.partial, false, 'and that is the whole month');
});

test('compare: a finished month is set against the whole month before; January goes back to December', () => {
  const c = comparePeriod({ period: 'month', from: '2026-10-01', to: '2026-10-31', today: '2026-12-21' });
  assert.deepEqual([c.from, c.to, c.partial], ['2026-09-01', '2026-09-30', false]);
  const j = comparePeriod({ period: 'month', from: '2026-01-01', to: '2026-01-31', today: '2026-01-10' });
  assert.deepEqual([j.from, j.to], ['2025-12-01', '2025-12-10']);
});

test('compare: the year so far against the same days of last year (Feb 29 is clamped)', () => {
  const c = comparePeriod({ period: 'year', from: '2028-01-01', to: '2028-12-31', today: '2028-02-29' });
  assert.deepEqual([c.kind, c.from, c.to, c.partial], ['year', '2027-01-01', '2027-02-28', true]);
  const done = comparePeriod({ period: 'year', from: '2025-01-01', to: '2025-12-31', today: '2026-06-01' });
  assert.deepEqual([done.from, done.to, done.partial], ['2024-01-01', '2024-12-31', false]);
});

test('compare: your own dates go against the same number of days just before; all dates has no comparison', () => {
  const c = comparePeriod({ period: 'custom', from: '2026-12-10', to: '2026-12-16', today: '2026-12-21' });
  assert.deepEqual([c.kind, c.from, c.to], ['range', '2026-12-03', '2026-12-09']);
  assert.equal(comparePeriod({ period: 'all', from: '2024-01-01', to: '2026-12-21', today: '2026-12-21' }), null);
  assert.equal(comparePeriod({ period: 'custom', from: '2026-12-16', to: '2026-12-10', today: '2026-12-21' }), null);
  assert.equal(comparePeriod({ period: 'custom', from: '2024-01-01', to: '2026-12-21', today: '2026-12-21' }), null, 'more than a year: no comparison');
});

test('compare: percent change is a whole number and never divides by zero', () => {
  assert.equal(pctChange(112000, 100000), 12);
  assert.equal(pctChange(90000, 100000), -10);
  assert.equal(pctChange(100000, 100000), 0);
  assert.equal(pctChange(5000, 0), null);
  assert.equal(pctChange(0, 5000), -100);
  assert.equal(pctChange(NaN, 5000), null);
});

test('hours: sales and orders are added up per hour; returns come off; cancelled sales are left out', () => {
  const sales = [sale('12:05', 10000), sale('12:50', 5000), sale('13:10', 7000), sale('12:30', 9999, { status: 'cancelled' })];
  const refunds = [{ kind: 'return', time: '13:30', valueC: 2000 }];
  const h = hourSeries({ sales, refunds });
  assert.deepEqual([h.vals[12], h.counts[12]], [15000, 2]);
  assert.deepEqual([h.vals[13], h.counts[13]], [5000, 1]);
  assert.equal(h.points[0].key, 6, 'usual shop hours are always shown');
  assert.equal(h.points.at(-1).key, 21);
});

test('hours: something sold at night widens the range', () => {
  const h = hourSeries({ sales: [sale('23:10', 5000), sale('02:00', 5000)] });
  assert.equal(h.points[0].key, 2);
  assert.equal(h.points.at(-1).key, 23);
});

test('peak hour: the busiest by orders, a tie goes to bigger sales, too few sales say nothing', () => {
  const many = [...Array(6).fill(0).map((_, i) => sale('12:1' + i, 5000)), ...Array(4).fill(0).map((_, i) => sale('18:0' + i, 9000)), sale('19:00', 1000)];
  const p = peakHour(hourSeries({ sales: many }));
  assert.deepEqual([p.hour, p.count], [12, 6]);
  const tie = [...Array(5).fill(0).map(() => sale('12:00', 1000)), ...Array(5).fill(0).map(() => sale('18:00', 3000))];
  assert.equal(peakHour(hourSeries({ sales: tie })).hour, 18);
  assert.equal(peakHour(hourSeries({ sales: [sale('12:00', 5000)] })), null);
});

test('the one-day graph still has one bar per hour with the same values', () => {
  const s = salesSeries({ sales: [sale('12:05', 10000)], refunds: [], from: '2026-12-10', to: '2026-12-10' });
  assert.equal(s.kind, 'hour');
  assert.equal(s.points.find((p) => p.key === 12).value, 10000);
});

test('backup: two busy years (over 40 MB) are still accepted when restoring', async () => {
  const { makeBackup, checkBackup } = await import('../../js/backup.js');
  const sales = Array.from({ length: 110000 }, (_, i) => ({ no: i + 1, uid: 'u' + i, date: '2025-01-01', time: '12:00', ts: 1, status: 'ok',
    items: [{ id: 'a', name: 'Beef Pares Overload', priceC: 9900, costC: 4000, qty: 1, note: '' }], totalC: 9900, paidC: 9900, payC0: 9900, balanceC: 0, cashC: 10000, changeC: 100, customer: null, ckey: null, payments: [], method: 'cash', via: '', returns: [], returnedC: 0, refundedC: 0, orderType: 'dine', tag: '', unpaid: 0, q: 1, cashier: 'Ana' }));
  const text = JSON.stringify(makeBackup({ stores: { sales, menu: [], expenses: [], customers: [], payments: [], refunds: [], orders: [], cash: [] }, meta: {}, version: 't' }));
  assert.ok(text.length > 40 * 1024 * 1024, 'the test file is really over 40 MB: ' + text.length);
  const r = checkBackup(text);
  assert.equal(r.ok, true, r.why);
  assert.equal(r.counts.sales, 110000);
});
