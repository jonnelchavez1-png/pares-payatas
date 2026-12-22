// "Kumpara sa dati": which earlier dates to put next to the period on the Buod screen. Pure (dates only), so it is easy to test.
// A period that is still running is compared with the SAME stretch of the earlier one (so 10 days of this month are
// compared with the first 10 days of last month, and today so far with yesterday up to this time).
import { addDays } from './dates.js';

const parts = (ymd) => ymd.split('-').map(Number);
const p2 = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(y, m, 0).getDate(); // m is 1..12
const ymd = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`;
const dayCount = (a, b) => { const f = (s) => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 86400000) + 1; };

// range: { from, to }  period: 'yesterday' | 'today' | 'week' | 'month' | 'year' | 'custom' | 'all'
// Returns null (nothing to compare) or { kind, from, to, cutoff, partial }
//   kind: 'yesterday' (the day before today) | 'day' | 'month' | 'year' | 'range'
//   cutoff: "HH:MM" when only the sales up to that time of day count (today vs yesterday), else null
//   partial: true when only the first part of the earlier period is used
export function comparePeriod({ period, from, to, today, nowTime = null }) {
  if (period === 'all' || !from || !to || from > to) return null;
  const running = from <= today && today <= to; // the period has not ended yet
  const upTo = running ? today : to;            // the last day that has sales so far
  if (from === to) {
    const prev = addDays(from, -1);
    return from === today
      ? { kind: 'yesterday', from: prev, to: prev, cutoff: nowTime, partial: !!nowTime }
      : { kind: 'day', from: prev, to: prev, cutoff: null, partial: false };
  }
  const [fy, fm, fd] = parts(from);
  if (period === 'month' && fd === 1) {
    const ud = parts(upTo)[2];
    const py = fm === 1 ? fy - 1 : fy; const pm = fm === 1 ? 12 : fm - 1;
    const wholeMonth = !running;
    const pTo = wholeMonth ? ymd(py, pm, lastDay(py, pm)) : ymd(py, pm, Math.min(ud, lastDay(py, pm)));
    return { kind: 'month', from: ymd(py, pm, 1), to: pTo, cutoff: null, partial: !wholeMonth && pTo !== ymd(py, pm, lastDay(py, pm)) };
  }
  if (period === 'year' && from.slice(5) === '01-01') {
    const py = fy - 1; const [, um, ud] = parts(upTo);
    const wholeYear = !running;
    const pTo = wholeYear ? ymd(py, 12, 31) : ymd(py, um, Math.min(ud, lastDay(py, um)));
    return { kind: 'year', from: ymd(py, 1, 1), to: pTo, cutoff: null, partial: !wholeYear };
  }
  if (dayCount(from, to) > 366) return null;
  const n = dayCount(from, to);
  return { kind: 'range', from: addDays(from, -n), to: addDays(from, -1), cutoff: null, partial: false };
}

// Percent change, whole number. null when there is nothing to compare with (the earlier total is 0 or missing).
export function pctChange(nowC, beforeC) {
  if (!Number.isFinite(nowC) || !Number.isFinite(beforeC) || beforeC <= 0) return null;
  return Math.round(((nowC - beforeC) / beforeC) * 100);
}
