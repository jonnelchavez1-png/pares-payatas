// "Ipadala ang Araw na Ito": ONE share with everything the owner needs for the day.
//   Summary (plain text, easy to read) + CSV of sales, gastos, payments, utang (open in Excel / Google Sheets) + the Backup (for restoring).
// Only the Backup is used to restore. The Summary and the CSV files are for reading only.
import { getSales, getRefunds, getPaymentsBetween, getExpenses, getMenu, getUnpaidSales, getCustomers, getOrders, getShifts, setMeta, localParts } from './db.js';
import { groupUnpaid } from './sales.js';
import { computeStats, topFoods } from './stats.js';
import { salesToCsv, expensesToCsv, paymentsToCsv, safeCell } from './csv.js';
import { fmt, plain } from './money.js';
import { niceDate } from './dates.js';
import { getPrintCfg } from './print.js';
import { makeBackupFile, saved, download } from './backupflow.js';
import { toast } from './ui.js';
import { noTables } from './sellnav.js';
import { T } from './text.js';

const TEXT = 'text/plain';
const CSV = 'text/csv';

function owedCsv(groups) {
  const header = T.csv.owed.map(safeCell).join(',');
  const rows = groups.slice().sort((a, b) => b.total - a.total).map((g) => [safeCell(g.name), plain(g.total), g.count, g.oldest, safeCell(g.phone)].join(','));
  return '﻿' + [header, ...rows].join('\r\n') + '\r\n';
}

// Plain text that reads well in Messenger or an email. Every number comes from the same maths as the Reports screen.
export function summaryText({ shop, date, st, owedC, owedPeople, mesa, shift, files }) {
  const D = T.daily; const C = T.dash.cards; const M = T.records.method;
  const L = [];
  const add = (label, value) => L.push(`${label}: ${value}`);
  L.push(shop.toUpperCase(), `${D.title}: ${niceDate(date)}`, '');
  if (!st.count && !st.expensesC) L.push(D.noSales, '');
  add(C.sales, fmt(st.salesC)); add(C.count, String(st.count)); add(C.items, String(st.items));
  L.push('');
  add(M.cash, fmt(st.cashOnlyC)); add(M.qr, fmt(st.qrC));
  if (st.unclassifiedC) add(M.other, fmt(st.unclassifiedC));
  add(C.cash, fmt(st.cashC));
  add(C.expenses, fmt(st.expensesC));
  if (st.discountC) add(T.disc.given, fmt(st.discountC));
  if (st.tipsC) add(T.tip.metric, fmt(st.tipsC));
  if (st.commissionC) add(T.deliv.commLabel, '−' + fmt(st.commissionC));
  add(C.profit, st.profitC == null ? T.dash.incomplete : fmt(st.profitC));
  add(C.net, st.netC == null ? T.dash.incomplete : fmt(st.netC));
  const top = topFoods(st.rows, 5);
  if (top.length) { L.push('', D.top + ':'); top.forEach((r, i) => L.push(`${i + 1}. ${r.name}: ${T.dash.chartTopUnit(r.qty)} (${fmt(r.salesC)})`)); }
  L.push('');
  add(C.owed, `${fmt(owedC)}${owedPeople ? ` (${D.people(owedPeople)})` : ''}`);
  if (mesa.count) add(noTables() ? T.noTable.unpaid : D.mesa, `${mesa.count} (${fmt(mesa.totalC)})`);
  if (shift) {
    L.push('', D.kaha + ':');
    if (shift.closeTs == null) L.push(D.kahaOpen);
    else { add(T.kaha.expected, fmt(shift.expectedC)); add(T.kaha.counted, fmt(shift.countedC)); L.push(shift.diffText); }
  }
  L.push('', `${D.files}: ${files.join(', ')}`);
  L.push(D.readme);
  return L.join('\n') + '\n';
}

// What went in is decided here, so it can be tested without a screen. Empty lists are left out.
export async function buildDayReport({ now = Date.now() } = {}) {
  const date = localParts(now).date;
  const [sales, refunds, pays, expenses, menu, unpaid, customers, orders, shifts, cfg] = await Promise.all([
    getSales(date, date), getRefunds(date, date), getPaymentsBetween(date, date), getExpenses(date, date), getMenu(), getUnpaidSales(), getCustomers(), getOrders(), getShifts(), getPrintCfg()]);
  const owed = groupUnpaid(unpaid, customers);
  const st = computeStats({ sales, refunds, payments: pays, expenses, menu, owedNowC: owed.total });
  const open = orders.filter((o) => o.status === 'open');
  const mesa = { count: open.length, totalC: open.reduce((n, o) => n + (o.totalC || 0), 0) };
  let shift = null;
  const row = shifts.find((s) => s.closeTs == null) || shifts.find((s) => localParts(s.closeTs).date === date);
  if (row) {
    const { loadSums, diffText } = await import('./kaha.js'); // loaded only when needed (kaha.js also uses this module)
    try { const sums = await loadSums(row); shift = { closeTs: row.closeTs, expectedC: sums.expectedC, countedC: row.countedC, diffText: row.countedC != null ? diffText(row.countedC, sums.expectedC) : '' }; } catch { shift = null; }
  }
  const make = (name, body, type) => new File([body], name, { type });
  const files = [];
  if (sales.length) files.push(make(`pares-payatas-benta-${date}.csv`, salesToCsv(sales, refunds), CSV));
  if (expenses.length) files.push(make(`pares-payatas-gastos-${date}.csv`, expensesToCsv(expenses), CSV));
  if (pays.length) files.push(make(`pares-payatas-mga-bayad-${date}.csv`, paymentsToCsv(pays), CSV));
  if (owed.groups.length) files.push(make(`pares-payatas-may-utang-${date}.csv`, owedCsv(owed.groups), CSV));
  const summary = make(`pares-payatas-summary-${date}.txt`, summaryText({
    shop: cfg.shop, date, st, owedC: owed.total, owedPeople: owed.groups.length, mesa, shift, files: [...files.map((f) => f.name), 'backup'] }), TEXT);
  return { date, summary, csv: files };
}

async function tryShare(files) {
  if (!navigator.canShare || !navigator.canShare({ files })) return false;
  await navigator.share({ files, title: T.daily.title });
  return true;
}

export const canShareFiles = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: TEXT })] })); } catch { return false; } };

// One tap. Phone: the share list opens once with all files. If the phone refuses the CSV files, the Summary and Backup are shared and
// the CSV files are downloaded. No share list (PC): everything downloads. Resolves true only when the Backup left the app.
export async function sendDayReport() {
  let report; let backup;
  try { [report, backup] = [await buildDayReport(), await makeBackupFile()]; } catch { return failed(); }
  if (!backup) return false; // the owner cancelled the PIN
  const all = [report.summary, ...report.csv, backup];
  try {
    if (await tryShare(all)) return await saved(T.daily.sent);
    if (await tryShare([report.summary, backup])) { report.csv.forEach((f) => download(f, true)); return await saved(T.daily.sent); }
  } catch (e) {
    if (e && e.name === 'AbortError') { toast0(T.share.cancelled); return false; } // closed the list: not backed up
    try { if (await tryShare([report.summary, backup])) { report.csv.forEach((f) => download(f, true)); return await saved(T.daily.sent); } } catch (e2) { if (e2 && e2.name === 'AbortError') { toast0(T.share.cancelled); return false; } }
  }
  for (const f of all) await download(f, true);
  return await saved(T.daily.downloaded);
}

const toast0 = (m) => toast(m, 'bad');
const failed = () => { toast(T.daily.fail, 'bad'); return false; };
