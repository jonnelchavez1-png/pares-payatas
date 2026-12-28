// Backup file: build it, check it, and know when a new one is due. No screens and no database here (so it is easy to test).
// The PIN is NOT saved in a backup (the file may be shared by chat). Restore keeps the PIN of this device.

import { cleanDelivery, cleanParts, cleanCashiers, cleanCashier, cleanServiceBp, cleanTableCount } from './sales.js';
import { cleanGoalC, cleanShop } from './plan.js';

export const APP_VERSION = '3.28.0';
export const BACKUP_APP = 'pares-payatas-pos';
const OLD_APPS = ['grace-paresan-pos', 'marisa-paresan-pos']; // earlier names of this app: still restorable
export const BACKUP_FORMAT = 1;
export const BACKUP_DAYS = 1; // remind every day: sales live only on this device
export const DATA_STORES = ['sales', 'menu', 'expenses', 'customers', 'payments', 'refunds', 'orders', 'cash'];
export const SAVED_META = ['saleCounter', 'ticketCounter', 'print', 'qr', 'useTables', 'tableCount', 'askTable', 'delivery', 'cashiers', 'cashier', 'service', 'goalC', 'shopList']; // the only meta rows that travel in a backup
const MAX_BYTES = 250 * 1024 * 1024; // 2 years of a busy shop is about 30 MB; this only stops a wrong file, never a real backup

export function makeBackup({ stores, meta, version, now = Date.now() }) {
  return { app: BACKUP_APP, format: BACKUP_FORMAT, appVersion: version, exportedAt: now, stores, meta };
}

// .txt (the content is JSON) because phones refuse to share .json files to Messenger or Drive
export const backupFileName = (stamp) => `pares-payatas-backup-${stamp}.txt`;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const str = (v) => typeof v === 'string';

// The owner's payment QR: { label, img } with img a small picture saved as text (a data address). Anything else is nothing.
export const QR_MAX_CHARS = 1500000;
export function cleanQr(v) {
  if (!v || typeof v !== 'object' || !str(v.img)) return null;
  if (v.img.length > QR_MAX_CHARS || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v.img)) return null;
  return { label: str(v.label) ? v.label.replace(/\s+/g, ' ').trim().slice(0, 30) : '', img: v.img };
}

// ----- password lock (AES-256-GCM, key from the password with PBKDF2). Pure functions: no screens, no database. -----
export const ENC_ITER = 200000;
const ENC_KIND = 'aes-256-gcm';
const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
export const newSalt = () => crypto.getRandomValues(new Uint8Array(16));
export const saltToText = toB64;
export const saltFromText = fromB64;

export async function deriveBackupKey(password, salt, iter = ENC_ITER) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveKey']);
  // not extractable: the saved key can lock new backups but can never be read back out of the browser
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function lockBackupText(text, key, salt, iter = ENC_ITER) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
  return JSON.stringify({ app: BACKUP_APP, format: BACKUP_FORMAT, locked: ENC_KIND, kdf: 'pbkdf2-sha256', iter, salt: toB64(salt), iv: toB64(iv), data: toB64(data) });
}

// null when the text is not a locked backup
export function lockedInfo(text) {
  if (!str(text) || text.length > MAX_BYTES * 1.4) return null;
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (!isObj(d) || d.locked !== ENC_KIND || ![BACKUP_APP, ...OLD_APPS].includes(d.app)) return null;
  if (!str(d.salt) || !str(d.iv) || !str(d.data) || !Number.isInteger(d.iter) || d.iter < 1000 || d.iter > 5000000) return null;
  return { salt: d.salt, iv: d.iv, data: d.data, iter: d.iter };
}

// { ok: true, text, key, salt, iter } or { ok: false, why: 'password' | 'format' }
export async function unlockBackupText(text, password) {
  const info = lockedInfo(text);
  if (!info) return { ok: false, why: 'format' };
  try {
    const salt = fromB64(info.salt);
    const key = await deriveBackupKey(password, salt, info.iter);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(info.iv) }, key, fromB64(info.data));
    return { ok: true, text: new TextDecoder().decode(plain), key, salt, iter: info.iter };
  } catch { return { ok: false, why: 'password' }; } // a wrong password and a damaged file look the same on purpose
}

