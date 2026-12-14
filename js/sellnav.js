// The three parts of Benta, always at the top: Order | Mga Mesa (not yet paid) | Kaha.
import { h } from './ui.js';
import { icon } from './icons.js';
import { T } from './text.js';
import { getMeta, setMeta } from './db.js';
import { cleanDelivery } from './sales.js';

// Mesa (eat first, pay later) is OFF by default: most stores here are pay-as-you-order. It always shows while a table is still open.
let tablesFlag = false;
export const tablesOn = () => tablesFlag;
export async function loadTablesFlag() { try { tablesFlag = (await getMeta('useTables')) === true; } catch { tablesFlag = false; } }
export async function setTablesFlag(v) { tablesFlag = v === true; await setMeta('useTables', tablesFlag); }

// Delivery platforms the shop sells through, with the commission each one keeps: [{ name, bp }]. Saved on this device and in backups.
let deliveryFlag = cleanDelivery(null);
export const deliveryList = () => deliveryFlag;
export async function loadDeliveryList() { try { deliveryFlag = cleanDelivery(await getMeta('delivery')); } catch { deliveryFlag = cleanDelivery(null); } }
export async function setDeliveryList(list) { deliveryFlag = cleanDelivery(list); await setMeta('delivery', deliveryFlag); return deliveryFlag; }

const PARTS = [['sell', 'sell'], ['tables', 'receipt'], ['cash', 'cash']];

export function sellSwitch(active, openCount = 0) {
  return h('nav', { class: 'sell-switch', 'aria-label': T.sellNav.label }, PARTS.filter(([id]) => id !== 'tables' || tablesFlag || openCount > 0 || active === 'tables').map(([id, ic]) =>
    h('a', { class: 'sw-link' + (active === id ? ' on' : ''), href: '#/' + id, 'data-view': id, 'aria-current': active === id ? 'page' : null },
      icon(ic, 20), h('span', null, T.sellNav[id]),
      id === 'tables' && openCount > 0 ? h('b', { class: 'sw-count', id: 'open-count' }, String(openCount)) : null)));
}
