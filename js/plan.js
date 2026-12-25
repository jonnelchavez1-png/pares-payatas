// Small sums that help the owner plan: today's goal, profit per plate, pack price per serving,
// how long the counted food will last, and the shopping list. No screen code here, so it can be tested alone.
import { stockLines, cleanParts } from './sales.js';

export const MAX_GOAL_C = 100000000; // ₱1,000,000
export const cleanGoalC = (v) => (Number.isInteger(v) && v > 0 && v <= MAX_GOAL_C ? v : 0);

// How far today is from the goal. ordersLeft uses the average sale, and is null when there is nothing to base it on.
export function goalProgress({ goalC, salesC, count = 0, avgC = 0 }) {
  if (!cleanGoalC(goalC)) return null;
  const leftC = Math.max(0, goalC - salesC);
  const average = count > 0 && salesC > 0 ? salesC / count : avgC;
  return {
    pct: Math.min(100, Math.max(0, Math.floor((salesC / goalC) * 100))),
    leftC,
    ordersLeft: leftC === 0 ? 0 : average > 0 ? Math.ceil(leftC / average) : null,
  };
}

// Profit on one plate. null until both numbers are there.
export function margin(priceC, costC) {
  if (!Number.isInteger(priceC) || priceC <= 0 || !Number.isInteger(costC) || costC < 0) return null;
  return { profitC: priceC - costC, pct: Math.round(((priceC - costC) / priceC) * 100) };
}

// One pack makes `servings` plates: the cost of one plate, rounded UP so the profit is never overstated.
export function servingCostC(packC, servings) {
  if (!Number.isInteger(packC) || packC <= 0 || !Number.isInteger(servings) || servings <= 0 || servings > 100000) return null;
  return Math.ceil(packC / servings);
}

// Portions of each food used per selling day, from recent sales. A combo counts its parts.
export function usePerDay(sales) {
  const days = new Set();
  const used = new Map();
  for (const s of sales || []) {
    if (s.status === 'cancelled') continue;
    days.add(s.date);
    for (const line of stockLines((s.items || []).map((i) => ({ ...i, parts: cleanParts(i.parts) })))) {
      used.set(line.id, (used.get(line.id) || 0) + line.qty);
    }
  }
  return new Map([...used].map(([id, n]) => [id, n / days.size]));
}

// Selling days the counted stock will still last. null = not counted, or nothing was sold to base it on.
export function daysLeft(stock, perDay) {
  if (stock == null || !(perDay > 0)) return null;
  return stock / perDay;
}

export const MAX_SHOP = 100;
const clip = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
// The shopping list as it may be kept (also used when a backup is restored).
export function cleanShop(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || typeof x !== 'object') continue;
    const name = clip(x.name);
    if (!name) continue;
    const qty = Number.isInteger(x.qty) && x.qty > 0 && x.qty <= 9999 ? x.qty : 1;
    const priceC = Number.isInteger(x.priceC) && x.priceC > 0 && x.priceC <= MAX_GOAL_C ? x.priceC : null;
    const row = { id: clip(x.id) || 's' + out.length, name, qty, priceC };
    if (typeof x.menuId === 'string' && x.menuId) row.menuId = x.menuId.slice(0, 40);
    out.push(row);
    if (out.length >= MAX_SHOP) break;
  }
  return out;
}
export const shopTotalC = (list) => list.reduce((a, x) => a + (x.priceC || 0) * x.qty, 0);
