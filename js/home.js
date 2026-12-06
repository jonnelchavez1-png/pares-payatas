// HOME screen: restrained app-style Pares Payatas login landing page.
// The existing PIN flow and session behavior are intentionally unchanged.
import { h } from './ui.js';
import { requirePin, lockNow } from './pin.js';
import { T } from './text.js';

const KEY = 'grace-paresan.in'; // sessionStorage: kept when the page reloads, gone when the app is closed

export function signedIn() {
  try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; }
}
function mark(on) {
  try { if (on) sessionStorage.setItem(KEY, '1'); else sessionStorage.removeItem(KEY); } catch { /* fine */ }
}

// Shows the Home screen and resolves when the person has signed in.
export function showHome() {
  return new Promise((resolve) => {
    document.getElementById('home')?.remove();

    const btn = h('button', {
      class: 'btn home-btn',
      type: 'button',
      id: 'sign-in',
      onclick: async () => {
        // Keep the existing PIN flow: first-time owners create a PIN here.
        if (await requirePin({ enterHint: T.home.enterHint, setupHint: T.home.setupHint })) {
          mark(true);
          home.classList.add('leaving');
          setTimeout(() => { home.remove(); resolve(); }, 180);
        }
      }
    }, 'Sign In');

    const home = h('main', {
      class: 'home',
      id: 'home',
      'aria-label': T.appName
    },
      h('section', { class: 'home-top home-top-card', 'aria-label': 'Pares Payatas' },
        h('img', {
          class: 'home-logo',
          src: 'img/logo.jpg',
          alt: 'Pares Payatas logo'
        }),
        h('h1', null, 'Pares Payatas'),
        h('p', { class: 'home-subtitle home-brand-subtitle' }, 'Pares · Bulalo Pata · Mami')
      ),
      h('div', { class: 'home-open-space', 'aria-hidden': 'true' }),
      h('section', { class: 'home-copy home-copy-centered home-copy-card', 'aria-label': 'About Pares Payatas' },
        h('p', { class: 'home-subtitle' }, 'Masarap na pares, pata bulalo, mami, sizzling at silog.'),
        h('p', { class: 'home-description' }, 'Lutong sulit, mainit ang sabaw, at presyong pang-masa.')
      ),
      h('div', { class: 'home-open-space home-open-space-lower', 'aria-hidden': 'true' }),
      h('section', { class: 'home-bottom', 'aria-label': 'Mag-sign in' }, btn)
    );

    document.body.append(home);
  });
}

// Back to Home. The PIN is asked again to come in.
export function signOut() {
  mark(false);
  lockNow();
  return showHome();
}
