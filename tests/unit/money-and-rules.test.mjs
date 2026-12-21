// Pure business rules: money, delivery commission, Senior/PWD discount, returns. No browser needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toCentavos, parseMoney } from '../../js/money.js';
import {
  commissionC, pctToBp, bpToPct, cleanBp, cleanDelivery, DEFAULT_DELIVERY, MAX_PLATFORMS, saleCommissionC,
  discountC, isDisc, planReturn, returnedQty,
} from '../../js/sales.js';

test('money: pesos become whole centavos', () => {
  assert.equal(toCentavos('99'), 9900);
  assert.equal(toCentavos('12.5'), 1250);
  assert.equal(toCentavos('0.07'), 7);
  assert.ok(parseMoney('abc') == null || Number.isNaN(parseMoney('abc')) || parseMoney('abc') === 0);
});

test('delivery: % text to basis points', () => {
  assert.equal(pctToBp('15'), 1500);
  assert.equal(pctToBp('15.5'), 1550);
  assert.equal(pctToBp('15,5'), 1550);
  assert.equal(pctToBp('100'), 10000);
  assert.equal(pctToBp('0'), 0);
  for (const bad of ['101', '-1', 'abc', '', '1.234', '1e2', '15%']) assert.equal(pctToBp(bad), null, bad);
  assert.equal(bpToPct(1850), '18.5');
});

test('delivery: commission is a whole number of centavos and never negative', () => {
  assert.equal(commissionC(10000, 2500), 2500);
  assert.equal(commissionC(9999, 1850), Math.round(9999 * 0.185));
  assert.equal(commissionC(0, 2500), 0);
  assert.equal(commissionC(10000, -5), 0);
  assert.equal(commissionC(10000, 'x'), 0);
  assert.equal(cleanBp(10001), 0);
  assert.equal(cleanBp(1.5), 0);
});

test('delivery: a damaged saved list is cleaned, never empty', () => {
  assert.deepEqual(cleanDelivery([{ name: ' Grab ', bp: 2000 }, { name: 'GRAB', bp: 5 }, { bad: 1 }, null, 'x']), [{ name: 'Grab', bp: 2000 }]);
  assert.equal(cleanDelivery('junk').length, DEFAULT_DELIVERY.length);
  assert.equal(cleanDelivery([]).length, DEFAULT_DELIVERY.length);
  const many = Array.from({ length: 10 }, (_, i) => ({ name: 'App' + i, bp: 100 }));
  assert.equal(cleanDelivery(many).length, MAX_PLATFORMS);
  assert.equal(cleanDelivery([{ name: 'x'.repeat(80), bp: 1 }])[0].name.length, 30);
});

test('delivery: commission still kept after returns uses the same rounding as the reports', () => {
  const sale = { orderType: 'deliv', commBp: 1850, totalC: 9999, returns: [{ valueC: 3333 }] };
  assert.equal(saleCommissionC(sale), commissionC(9999, 1850) - commissionC(3333, 1850));
  assert.equal(saleCommissionC({ orderType: 'dine', commBp: 1850, totalC: 9999 }), 0);
});

test('discount: 20% of the covered part, rounded to a centavo', () => {
  assert.equal(discountC(22000), 4400);
  assert.equal(discountC(9999), 2000);
  assert.equal(discountC(0), 0);
  assert.equal(isDisc({ discType: 'senior', discC: 100 }), true);
  assert.equal(isDisc({ discType: 'pwd', discC: 0 }), false);
  assert.equal(isDisc({ discType: 'vip', discC: 100 }), false);
});

const sale = (over = {}) => ({
  no: 1, status: 'ok', totalC: 22000, paidC: 22000, returnedC: 0, returns: [],
  items: [{ id: 'a', name: 'Pares', priceC: 10000, costC: 4000, qty: 2 }, { id: 'b', name: 'Rice', priceC: 2000, costC: 500, qty: 1 }], ...over,
});

test('returns: full price when there was no discount', () => {
  const plan = planReturn(sale(), [{ id: 'a', qty: 1 }]);
  assert.equal(plan.valueC, 10000);
});

