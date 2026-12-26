// How the app looks on THIS phone: light or dark, and how big the letters are. No PIN: anyone may make it easier to read.
import { h, openSheet, closeTopSheet } from './ui.js';
import { T } from './text.js';

const THEME_KEY = 'grace-paresan.theme';
const SIZE_KEY = 'grace-paresan.textsize';
export const THEMES = ['light', 'dark', 'auto'];
export const SIZES = ['n', 'l', 'xl'];

const read = (key, list) => { try { const v = localStorage.getItem(key); return list.includes(v) ? v : list[0]; } catch { return list[0]; } };
export const getTheme = () => read(THEME_KEY, THEMES);
export const getTextSize = () => read(SIZE_KEY, SIZES);

const phoneDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
export function applyLook() {
  const theme = getTheme();
  const root = document.documentElement;
  root.dataset.theme = theme === 'dark' || (theme === 'auto' && phoneDark?.matches) ? 'dark' : 'light';
  root.dataset.text = getTextSize();
  paintStatusBar();
}
// The status bar of an installed app takes the colour of whatever is at the top: dark on the Home screen, the top bar everywhere else.
export function paintStatusBar(home = !!document.getElementById('home')) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = home ? '#120d0a' : document.documentElement.dataset.theme === 'dark' ? '#1f1a17' : '#ffffff';
}
phoneDark?.addEventListener?.('change', applyLook);
applyLook();

function save(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage blocked: it still changes until the app is closed */ }
}

// Two rows of big choices. A tap changes the screen at once.
export function lookPanel() {
  const L = T.look;
  const row = (title, key, list, get, names, attr) => {
    const chips = list.map((v) => h('button', { class: 'chip', type: 'button', [attr]: v, onclick: () => { save(key, v); applyLook(); paint(); } }, names[v]));
    const paint = () => chips.forEach((c, i) => { const on = get() === list[i]; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    paint();
    return [h('span', { class: 'label' }, title), h('div', { class: 'row wrap look-row', role: 'group', 'aria-label': title }, chips)];
  };
  return h('div', { class: 'stack look-panel' },
    ...row(L.theme, THEME_KEY, THEMES, getTheme, L.themes, 'data-theme-pick'),
    ...row(L.size, SIZE_KEY, SIZES, getTextSize, L.sizes, 'data-size-pick'));
}

export function openLook() {
  openSheet(h('div', { class: 'sheet-body stack' },
    h('h2', null, T.look.title),
    lookPanel(),
    h('button', { class: 'btn big wide', type: 'button', id: 'look-done', onclick: closeTopSheet }, T.look.done)),
  { label: T.look.title });
}
