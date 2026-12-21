// "I-download ang Buwan": ONE zip with the whole month for the accountant.
//   benta.csv, refund.csv, gastos.csv, bayad-sa-utang.csv, may-utang-ngayon.csv, buod.csv (open in Excel / Google Sheets)
// Reading only: nothing is changed. The Backup is what restores the app, not this.
import { getSales, getRefunds, getPaymentsBetween, getExpenses, getMenu, getUnpaidSales, getCustomers } from './db.js';
import { groupUnpaid } from './sales.js';
import { computeStats } from './stats.js';
import { salesToCsv, refundsToCsv, expensesToCsv, paymentsToCsv, safeCell } from './csv.js';
import { monthRange } from './dates.js';
import { plain } from './money.js';
import { makeZip, downloadBlob } from './zip.js';
import { T } from './text.js';

export const monthLabel = (ymd) => { const [y, m] = ymd.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString(T.locale, { month: 'long', year: 'numeric' }); };

function owedCsv(groups) {
  const header = T.csv.owed.map(safeCell).join(',');
  const rows = groups.slice().sort((a, b) => b.total - a.total).map((g) => [safeCell(g.name), plain(g.total), g.count, g.oldest, safeCell(g.phone)].join(','));
  return '﻿' + [header, ...rows].join('\r\n') + '\r\n';
}

// Returns { ok:false, empty:true } when the month has nothing in it, otherwise downloads the zip.
export async function exportMonth(ymd) {
  const { from, to } = monthRange(ymd);
  const [sales, refunds, payments, expenses, menu, unpaid, customers] = await Promise.all([
    getSales(from, to), getRefunds(from, to), getPaymentsBetween(from, to), getExpenses(from, to), getMenu(), getUnpaidSales(), getCustomers()]);
  if (!sales.length && !refunds.length && !payments.length && !expenses.length) return { ok: false, empty: true };
  const owed = groupUnpaid(unpaid, customers);
  const st = computeStats({ sales, refunds, payments, expenses, menu, owedNowC: owed.total });
  const D = T.monthx;
  const rows = [[D.colItem, D.colValue], [D.month, monthLabel(ymd)], [D.sales, plain(st.salesC)], [D.cash, plain(st.cashC)], [D.expenses, plain(st.expensesC)],
    ...(st.discountC ? [[T.disc.given, plain(st.discountC)]] : []),
    ...(st.tipsC ? [[T.tip.metric, plain(st.tipsC)]] : []),
    ...(st.commissionC || st.deliverySalesC ? [[T.deliv.cardTitle + ' - ' + T.deliv.salesLabel, plain(st.deliverySalesC)], [T.deliv.commLabel, plain(st.commissionC)]] : []),
    [D.count, st.count], [D.items, st.items], [D.owed, plain(owed.total)]];
  const buod = '﻿' + rows.map((r) => r.map(safeCell).join(',')).join('\r\n') + '\r\n';
  const files = [
    { name: 'buod.csv', text: buod },
    { name: 'benta.csv', text: salesToCsv(sales, refunds) },
    { name: 'refund.csv', text: refundsToCsv(refunds) },
    { name: 'gastos.csv', text: expensesToCsv(expenses) },
    { name: 'bayad-sa-utang.csv', text: paymentsToCsv(payments) },
    { name: 'may-utang-ngayon.csv', text: owedCsv(owed.groups || owed.list || []) },
  ];
  downloadBlob(`pares-payatas-${from.slice(0, 7)}.zip`, makeZip(files));
  return { ok: true, files: files.length };
}
