// A floating name tag for icon buttons: hover with a mouse, or press and hold on a phone.
// It floats on top of the page, so nothing around it ever moves or gets cut off. A press and hold does not press the button.
let tag = null;
let timer = 0;
let over = null; // the element the mouse is on
let held = null; // the element being pressed and held

const target = (e) => (e.target instanceof Element ? e.target.closest('[data-tip]') : null);

function hide() {
  clearTimeout(timer);
  if (tag) { tag.remove(); tag = null; }
}
function show(el) {
  hide();
  if (!el.isConnected) return;
  tag = document.createElement('div');
  tag.className = 'peek';
  tag.setAttribute('role', 'tooltip');
  tag.textContent = el.dataset.tip;
  document.body.append(tag);
  const r = el.getBoundingClientRect();
  const w = tag.offsetWidth;
  tag.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  tag.style.top = (r.top > window.innerHeight / 2 ? r.top - tag.offsetHeight - 8 : r.bottom + 8) + 'px';
}

export function watchPeek() {
  document.addEventListener('pointerover', (e) => {
    const el = e.pointerType === 'mouse' ? target(e) : null;
    if (!el || el === over) return;
    over = el;
    hide();
    timer = setTimeout(() => show(el), 180); // a mouse just passing by shows nothing
  });
  document.addEventListener('pointerout', (e) => {
    if (over && !over.contains(e.relatedTarget)) { over = null; hide(); }
  });
  document.addEventListener('pointerdown', (e) => {
    held = null;
    const el = target(e);
    hide();
    if (el && e.pointerType !== 'mouse') timer = setTimeout(() => { held = el; show(el); }, 450);
  });
  const release = () => { clearTimeout(timer); if (held) timer = setTimeout(hide, 900); };
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', () => { held = null; hide(); });
  document.addEventListener('scroll', hide, true);
  window.addEventListener('hashchange', hide);
  document.addEventListener('click', (e) => {
    const el = target(e);
    if (held && el === held) { e.preventDefault(); e.stopImmediatePropagation(); }
    held = null;
  }, true);
  document.addEventListener('contextmenu', (e) => { if (held || (e.pointerType === 'touch' && target(e))) e.preventDefault(); });
  document.addEventListener('focusin', (e) => { const el = target(e); if (el && el.matches(':focus-visible')) show(el); });
  document.addEventListener('focusout', hide);
}
