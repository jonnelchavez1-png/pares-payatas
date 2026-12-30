import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStats } from '../../js/stats.js';
import { makeZip, crc32 } from '../../js/zip.js';

const item = (over = {}) => ({ id: 'a', name: 'Pares', priceC: 10000, costC: 4000, qty: 2, ...over });
const sale = (over = {}) => ({ no: 1, status: 'ok', date: '2026-12-01', items: [item()], totalC: 20000, paidC: 20000, payC0: 20000, cashC: 20000, method: 'cash', ...over });
const stats = (o) => computeStats({ sales: [], refunds: [], payments: [], expenses: [], menu: [], owedNowC: 0, ...o });

test('stats: a plain sale', () => {
  const s = stats({ sales: [sale()] });
  assert.equal(s.salesC, 20000);
  assert.equal(s.profitC, 20000 - 8000);
  assert.equal(s.commissionC, 0);
  assert.equal(s.discountC, 0);
});

test('stats: delivery commission lowers profit but not the cash drawer', () => {
  const d = sale({ no: 2, orderType: 'deliv', platform: 'GrabFood', commBp: 2500, method: 'qr', via: 'GrabFood' });
  const s = stats({ sales: [sale(), d] });
  assert.equal(s.salesC, 40000);
  assert.equal(s.commissionC, 5000);
  assert.equal(s.profitC, 40000 - 16000 - 5000);
  assert.equal(s.cashOnlyC, 20000, 'only the cash sale is in the drawer');
  assert.deepEqual(s.delivery.map((p) => [p.name, p.salesC, p.commissionC, p.count]), [['GrabFood', 20000, 5000, 1]]);
  assert.equal(s.deliverySalesC, 20000);
});

test('stats: a return gives back its share of the commission and of the sales', () => {
  const d = sale({ no: 2, orderType: 'deliv', platform: 'GrabFood', commBp: 2500, method: 'qr' });
  const r = { kind: 'return', saleNo: 2, valueC: 10000, platform: 'GrabFood', commBp: 2500, refundC: 10000, qrC: 10000, cashC: 0, items: [{ id: 'a', qty: 1, priceC: 10000, costC: 4000 }] };
  const s = stats({ sales: [d], refunds: [r] });
  assert.equal(s.salesC, 10000);
  assert.equal(s.commissionC, 2500);
});

test('stats: two apps with different rates are kept apart', () => {
  const a = sale({ no: 1, orderType: 'deliv', platform: 'GrabFood', commBp: 2000, method: 'qr' });
  const b = sale({ no: 2, orderType: 'deliv', platform: 'Foodpanda', commBp: 1500, method: 'qr' });
  const s = stats({ sales: [a, b] });
  assert.equal(s.commissionC, 4000 + 3000);
  assert.deepEqual(s.delivery.map((p) => p.name).sort(), ['Foodpanda', 'GrabFood']);
});

test('stats: Senior/PWD discount is already out of Sales and is reported on its own', () => {
  const d = sale({ no: 3, totalC: 16000, paidC: 16000, grossC: 20000, discC: 4000, discType: 'senior' });
  const s = stats({ sales: [sale({ no: 1 }), d] });
  assert.equal(s.salesC, 36000);
  assert.equal(s.discountC, 4000);
  assert.equal(s.discountCount, 1);
  assert.equal(s.profitC, 36000 - 16000);
});

test('stats: voided sales are ignored', () => {
  const s = stats({ sales: [sale(), sale({ no: 2, status: 'void' })] });
  assert.equal(s.salesC, 20000);
});

test('zip: crc32 matches the well-known check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('zip: a store-only ZIP has the right entries, names and bytes', async () => {
  const files = [{ name: 'buod.csv', text: 'a,b\n1,2\n' }, { name: 'benta.csv', text: 'Pangalan,Halaga\nKapé,₱5\n' }];
  const bytes = new Uint8Array(await makeZip(files).arrayBuffer());
  const dv = new DataView(bytes.buffer);
  // end of central directory record is the last 22 bytes
  const eocd = bytes.length - 22;
  assert.equal(dv.getUint32(eocd, true), 0x06054b50);
  assert.equal(dv.getUint16(eocd + 10, true), 2, 'two entries');
  let p = dv.getUint32(eocd + 16, true); // start of central directory
  const dec = new TextDecoder();
  for (const f of files) {
    assert.equal(dv.getUint32(p, true), 0x02014b50);
    const crc = dv.getUint32(p + 16, true); const size = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true); const local = dv.getUint32(p + 42, true);
    assert.equal(dec.decode(bytes.subarray(p + 46, p + 46 + nameLen)), f.name);
    const data = new TextEncoder().encode(f.text);
    assert.equal(size, data.length);
    assert.equal(crc, crc32(data));
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    assert.equal(dec.decode(bytes.subarray(start, start + size)), f.text);
    p += 46 + nameLen;
  }
});

test('stats: sales per cashier, a return comes off the cashier who sold it', () => {
  const a = sale({ no: 1, cashier: 'Ana' });
  const b = sale({ no: 2, cashier: 'Ben', totalC: 30000 });
  const c = sale({ no: 3 }); // no cashier named: counted in sales, not in any person's row
  const r = { kind: 'return', saleNo: 2, valueC: 10000, cashier: 'Ben', refundC: 10000, cashC: 10000, items: [{ id: 'a', qty: 1, priceC: 10000, costC: 4000 }] };
  const s = stats({ sales: [a, b, c], refunds: [r] });
  assert.deepEqual(s.byCashier, [{ name: 'Ana', count: 1, salesC: 20000 }, { name: 'Ben', count: 1, salesC: 20000 }]);
  assert.equal(s.salesC, 20000 + 30000 + 20000 - 10000);
  assert.deepEqual(stats({ sales: [c] }).byCashier, []);
});

test('stats: the tip of a voided sale is not counted', () => {
  assert.equal(stats({ sales: [sale({ no: 1, tipC: 2000, tipKind: 'tip', status: 'cancelled' })] }).tipsC, 0);
});

test('stats: tips are counted apart and never become sales or profit', () => {
  const a = sale({ no: 1, tipC: 2000, tipKind: 'tip' });
  const b = sale({ no: 2 });
  const withTip = stats({ sales: [a, b] }); const without = stats({ sales: [sale({ no: 1 }), b] });
  assert.equal(withTip.tipsC, 2000);
  assert.equal(without.tipsC, 0);
  assert.equal(withTip.salesC, without.salesC);
  assert.equal(withTip.profitC, without.profitC);
});