// Returns { ok: true, counts, exportedAt } or { ok: false, why }. Nothing is changed by checking.
export function checkBackup(text) {
  if (!str(text) || text.length > MAX_BYTES) return { ok: false, why: 'size' };
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, why: 'json' }; }
  if (isObj(data) && data.locked) return { ok: false, why: 'locked' };
  if (!isObj(data) || ![BACKUP_APP, ...OLD_APPS].includes(data.app)) return { ok: false, why: 'app' };
  if (data.format !== BACKUP_FORMAT) return { ok: false, why: 'format' };
  if (!isObj(data.stores)) return { ok: false, why: 'shape' };
  for (const name of ['orders', 'cash']) if (data.stores[name] === undefined) data.stores[name] = []; // older backups
  for (const name of DATA_STORES) if (!Array.isArray(data.stores[name])) return { ok: false, why: 'shape' };
  const S = data.stores;
  const bad = (rows, test) => rows.some((r) => !isObj(r) || !test(r));
  if (bad(S.sales, (r) => Number.isInteger(r.no) && r.no > 0 && str(r.uid) && str(r.date) && Array.isArray(r.items) && num(r.totalC) && num(r.paidC) && num(r.balanceC)
    && r.items.every((i) => isObj(i) && str(i.name) && num(i.priceC) && num(i.qty)))) return { ok: false, why: 'sales' };
  if (bad(S.menu, (r) => str(r.id) && str(r.name) && num(r.priceC))) return { ok: false, why: 'menu' };
  for (const r of S.menu) if ('parts' in r) { const c = cleanParts(r.parts, r.id); if (c) r.parts = c; else delete r.parts; } // a damaged combo becomes a normal food
  if (bad(S.expenses, (r) => str(r.id) && num(r.amountC) && str(r.date))) return { ok: false, why: 'expenses' };
  if (bad(S.customers, (r) => str(r.ckey) && str(r.name))) return { ok: false, why: 'customers' };
  if (bad(S.payments, (r) => str(r.uid) && num(r.amountC))) return { ok: false, why: 'payments' };
  if (bad(S.refunds, (r) => str(r.uid))) return { ok: false, why: 'refunds' };
  if (bad(S.orders, (r) => str(r.id) && str(r.tag) && Array.isArray(r.items) && num(r.totalC))) return { ok: false, why: 'orders' };
  if (bad(S.cash, (r) => str(r.id) && num(r.openTs) && num(r.openC))) return { ok: false, why: 'cash' };
  if (new Set(S.sales.map((r) => r.no)).size !== S.sales.length || new Set(S.sales.map((r) => r.uid)).size !== S.sales.length) return { ok: false, why: 'sales' };
  const meta = {};
  if (isObj(data.meta)) for (const k of SAVED_META) if (k in data.meta) meta[k] = data.meta[k];
  if ('useTables' in meta) meta.useTables = meta.useTables === true; // a setting, so only a real true counts
  if ('askTable' in meta) meta.askTable = meta.askTable === true;
  if ('tableCount' in meta) meta.tableCount = cleanTableCount(meta.tableCount);
  if ('cashiers' in meta) meta.cashiers = cleanCashiers(meta.cashiers);
  if ('service' in meta) meta.service = cleanServiceBp(meta.service);
  if ('cashier' in meta) meta.cashier = cleanCashier(meta.cashier);
  if ('goalC' in meta) meta.goalC = cleanGoalC(meta.goalC);
  if ('shopList' in meta) meta.shopList = cleanShop(meta.shopList);
  if ('delivery' in meta) meta.delivery = cleanDelivery(meta.delivery); // a damaged list falls back to the usual platforms
  if ('qr' in meta) { const q = cleanQr(meta.qr); if (q) meta.qr = q; else delete meta.qr; } // a damaged QR is left out, the rest is restored
  const counts = Object.fromEntries(DATA_STORES.map((n) => [n, S[n].length]));
  return { ok: true, counts, exportedAt: num(data.exportedAt) ? data.exportedAt : null, stores: S, meta };
}

// Is a new backup due? lastBackup / installedAt are millisecond times (or undefined).
export function backupDue({ lastBackup, installedAt, now = Date.now(), days = BACKUP_DAYS }) {
  const since = num(lastBackup) ? lastBackup : num(installedAt) ? installedAt : null;
  if (since == null) return false;
  return now - since >= days * 86400000;
}
export function daysSince(ts, now = Date.now()) { return num(ts) ? Math.max(0, Math.floor((now - ts) / 86400000)) : null; }
