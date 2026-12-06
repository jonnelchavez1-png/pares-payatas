// Talks to the receipt printer. The chosen way is saved on THIS device only (a phone and a PC can use different ways).
//   ble    = Bluetooth (BLE). The main way: Chrome on Android, Windows, Mac; Bluefy browser on iPhone.
//   serial = Bluetooth that is paired with the device (COM port on PC; newer Chrome on Android), or a USB-serial printer.
//   usb    = USB cable straight from the browser (Android with OTG, Mac, Linux, ChromeOS).
//   rawbt  = the free "RawBT" app on Android does the printing.
//   system = the device's own print window (any installed printer, including USB printers on Windows).
export const METHODS = ['ble', 'serial', 'usb', 'rawbt', 'system'];
const STORE = 'grace-paresan.printer';

// Service numbers used by common cheap ESC/POS Bluetooth printers. The browser only lets us see the ones listed.
const BLE_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
];
// The "write the receipt here" characteristic of those services, tried first.
const BLE_PREFERRED = [
  '00002af1-0000-1000-8000-00805f9b34fb',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
  '0000ae01-0000-1000-8000-00805f9b34fb',
];

const nav = () => (typeof navigator === 'undefined' ? {} : navigator);

export function methodAvailable(m) {
  if (m === 'ble') return !!nav().bluetooth;
  if (m === 'serial') return !!nav().serial;
  if (m === 'usb') return !!nav().usb;
  if (m === 'rawbt') return /Android/i.test(nav().userAgent || '');
  return m === 'system';
}
export const isDirect = (m) => m === 'ble' || m === 'serial' || m === 'usb';

function saved() {
  try { const v = JSON.parse(localStorage.getItem(STORE) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function remember(patch) {
  try { localStorage.setItem(STORE, JSON.stringify({ ...saved(), ...patch })); } catch { /* storage blocked */ }
}
export function getMethod() {
  const m = saved().method;
  if (METHODS.includes(m) && methodAvailable(m)) return m;
  return methodAvailable('ble') ? 'ble' : 'system';
}
export const printerName = () => saved().name || '';

const listeners = new Set();
const notify = (reason = 'state') => listeners.forEach((fn) => { try { fn(printerConnected(), reason); } catch { /* one screen failing must not stop the others */ } });
export function onPrinterChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

const fail = (code) => Object.assign(new Error(code), { code });
function within(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(fail('TIMEOUT')), ms); })]).finally(() => clearTimeout(timer));
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

let connecting = 0; // how many connection attempts are running now (the header icon pulses)
export const printerBusy = () => connecting > 0;
let bleDevice = null; let bleChar = null;
let port = null; let portOpen = false;
let usb = null; let usbOut = null;
const watched = new WeakSet();

export function printerConnected() {
  const m = getMethod();
  if (m === 'ble') return !!(bleChar && bleDevice && bleDevice.gatt.connected);
  if (m === 'serial') return !!(port && portOpen && port.writable);
  if (m === 'usb') return !!(usb && usb.opened && usbOut != null);
  return false;
}

// ----- Bluetooth (BLE) -----
async function bleConnect(ask) {
  const chosenNow = !bleDevice;
  if (!bleDevice) {
    if (!ask) throw fail('NEEDS_TAP');
    bleDevice = await nav().bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES });
  }
  const device = bleDevice;
  if (!watched.has(device)) {
    watched.add(device);
    device.addEventListener('gattserverdisconnected', () => { if (bleDevice === device) { bleChar = null; notify('lost'); autoReconnect(); } });
  }
  try {
    // the first try often fails on Android right after the printer wakes up, so try twice
    let server;
    try { server = await within(device.gatt.connect(), 12000); }
    catch { try { device.gatt.disconnect(); } catch { /* fine */ } await pause(600); server = await within(device.gatt.connect(), 12000); }
    const services = await within(server.getPrimaryServices(), 8000);
    const writable = [];
    for (const s of services) {
      for (const c of await within(s.getCharacteristics(), 8000)) {
        if (c.properties.write || c.properties.writeWithoutResponse) writable.push(c);
      }
    }
    const found = writable.find((c) => BLE_PREFERRED.includes(c.uuid)) || writable[0];
    if (!found) throw fail('NOT_PRINTER');
    bleChar = found;
    remember({ name: device.name || 'Bluetooth printer', bleId: device.id });
  } catch (e) {
    bleChar = null;
    try { device.gatt.disconnect(); } catch { /* not connected */ }
    // a wrong device (or a new one that failed) is forgotten, so the next tap shows the list again
    if (bleDevice === device && (chosenNow || e.code === 'NOT_PRINTER')) bleDevice = null;
    throw e.code ? e : fail('FAILED');
  }
}
async function bleWrite(bytes, progress) {
  const c = bleChar;
  const reply = !!c.properties.write; // waiting for the printer's reply is slower but never loses lines
  let size = reply ? 100 : 20;
  let retried = false;
  for (let i = 0; i < bytes.length;) {
    const part = bytes.slice(i, i + size);
    try {
      if (reply) await within(c.writeValueWithResponse ? c.writeValueWithResponse(part) : c.writeValue(part), 8000);
      else { await within(c.writeValueWithoutResponse(part), 8000); await pause(12); }
    } catch (e) {
      if (size > 20 && !retried) { size = 20; retried = true; continue; } // some printers only accept small pieces
      throw e;
    }
    i += part.length;
    progress.sent = i;
  }
}