test('returns: a discounted sale gives back the paid share, and all pieces add up to what was paid', () => {
  const s = sale({ totalC: 17600, paidC: 17600, grossC: 22000, discC: 4400, discType: 'senior' });
  const first = planReturn(s, [{ id: 'a', qty: 1 }]);
  assert.equal(first.valueC, 8000);
  const after = { ...s, returnedC: first.valueC, returns: [{ items: first.lines, valueC: first.valueC }] };
  const rest = planReturn(after, [{ id: 'a', qty: 1 }, { id: 'b', qty: 1 }]);
  assert.equal(first.valueC + rest.valueC, 17600);
});

test('returns: odd centavos never refund more than was paid', () => {
  const s = sale({ totalC: 10001, paidC: 10001, grossC: 12501, discC: 2500, discType: 'pwd',
    items: [{ id: 'a', name: 'A', priceC: 4167, costC: null, qty: 3 }] });
  let paid = 0; let cur = s;
  for (let i = 0; i < 3; i++) {
    const p = planReturn(cur, [{ id: 'a', qty: 1 }]);
    paid += p.valueC;
    cur = { ...cur, returnedC: paid, returns: [...cur.returns, { items: p.lines, valueC: p.valueC }] };
  }
  assert.equal(paid, 10001);
});

test('returns: bad requests are refused', () => {
  assert.throws(() => planReturn(sale(), []), /EMPTY/);
  assert.throws(() => planReturn(sale(), [{ id: 'zzz', qty: 1 }]), /NOT_IN_SALE/);
  assert.throws(() => planReturn(sale(), [{ id: 'a', qty: 3 }]), /TOO_MANY/);
  assert.throws(() => planReturn(sale(), [{ id: 'a', qty: 0 }]), /BAD_QTY/);
  assert.throws(() => planReturn(sale(), [{ id: 'a', qty: 1 }, { id: 'a', qty: 1 }]), /BAD_QTY/);
  assert.equal(returnedQty(sale(), 'a'), 0);
});

// ---------- combos ----------
import { cleanParts, isCombo, comboCostC, effectiveMenu, stockLines } from '../../js/sales.js';

test('combo: parts are cleaned to a short safe list', () => {
  assert.deepEqual(cleanParts([{ id: 'a', qty: 1 }, { id: 'a', qty: 2 }, { id: 'b', qty: 2 }, { id: 'self', qty: 1 }, { id: 'c', qty: 0 }, { id: 'd', qty: 99 }, null, { qty: 1 }], 'self'), [{ id: 'a', qty: 1 }, { id: 'b', qty: 2 }]);
  assert.equal(cleanParts([]), null);
  assert.equal(cleanParts('x'), null);
  assert.equal(cleanParts(Array.from({ length: 12 }, (_, i) => ({ id: 'p' + i, qty: 1 }))).length, 6);
  assert.equal(isCombo({ parts: [{ id: 'a', qty: 1 }] }), true);
  assert.equal(isCombo({ parts: [] }), false);
});

const food = (id, stock, costC, over = {}) => ({ id, name: id, priceC: 5000, costC, stock, soldOut: false, ...over });
test('combo: cost is the sum of the parts, and unknown when any part has no cost', () => {
  const byId = new Map([food('a', 5, 3000), food('b', 3, 1000), food('c', null, null)].map((f) => [f.id, f]));
  assert.equal(comboCostC({ parts: [{ id: 'a', qty: 1 }, { id: 'b', qty: 2 }] }, byId), 5000);
  assert.equal(comboCostC({ parts: [{ id: 'a', qty: 1 }, { id: 'c', qty: 1 }] }, byId), null);
  assert.equal(comboCostC({ parts: [{ id: 'zzz', qty: 1 }] }, byId), null);
});

