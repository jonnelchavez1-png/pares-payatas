// HOME / login screen: logo, shop name, message and a "Sign in" button on a food-photo background.
// Tap "Sign in" -> the PIN pad swaps in on the SAME screen (no pop-up). First time (no PIN yet) the same
// pad helps the owner make a PIN and shows the Recovery Code. Once in, the app stays open until it is closed or "Sign out".
import { h } from './ui.js';
import { runPinFlow, lockNow } from './pin.js';
import { T } from './text.js';
import { paintStatusBar } from './look.js';

const KEY = 'grace-paresan.in'; // sessionStorage: kept when the page reloads, gone when the app is closed

export function signedIn() {
  try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; }
}
function mark(on) {
  try { if (on) sessionStorage.setItem(KEY, '1'); else sessionStorage.removeItem(KEY); } catch { /* fine */ }
}

// "Good morning / afternoon / evening" by the device clock
export function greeting(date = new Date()) {
  const hr = date.getHours();
  return hr < 12 ? T.home.morning : hr < 18 ? T.home.afternoon : T.home.evening;
}

// Shows the Home screen and resolves when the person has signed in.
export function showHome() {
  return new Promise((resolve) => {
    document.getElementById('home')?.remove();
    const area = h('div', { class: 'login-area', id: 'login-area' });
    const box = h('div', { class: 'login-card', id: 'login-box' });
    const login = h('div', { class: 'login' },
      h('header', { class: 'login-brand' },
        h('div', { class: 'login-badge' }, h('img', { src: 'img/logo.jpg', alt: '' })),
        h('h1', null, T.appName),
        h('p', { class: 'login-subtitle' }, T.home.subtitle)),
      area);
    const home = h('main', { class: 'home start', id: 'home', 'aria-label': T.appName }, login);
    document.body.append(home);
    paintStatusBar(true);

    // Step 1: the Sign in button
    function showStart() {
      home.classList.add('start');
      area.replaceChildren(
        h('div', { class: 'login-copy' },
          h('p', { class: 'login-tag' }, T.home.tagline),
          h('p', { class: 'login-subtag' }, T.home.subtag)),
        h('button', { class: 'signin-btn', id: 'sign-in', type: 'button', onclick: showPad }, T.home.signIn));
    }
    // Step 2: the PIN pad (and Recovery Code on first time), with a way back
    function showPad() {
      home.classList.remove('start');
      box.replaceChildren();
      area.replaceChildren(box, h('button', { class: 'login-back', id: 'login-back', type: 'button', onclick: showStart }, '← ' + T.home.back));
      runPinFlow(box, {
        keepOpen: false, enterTitle: greeting(), enterHint: T.home.enterHint, setupTitle: T.home.welcome, setupHint: T.home.setupHint,
        onDone: () => {
          mark(true);
          home.classList.add('leaving');
          setTimeout(() => { home.remove(); paintStatusBar(false); resolve(); }, 220);
        },
      });
    }
    showStart();
  });
}

// Back to Home. The PIN is asked again to come in.
export function signOut() {
  mark(false);
  lockNow();
  return showHome();
}
