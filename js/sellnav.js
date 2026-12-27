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
export const tableCount = () => tables;
export const noTables = () => tables === 0;
export async function loadTablesFlag() {
  try { tablesFlag = (await getMeta('useTables')) === true; tables = cleanTableCount(await getMeta('tableCount')); }
  catch { tablesFlag = false; tables = DEFAULT_TABLES; }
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
  return h('nav', { class: 'sell-switch', 'aria-label': T.sellNav.label }, PARTS.filter(([id]) => id !== 'tables' || tablesFlag || openCount > 0 || active === 'tables').map(([id, ic]) =>
    h('a', { class: 'sw-link' + (active === id ? ' on' : ''), href: '#/' + id, 'data-view': id, 'aria-current': active === id ? 'page' : null },
      icon(ic, 20), h('span', null, id === 'tables' && noTables() ? T.noTable.tab : T.sellNav[id]),
      id === 'tables' && openCount > 0 ? h('b', { class: 'sw-count', id: 'open-count' }, String(openCount)) : null)));
}