test('combo: how many are left follows the scarcest part; sold out when any part is', () => {
  const menu = [food('a', 5, 3000), food('b', 3, 1000), food('r', null, 500), { ...food('combo', null, null), priceC: 9000, parts: [{ id: 'a', qty: 2 }, { id: 'b', qty: 1 }, { id: 'r', qty: 1 }] }];
  const c = effectiveMenu(menu).find((m) => m.id === 'combo');
  assert.equal(c.stock, 2); // a: floor(5/2) = 2, b: 3
  assert.equal(c.costC, 7500); // 2 x 3000 + 1000 + 500
  assert.equal(c.soldOut, false);
  const out = effectiveMenu([food('a', 1, 3000), { ...food('combo', null, null), parts: [{ id: 'a', qty: 2 }] }]).find((m) => m.id === 'combo');
  assert.equal(out.soldOut, true);
  const gone = effectiveMenu([{ ...food('combo', null, null), parts: [{ id: 'nope', qty: 1 }] }])[0];
  assert.equal(gone.soldOut, true);
  const uncounted = effectiveMenu([food('a', null, 1), { ...food('combo', null, null), parts: [{ id: 'a', qty: 2 }] }]).find((m) => m.id === 'combo');
  assert.equal(uncounted.stock, null);
});

test('combo: a sale line becomes the stock of its parts, added together with plain lines', () => {
  const lines = [{ id: 'combo', qty: 2, parts: [{ id: 'a', qty: 1 }, { id: 'b', qty: 2 }] }, { id: 'a', qty: 3 }];
  assert.deepEqual(stockLines(lines).sort((x, y) => x.id.localeCompare(y.id)), [{ id: 'a', qty: 5 }, { id: 'b', qty: 4 }]);
});

test('cashier names: cleaned, unique, at most 8', async () => {
  const { cleanCashier, cleanCashiers, MAX_CASHIERS } = await import('../../js/sales.js');
  assert.equal(MAX_CASHIERS, 8);
  assert.equal(cleanCashier('  Ana \n  Reyes\t'), 'Ana Reyes');
  assert.equal(cleanCashier('x'.repeat(50)).length, 20);
  assert.equal(cleanCashier(null), '');
  assert.deepEqual(cleanCashiers(['Ana', 'ana', ' ', 'Ben', 'ANA ']), ['Ana', 'Ben']);
  assert.equal(cleanCashiers(Array.from({ length: 20 }, (_, i) => 'N' + i)).length, 8);
  assert.deepEqual(cleanCashiers('nope'), []);
});

test('promo discount: percent or peso amount off the whole order, never free', async () => {
  const { promoC, isDisc, DISC_TYPES } = await import('../../js/sales.js');
  assert.ok(DISC_TYPES.includes('promo'));
  assert.equal(promoC(20000, 'pct', 1000), 2000);       // 10%
  assert.equal(promoC(9900, 'pct', 1250), 1238);        // rounds to the centavo
  assert.equal(promoC(20000, 'flat', 5000), 5000);      // P50 off
  assert.equal(promoC(20000, 'flat', 20000), 0);        // would be free
  assert.equal(promoC(20000, 'pct', 10000), 0);         // 100%
  assert.equal(promoC(20000, 'pct', 0), 0);
  assert.equal(promoC(20000, 'x', 500), 0);
  assert.equal(promoC(20000, 'flat', 1.5), 0);
  assert.equal(promoC(0, 'flat', 100), 0);
  assert.equal(isDisc({ discType: 'promo', discC: 2000 }), true);
});

test('service charge: whole percent of the bill, up to 30%', async () => {
  const { serviceC, cleanServiceBp, MAX_SERVICE_BP } = await import('../../js/sales.js');
  assert.equal(MAX_SERVICE_BP, 3000);
  assert.equal(serviceC(19800, 1000), 1980);
  assert.equal(serviceC(9900, 1250), 1238);
  assert.equal(serviceC(19800, 0), 0);
  assert.equal(serviceC(19800, 3001), 0);
  assert.equal(serviceC(0, 1000), 0);
  assert.equal(cleanServiceBp(1000), 1000);
  assert.equal(cleanServiceBp(-5), 0);
  assert.equal(cleanServiceBp('10'), 0);
});