// ----- paired Bluetooth / serial port -----
async function serialConnect(ask) {
  if (!port) port = (await nav().serial.getPorts())[0] || null;
  if (!port) {
    if (!ask) throw fail('NEEDS_TAP');
    port = await nav().serial.requestPort();
  }
  if (portOpen && port.writable) return;
  try {
    await within(port.open({ baudRate: 9600, bufferSize: 4096 }), 12000);
  } catch (e) {
    if (!(e && e.name === 'InvalidStateError')) { port = null; throw e.code ? e : fail('FAILED'); } // InvalidState = already open
  }
  portOpen = true;
  remember({ name: 'Paired / COM printer' });
}
async function serialWrite(bytes, progress) {
  const writer = port.writable.getWriter();
  try { await within(writer.write(bytes), 20000); progress.sent = bytes.length; } finally { try { writer.releaseLock(); } catch { /* still writing after a timeout */ } }
}

// ----- USB cable -----
async function usbConnect(ask) {
  if (!usb) {
    const want = saved().usb;
    usb = (await nav().usb.getDevices()).find((d) => !want || (d.vendorId === want.v && d.productId === want.p)) || null;
  }
  if (!usb) {
    if (!ask) throw fail('NEEDS_TAP');
    usb = await nav().usb.requestDevice({ filters: [] });
  }
  try {
    if (!usb.opened) await within(usb.open(), 8000);
    if (!usb.configuration) await usb.selectConfiguration(1);
    const choices = [];
    for (const face of usb.configuration.interfaces) {
      const alt = face.alternates[0];
      const out = alt.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
      if (out) choices.push({ number: face.interfaceNumber, endpoint: out.endpointNumber, printer: alt.interfaceClass === 7 });
    }
    const pick = choices.find((c) => c.printer) || choices[0];
    if (!pick) throw fail('NOT_PRINTER');
    await usb.claimInterface(pick.number);
    usbOut = pick.endpoint;
    remember({ name: usb.productName || 'USB printer', usb: { v: usb.vendorId, p: usb.productId } });
  } catch (e) {
    try { await usb.close(); } catch { /* was not open */ }
    usb = null; usbOut = null;
    if (e.code) throw e;
    throw fail(e.name === 'SecurityError' || e.name === 'NetworkError' ? 'USB_BLOCKED' : 'FAILED'); // Windows' own printer driver holds the cable
  }
}
async function usbWrite(bytes, progress) {
  const result = await within(usb.transferOut(usbOut, bytes), 20000);
  if (result.status !== 'ok') throw fail('FAILED');
  progress.sent = bytes.length;
}

const DRIVERS = { ble: [bleConnect, bleWrite], serial: [serialConnect, serialWrite], usb: [usbConnect, usbWrite] };

