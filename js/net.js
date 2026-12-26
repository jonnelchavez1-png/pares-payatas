// Is the phone really online? navigator.onLine only says "there is a network", so a tiny request to our own site confirms it.
let state = navigator.onLine ? 'on' : 'off';
let running = null;
const listeners = new Set();
export const netState = () => state;
export function onNetChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function set(next) { if (next !== state) { state = next; listeners.forEach((fn) => fn(state)); } }

export function checkNet() {
  if (!navigator.onLine) { set('off'); return Promise.resolve(state); }
  if (running) return running;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8000);
  // HEAD is never answered by the service worker (it only handles GET), so this really goes to the internet
  running = fetch('manifest.webmanifest?ping=' + Date.now(), { method: 'HEAD', cache: 'no-store', signal: stop.signal })
    .then(() => set('on'), () => set('off'))
    .then(() => { clearTimeout(timer); running = null; return state; });
  return running;
}

export function watchNet() {
  window.addEventListener('online', checkNet);
  window.addEventListener('offline', () => set('off'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkNet(); });
  setInterval(() => { if (document.visibilityState === 'visible') checkNet(); }, 45000);
  checkNet();
}
