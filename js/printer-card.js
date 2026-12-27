// Setting > Printer: how it is connected, connect, receipt options and a test print.
import { h, toast } from './ui.js';
import { icon } from './icons.js';
import { getPrintCfg, savePrintCfg, cleanCfg, printNode, testNode, PAPERS } from './print.js';
import { METHODS, methodAvailable, isDirect, getMethod, setMethod, printerName, printerConnected, connectPrinter, disconnectPrinter, forgetPrinter, onPrinterChange } from './printer-connection.js';
import { T } from './text.js';

let stopListening = null;

export async function printerCard() {
  if (stopListening) { stopListening(); stopListening = null; }
  const P = T.print;
  const pc = await getPrintCfg();
  let paper = pc.paper;
  const text = (id, max, value) => h('input', { class: 'text-input', id, type: 'text', maxlength: String(max), value });
  const shopIn = text('p-shop', 60, pc.shop);
  const headerIn = text('p-header', 120, pc.header);
  const footerIn = text('p-footer', 120, pc.footer);
  const check = (id, on) => h('input', { type: 'checkbox', id, checked: on, onchange: () => save() });
  const autoIn = check('p-auto', pc.auto);
  const kitchenIn = check('p-kitchen', pc.kitchen);
  const cutIn = check('p-cut', pc.autoCut);
  const formCfg = () => cleanCfg({ shop: shopIn.value, header: headerIn.value, footer: footerIn.value, paper, auto: autoIn.checked, kitchen: kitchenIn.checked, autoCut: cutIn.checked });
  const save = () => savePrintCfg(formCfg()).catch(() => toast(T.sell.saveFail, 'bad'));

  const paperBtns = new Map(PAPERS.map((p) => [p, h('button', { class: 'seg-btn' + (p === paper ? ' on' : ''), type: 'button', 'data-paper': p, 'aria-pressed': String(p === paper),
    onclick: () => { paper = p; for (const [k, b] of paperBtns) { b.classList.toggle('on', k === p); b.setAttribute('aria-pressed', String(k === p)); } save(); } }, P['p' + p])]));

  const methodBox = h('div', { class: 'print-methods', role: 'group', 'aria-label': P.how });
  const status = h('p', { class: 'note printer-status', id: 'printer-status', role: 'status', 'aria-live': 'polite' });
  const help = h('p', { class: 'muted small', id: 'printer-help' });
  let busy = false;
  const connectBtn = h('button', { class: 'btn big wide', type: 'button', id: 'printer-connect', onclick: async () => {
    if (busy) return;
    busy = true; connectBtn.disabled = true;
    try {
      if (printerConnected()) await disconnectPrinter();
      else { status.textContent = P.connecting; await connectPrinter(); toast(P.connected, 'ok'); }
    } catch (e) {
      toast(P.errors[e.code] || P.errors.FAILED, 'bad', { title: T.print.problemTitle, icon: 'print' });
    } finally { busy = false; connectBtn.disabled = false; paint(); }
  } });
  const otherBtn = h('button', { class: 'btn secondary wide', type: 'button', id: 'printer-forget', onclick: async () => { await forgetPrinter(); toast(P.forgotten, 'ok'); paint(); } }, P.other);

  function paint() {
    const method = getMethod();
    const direct = isDirect(method);
    const on = printerConnected();
    methodBox.replaceChildren(...METHODS.filter(methodAvailable).map((m) =>
      h('button', { class: 'print-method' + (m === method ? ' on' : ''), type: 'button', 'data-method': m, 'aria-pressed': String(m === method),
        onclick: async () => { await setMethod(m); paint(); } },
        h('span', null, m === method ? '●' : '○'),
        h('span', null, h('strong', null, P.methods[m][0]), h('small', { class: 'muted' }, P.methods[m][1])))));
    status.hidden = !direct;
    connectBtn.hidden = !direct;
    otherBtn.hidden = !direct || !printerName();
    status.textContent = on ? `${P.connected} (${printerName()})` : P.notConnected;
    status.classList.toggle('is-connected', on);
    status.classList.toggle('is-disconnected', !on);
    connectBtn.replaceChildren(icon('print', 20), document.createTextNode(on ? P.disconnect : P.connect));
    help.textContent = P.help[method] + (methodAvailable('ble') ? '' : ' ' + P.noBluetooth);
  }
  paint();
  stopListening = onPrinterChange(paint);

  const row = (input, label) => h('label', { class: 'check-row' }, input, h('span', null, label));
  return h('div', { class: 'card stack', id: 'printer-card' },
    h('h2', null, P.title),
    h('div', { class: 'label' }, P.how),
    methodBox,
    status,
    connectBtn,
    otherBtn,
    h('details', { class: 'more' }, h('summary', { class: 'pbtn hint-btn', title: 'Info', 'aria-label': 'Info' }, icon('info', 20)), help),
    h('button', { class: 'btn secondary wide', type: 'button', id: 'p-test', onclick: async () => { const c = formCfg(); await save(); try { await printNode(testNode(c), c); } catch { toast(P.failed, 'bad'); } } }, icon('print', 20), P.test),
    h('div', { class: 'label' }, P.paper),
    h('div', { class: 'seg', role: 'group', 'aria-label': P.paper }, [...paperBtns.values()]),
    row(autoIn, P.auto),
    row(kitchenIn, P.autoKitchen),
    row(cutIn, P.autoCut),
    h('label', { class: 'field' }, h('span', { class: 'label' }, P.shop), shopIn),
    h('label', { class: 'field' }, h('span', { class: 'label' }, P.header), headerIn),
    h('label', { class: 'field' }, h('span', { class: 'label' }, P.footer), footerIn),
    h('button', { class: 'btn wide', type: 'button', id: 'p-save', onclick: async () => { await savePrintCfg(formCfg()); toast(P.saved, 'ok'); } }, P.save));
}
