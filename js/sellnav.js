// The three parts of Benta, always at the top: Order | Mga Mesa (not yet paid) | Kaha.
import { h } from './ui.js';
import { icon } from './icons.js';
import { T } from './text.js';
import { getMeta, setMeta } from './db.js';
import { cleanDelivery, cleanCashiers, cleanCashier, cleanServiceBp, cleanTableCount, DEFAULT_TABLES } from './sales.js';

// Mesa (eat first, pay later) is OFF by default: most stores here are pay-as-you-order. It always shows while a table is still open.
let tablesFlag = false;
export const tablesOn = () => tablesFlag;
let tables = DEFAULT_TABLES;
let lastTables = DEFAULT_TABLES; // kept while the shop uses no tables, so switching back does not reset it
export const tableCount = () => tables;
export const noTables = () => tables === 0;
export const tableDefault = () => tables || lastTables;
// How an order goes, in one word:
//   first  = pay first              number = pay first, food is brought to a table number
//   later  = eat first, no tables   table  = restaurant: pick the table first, pay at the end
export const ORDER_MODES = ['first', 'number', 'later', 'table'];
let askTable = false;
export const orderMode = () => (tablesFlag ? (tables === 0 ? 'later' : 'table') : askTable && tables > 0 ? 'number' : 'first');
export const tableFirst = () => orderMode() === 'table';
export async function setOrderMode(mode, count) {
  if (mode === 'later') {
    if (tables > 0) { lastTables = tables; await setMeta('lastTables', tables); }
    await setTableCount(0);
  }
  else if (mode === 'table' || mode === 'number') await setTableCount(cleanTableCount(count) || DEFAULT_TABLES);
  await setTablesFlag(mode === 'later' || mode === 'table');
  askTable = mode === 'number';
  await setMeta('askTable', askTable);
}
export async function loadTablesFlag() {
  try { tablesFlag = (await getMeta('useTables')) === true; tables = cleanTableCount(await getMeta('tableCount')); askTable = (await getMeta('askTable')) === true; lastTables = cleanTableCount(await getMeta('lastTables')) || DEFAULT_TABLES; }
  catch { tablesFlag = false; tables = DEFAULT_TABLES; askTable = false; }
}
export async function setTablesFlag(v) { tablesFlag = v === true; await setMeta('useTables', tablesFlag); }
export async function setTableCount(n) { tables = cleanTableCount(n); await setMeta('tableCount', tables); }

// Delivery platforms the shop sells through, with the commission each one keeps: [{ name, bp }]. Saved on this device and in backups.
let deliveryFlag = cleanDelivery(null);
export const deliveryList = () => deliveryFlag;
export async function loadDeliveryList() { try { deliveryFlag = cleanDelivery(await getMeta('delivery')); } catch { deliveryFlag = cleanDelivery(null); } }
export async function setDeliveryList(list) { deliveryFlag = cleanDelivery(list); await setMeta('delivery', deliveryFlag); return deliveryFlag; }

// Service charge rate in basis points (0 = off). Offered on the payment screen as one tap.
let svcBp = 0;
export const serviceBp = () => svcBp;
export async function loadService() { try { svcBp = cleanServiceBp(await getMeta('service')); } catch { svcBp = 0; } }
export async function setServiceBp(bp) { svcBp = cleanServiceBp(bp); await setMeta('service', svcBp); return svcBp; }

// Cashiers: the names the owner listed, and who is on the counter now. Both stay on this device and in backups.
let cashierNames = [];
let cashierNow = '';
export const cashierList = () => cashierNames;
export const currentCashier = () => cashierNow;
export async function loadCashiers() {
  try { cashierNames = cleanCashiers(await getMeta('cashiers')); const c = cleanCashier(await getMeta('cashier')); cashierNow = cashierNames.includes(c) ? c : ''; }
  catch { cashierNames = []; cashierNow = ''; }
}
export async function setCashiers(list) {
  cashierNames = cleanCashiers(list);
  await setMeta('cashiers', cashierNames);
  if (!cashierNames.includes(cashierNow)) await setCurrentCashier('');
  return cashierNames;
}
export async function setCurrentCashier(name) { cashierNow = cashierNames.includes(name) ? name : ''; await setMeta('cashier', cashierNow); return cashierNow; }

const PARTS = [['sell', 'sell'], ['tables', 'receipt'], ['cash', 'cash']];

export function sellSwitch(active, openCount = 0) {
  // in a restaurant the tables are the way in, so there is no separate "Order" part
  const floor = tableFirst();
  const on = floor && active === 'sell' ? 'tables' : active;
  const show = (id) => (floor ? id !== 'sell' : id !== 'tables' || tablesFlag || openCount > 0 || active === 'tables');
  return h('nav', { class: 'sell-switch', 'aria-label': T.sellNav.label }, PARTS.filter(([id]) => show(id)).map(([id, ic]) =>
    h('a', { class: 'sw-link' + (on === id ? ' on' : ''), href: '#/' + id, 'data-view': id, 'aria-current': on === id ? 'page' : null },
      icon(ic, 20), h('span', null, id === 'tables' && noTables() ? T.noTable.tab : T.sellNav[id]),
      id === 'tables' && openCount > 0 ? h('b', { class: 'sw-count', id: 'open-count' }, String(openCount)) : null)));
}