// ask = true only when called from a button press: the browser may then show its "choose a printer" list.
let inflight = null; // two taps (or a tap and the quiet reconnect) share ONE attempt instead of racing
export function connectPrinter(opts = {}) {
  const m = getMethod();
  if (!isDirect(m)) return Promise.reject(fail('NOT_AVAILABLE'));
  if (printerConnected()) return Promise.resolve(printerName());
  if (inflight) {
    // a button press that arrives during a quiet reconnect waits for it; if it could not ask, the press asks now
    if (opts.ask !== false && inflight.quiet) return inflight.p.catch((e) => { if (e.code === 'NEEDS_TAP') return connectPrinter(opts); throw e; });
    return inflight.p;
  }
  const p = connectNow(opts).finally(() => { if (inflight && inflight.p === p) inflight = null; });
  inflight = { p, quiet: opts.ask === false };
  return p;
}
async function connectNow({ ask = true } = {}) {
  const m = getMethod();
  connecting++; notify('connecting');
  try {
    await DRIVERS[m][0](ask);
  } catch (e) {
    connecting--; notify();
    if (e.code) throw e;
    if (e.name === 'NotFoundError') throw fail('CANCELLED'); // the list was closed
    if (e.name === 'SecurityError') throw fail('NEEDS_TAP');
    throw fail('FAILED');
  }
  connecting--;
  notify('connected');
  return printerName();
}

async function drop() {
  if (bleDevice) { const d = bleDevice; bleChar = null; try { d.gatt.disconnect(); } catch { /* fine */ } }
  if (port) { portOpen = false; try { await port.close(); } catch { /* fine */ } }
  if (usb) { const d = usb; usb = null; usbOut = null; try { await d.close(); } catch { /* fine */ } }
}
export async function disconnectPrinter() { await drop(); notify('disconnected'); }

// "Choose another printer": also let go of the browser's permission for the old one.
export async function forgetPrinter() {
  const old = [bleDevice, port, usb];
  await drop();
  for (const d of old) if (d && d.forget) { try { await d.forget(); } catch { /* fine */ } }
  bleDevice = null; port = null; usb = null;
  remember({ name: '', bleId: '', usb: null });
  notify('disconnected');
}

export async function setMethod(m) {
  if (!METHODS.includes(m) || m === getMethod()) { remember({ method: m }); return; }
  await drop();
  bleDevice = null; port = null; usb = null;
  remember({ method: m, name: '' });
  notify('state');
}

// After the app is opened again: reconnect quietly when the browser still remembers the printer.
export async function reconnectPrinter() {
  try {
    const m = getMethod();
    if (!isDirect(m) || printerConnected()) return;
    if (m === 'ble') {
      const id = saved().bleId;
      if (!id || !nav().bluetooth.getDevices) return;
      bleDevice = (await nav().bluetooth.getDevices()).find((d) => d.id === id) || null;
      if (!bleDevice) return;
    }
    await connectPrinter({ ask: false });
  } catch { /* the cashier can tap "Connect" */ }
}

let queue = Promise.resolve(); // one print job at a time, so two receipts never mix
export function sendToPrinter(bytes, { ask = true } = {}) {
  const job = queue.then(async () => {
    const m = getMethod();
    for (let attempt = 0; ; attempt++) {
      await connectPrinter({ ask });
      const progress = { sent: 0 };
      try {
        await DRIVERS[m][1](bytes, progress);
        return;
      } catch (e) {
        await drop();
        // The link was asleep or dropped before anything came out: connect again and send the same receipt once more.
        // If part of it already printed we do NOT resend (that would print the receipt twice).
        if (progress.sent === 0 && attempt === 0) { await pause(500); continue; }
        notify('lost');
        throw e.code ? e : fail('FAILED');
      }
    }
  });
  queue = job.catch(() => {});
  return job;
}

// Quiet reconnect after the printer drops out or the app comes back to the front: a few tries, then stop (the icon can be tapped).
let retrying = false;
export async function autoReconnect() {
  if (retrying) return;
  retrying = true;
  try {
    for (const wait of [1500, 4000, 10000]) {
      await pause(wait);
      if (printerConnected()) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const m = getMethod();
      if (!isDirect(m)) return;
      try { await connectPrinter({ ask: false }); return; } catch (e) { if (e.code === 'NEEDS_TAP' || e.code === 'NOT_PRINTER') return; }
    }
  } finally { retrying = false; }
}

if (nav().serial) nav().serial.addEventListener('disconnect', (ev) => { if (port && ev.target === port) { port = null; portOpen = false; notify('lost'); } });
if (nav().usb) nav().usb.addEventListener('disconnect', (ev) => { if (usb && ev.device === usb) { usb = null; usbOut = null; notify('lost'); } });

export function sendToRawBt(bytes) {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  const a = document.createElement('a');
  a.href = 'intent:base64,' + btoa(text) + '#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;';
  document.body.append(a);
  a.click();
  a.remove();
}
