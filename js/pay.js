// Bayad (payment) screen: kabuuan, natanggap na pera (big on-screen keypad), sukli, Kumpirmahin ang Bayad.
// "Hulog / Utang" lets the customer pay part now, or nothing, and owe the rest. It needs the name of the person who owes.
import { h, toast, openSheet, closeTopSheet, menuButton, selectBox } from './ui.js';
import { fmt, toCentavos, plain } from './money.js';
import { icon } from './icons.js';
import { keypadEl, nextAmount, attachKeyboard } from './keypad.js';
import { cleanName, customerKey, commissionC, discountC, promoC, pctToBp, serviceC, overLimitC } from './sales.js';
import { getUnpaidSales } from './db.js';
import { requirePin } from './pin.js';
import { T } from './text.js';
import { serviceBp, noTables, orderMode, tableCount } from './sellnav.js';

const QUICK = [50, 100, 200, 500, 1000];   // part payments (utang)
const CASH_QUICK = [100, 500, 1000];       // cash shortcuts: always these three

// totalC: amount due in centavos.
// qr: { label, img } when the owner saved a payment QR. The "Online" choice ALWAYS shows. With no saved QR it shows a labelled SAMPLE picture and cannot be confirmed.
// confirm({ cashC, customer, phone, method, via }, { show }): async, saves the sale. Then it either closes the sheet or calls show(node) to put the "saved" window in this same sheet.
// customers: people who owed before (names for suggestions, phone numbers).
// platforms: [{ name, bp }] shows the Delivery choice (GrabFood, Foodpanda ...). Empty = no Delivery choice (a table order is never a delivery).
// discount: show the Senior/PWD 20% choice (not for table orders). The amount due can drop below grossC, so it is passed back to confirm as dueC.
export function openPayment(grossC, confirm, { customers = [], qr = null, orderType: startType = 'dine', tag: startTag = '', platforms = [], discount = false } = {}) {
  let totalC = grossC;  // what the customer pays (after any Senior/PWD discount)
  let discType = '';    // '' | 'senior' | 'pwd' | 'promo'
  let tipMode = '';     // '' | 'service' | 'tip' : extra money for the crew, not part of the sale
  let tipOpen = false;
  let promoMode = 'pct'; // promo: '%' of the whole order or a fixed peso amount
  let discC = 0;
  let cash = '';        // what the cashier typed, as text
  let busy = false;     // true while saving: blocks a second tap
  let utang = false;    // false = bayad nang buo, true = hulog / utang
  let byQr = false;     // true = the customer pays everything by QR
  let name = '';
  let phone = '';
  let orderType = startType === 'take' ? 'take' : 'dine';
  let platIdx = 0;      // which delivery app is picked
  const delivOn = platforms.length > 0;
  const isDeliv = () => orderType === 'deliv';

  const cashC = () => toCentavos(cash) || 0;

  const cashEl = h('div', { class: 'cash-amt num', 'aria-live': 'polite' });
  const owedBy = new Map(); // what each person still owes, to check the limit
  getUnpaidSales().then((rows) => { for (const s of rows) if (s.status === 'ok' && s.ckey) owedBy.set(s.ckey, (owedBy.get(s.ckey) || 0) + s.balanceC); paint(); }).catch(() => {});
  const limitEl = h('div', { class: 'change short', id: 'limit-warn', role: 'alert', hidden: true });
  let overBy = 0;
  const changeEl = h('div', { class: 'change', role: 'status' });
  const confirmBtn = h('button', { class: 'btn big wide', type: 'button', onclick: go });
  const setConfirm = (text) => confirmBtn.replaceChildren(icon('check', 22), h('span', null, text));
  setConfirm(T.pay.confirm);
  const quickRow = h('div', { class: 'quick-row' });

  const nameInput = h('input', { id: 'cust-name', class: 'text-input', type: 'text', maxlength: '60', autocomplete: 'off', list: 'cust-names', placeholder: T.pay.namePlaceholder,
    oninput: (e) => {
      name = e.target.value;
      const known = customers.find((c) => c.ckey === customerKey(name));
      if (known && known.phone && !phone) { phone = known.phone; phoneInput.value = phone; }
      paint();
    } });
  const phoneInput = h('input', { id: 'cust-phone', class: 'text-input', type: 'tel', inputmode: 'tel', maxlength: '20', autocomplete: 'off', placeholder: T.pay.phonePh, 'aria-label': T.pay.phoneLabel,
    oninput: (e) => { phone = e.target.value; } });
  const utangBox = h('div', { class: 'utang-box stack', hidden: true },
    h('div', { class: 'field' }, h('label', { for: 'cust-name', class: 'label' }, T.pay.nameLabel), nameInput,
      h('datalist', { id: 'cust-names' }, customers.map((c) => h('option', { value: c.name })))),
    h('div', { class: 'field' }, h('label', { for: 'cust-phone', class: 'label' }, T.pay.phoneLabel), phoneInput));

  const TYPE_ICON = { dine: 'foods', take: 'sell', deliv: 'bike' };
  const typeBtns = ['dine', 'take', ...(delivOn ? ['deliv'] : [])].map((t) => h('button', { class: 'seg-btn' + (t === orderType ? ' on' : ''), type: 'button', id: 'type-' + t, title: T.order[t], 'aria-label': T.order[t], 'aria-pressed': String(t === orderType),
    onclick: () => {
      if (busy) return;
      orderType = t;
      for (const b of typeBtns) { const on = b.id === 'type-' + t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      layout();
    } }, icon(TYPE_ICON[t], 22), h('span', { class: 'lbl' }, T.order[t])));
  const tagInput = h('input', { class: 'text-input', id: 'order-tag', type: 'text', maxlength: '30', autocomplete: 'off', placeholder: delivOn || noTables() ? T.order.tagShort : T.order.tag, 'aria-label': noTables() ? T.order.tagShort : T.order.tag, value: startTag,
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } });
  // the name / table / reference field stays out of sight until it is needed (always open for a Delivery reference or when already filled)
  let tagOpen = !!startTag;
  const tagWrap = h('div', { class: 'tag-wrap', id: 'tag-wrap' }, tagInput);
  // "Pay first, we bring it to you": a dine-in sale needs the table number (not asked when paying a table order)
  const askNumber = orderMode() === 'number' && !startTag;
  const tableSel = h('select', { class: 'text-input', id: 'table-no', 'aria-label': T.mode.tableNo },
    h('option', { value: '', disabled: true, selected: true }, T.mode.tableNo),
    Array.from({ length: askNumber ? tableCount() : 0 }, (_, i) => h('option', { value: T.hold.table(i + 1) }, T.hold.table(i + 1))));
  const numberWrap = h('div', { class: 'tag-wrap', id: 'table-wrap', hidden: true }, selectBox(tableSel));
  const needsNumber = () => askNumber && orderType === 'dine';
  const modeBtn = (id, ic, text, on) => h('button', { class: 'seg-btn' + (on ? ' on' : ''), type: 'button', id: 'mode-' + id, title: text, 'aria-label': text, 'aria-pressed': String(!!on), onclick: () => setMode(id) }, icon(ic, 22), h('span', { class: 'lbl' }, text));
  const fullBtn = modeBtn('cash', 'cash', T.pay.modeFull, true);
  const sample = !qr; // no real QR saved yet: only a labelled sample is shown, and it can never be confirmed
  const shown = qr || { label: '', img: 'img/sample-qr.png' };
  const qrBtn = modeBtn('qr', 'qr', T.pay.modeQr, false);
  const utangBtn = modeBtn('utang', 'utang', T.pay.modeUtang, false);

  // Senior / PWD: 20% off the part of the order that is theirs (the whole order unless a smaller amount is typed)
  const discBaseInput = h('input', { class: 'text-input', id: 'disc-base', type: 'text', inputmode: 'decimal', maxlength: '9', autocomplete: 'off', placeholder: T.disc.basePh, 'aria-label': T.disc.baseLabel, oninput: () => recalc() });
  const discIdInput = h('input', { class: 'text-input', id: 'disc-id', type: 'text', maxlength: '30', autocomplete: 'off', placeholder: T.disc.idPh, 'aria-label': T.disc.idLabel });
  const discSum = h('div', { class: 'disc-sum', id: 'disc-sum', role: 'status' });
  // Promo / voucher: a percent or a peso amount off the WHOLE order
  const promoValInput = h('input', { class: 'text-input', id: 'promo-val', type: 'text', inputmode: 'decimal', maxlength: '9', autocomplete: 'off', placeholder: T.disc.promoPhPct, 'aria-label': T.disc.promoValLabel, oninput: () => recalc() });
  const promoBtns = ['pct', 'flat'].map((m) => h('button', { class: 'seg-btn' + (m === 'pct' ? ' on' : ''), type: 'button', id: 'promo-' + m, 'aria-pressed': String(m === 'pct'),
    onclick: () => {
      if (busy) return;
      promoMode = m;
      for (const b of promoBtns) { const on = b.id === 'promo-' + m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      promoValInput.placeholder = m === 'pct' ? T.disc.promoPhPct : T.disc.promoPhFlat;
      recalc();
    } }, m === 'pct' ? T.disc.promoPct : T.disc.promoFlat));
  const promoField = h('div', { class: 'field', id: 'promo-field', hidden: true },
    h('label', { for: 'promo-val', class: 'label' }, T.disc.promoValLabel),
    h('div', { class: 'promo-line' }, h('div', { class: 'seg', role: 'group', 'aria-label': T.disc.promoValLabel }, promoBtns), promoValInput));
  const discBaseField = h('div', { class: 'field', id: 'disc-base-field' }, h('label', { for: 'disc-base', class: 'label' }, T.disc.baseLabel), discBaseInput);
  const discIdLabel = h('label', { for: 'disc-id', class: 'label' }, T.disc.idLabel);
  const discBox = h('div', { class: 'disc-box stack', id: 'disc-box', hidden: true },
    discBaseField, promoField,
    h('div', { class: 'field' }, discIdLabel, discIdInput),
    discSum);
  const discBtns = discount ? [['', T.disc.none], ['senior', T.disc.senior], ['pwd', T.disc.pwd], ['promo', T.disc.promo]].map(([t, text]) => h('button', { class: 'seg-btn' + (t === '' ? ' on' : ''), type: 'button', id: 'disc-' + (t || 'none'), 'aria-pressed': String(t === ''),
    onclick: () => {
      if (busy) return;
      discType = t;
      for (const b of discBtns) { const on = b.id === 'disc-' + (t || 'none'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      recalc();
    } }, text)) : [];
  const discRow = discount ? h('div', { class: 'disc-row', id: 'disc-row', hidden: true }, h('div', { class: 'seg', role: 'group', 'aria-label': T.disc.label }, discBtns)) : null;
  let discOpen = false;
  const dueEl = h('strong', { class: 'num', id: 'due-amt' }, fmt(grossC));
  const qrAskEl = h('p', { class: 'qr-ask' }, T.pay.qrAsk(fmt(grossC)));

  // ----- Tip / service charge (hidden until the gift icon is pressed) -----
  const svcBp = serviceBp();
  const dueSub = h('div', { class: 'due-sub', id: 'due-sub', hidden: true });
  const tipInput = h('input', { class: 'text-input', id: 'tip-val', type: 'text', inputmode: 'decimal', maxlength: '9', autocomplete: 'off', placeholder: T.tip.ph, 'aria-label': T.tip.tip, hidden: true, oninput: () => recalc() });
  const tipBtns = [['', T.tip.none], ...(svcBp ? [['service', T.tip.service(svcBp / 100)]] : []), ['tip', T.tip.tip]].map(([m, text]) => h('button', { class: 'seg-btn' + (m === '' ? ' on' : ''), type: 'button', id: 'tip-' + (m || 'none'), 'aria-pressed': String(m === ''),
    onclick: () => {
      if (busy) return;
      tipMode = m;
      for (const b of tipBtns) { const on = b.id === 'tip-' + (m || 'none'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      tipInput.hidden = m !== 'tip';
      if (m === 'tip') tipInput.focus();
      recalc();
    } }, text));
  const tipRow = h('div', { class: 'tip-row stack', id: 'tip-row', hidden: true }, h('div', { class: 'seg', role: 'group', 'aria-label': T.tip.label }, tipBtns), tipInput);
  const tipAllowed = () => !isDeliv() && !utang;
  // Extras most sales do not need (name/table, discount, tip) wait in one ⋮ menu; a chosen one stays on screen.
  const extrasBtn = menuButton({ id: 'pay-more', label: T.kebab.extras, items: () => [
    needsNumber() ? null : { id: 'tag-toggle', icon: 'tag', label: noTables() ? T.order.tagShort : T.order.tag, on: tagOpen || !!tagInput.value.trim(), onclick: () => { tagOpen = !tagOpen; layout(); if (tagOpen) tagInput.focus(); } },
    discount ? { id: 'disc-toggle', icon: 'percent', label: T.disc.label, on: !!discType, onclick: () => { discOpen = !discOpen; layout(); } } : null,
    tipAllowed() ? { id: 'tip-toggle', icon: 'gift', label: T.tip.label, on: tipMode !== '', onclick: () => { tipOpen = !tipOpen; layout(); } } : null,
  ] });
  // the extra amount in centavos (0 when not used)
  function tipC() {
    if (!tipAllowed()) return 0;
    if (tipMode === 'service') return serviceC(totalC, svcBp);
    if (tipMode === 'tip') { const c = toCentavos(tipInput.value); return c > 0 ? c : 0; }
    return 0;
  }
  // what the customer hands over: the bill plus the tip
  const collectC = () => totalC + tipC();

  // what was typed for the promo: basis points (percent) or centavos (peso), null when not a number
  function promoVal() {
    const t = promoValInput.value.trim();
    if (!t) return null;
    return promoMode === 'pct' ? pctToBp(t) : toCentavos(t);
  }
  // works out the discount and the new amount due, then refreshes everything that shows it
  function recalc() {
    const on = discount && discType && !isDeliv();
    const typed = discBaseInput.value.trim() === '' ? null : toCentavos(discBaseInput.value);
    const isPromo = discType === 'promo';
    const baseC = on ? Math.min(grossC, typed && typed > 0 ? typed : grossC) : 0;
    const pv = promoVal();
    discC = on ? (isPromo ? promoC(grossC, promoMode, pv) : discountC(baseC)) : 0;
    totalC = grossC - discC;
    discBox.hidden = !on;
    discBaseField.hidden = isPromo;
    promoField.hidden = !isPromo;
    discIdLabel.textContent = isPromo ? T.disc.promoIdLabel : T.disc.idLabel;
    discIdInput.placeholder = isPromo ? T.disc.promoIdPh : T.disc.idPh;
    if (on) discSum.replaceChildren(
      isPromo && !discC ? h('p', { class: 'muted small' }, T.disc.promoNeed) : h('div', { class: 'kv' }, h('span', null, T.disc.line(discType, promoMode, pv)), h('strong', { class: 'num' }, '− ' + fmt(discC))),
      h('div', { class: 'kv total' }, h('span', null, T.disc.pays), h('strong', { class: 'num' }, fmt(totalC))));
    const tc = tipC();
    dueEl.textContent = fmt(totalC + tc);
    dueSub.hidden = !tc;
    dueSub.textContent = tc ? `${fmt(totalC)} + ${fmt(tc)} ${tipMode === 'service' ? 'service' : 'tip'}` : '';
    qrAskEl.textContent = T.pay.qrAsk(fmt(totalC + tc));
    renderQuick();
    paint();
  }

  const qrBox = h('div', { class: 'qr-box' + (sample ? ' is-sample' : ''), id: 'qr-box', hidden: true },
    sample ? h('p', { class: 'qr-sample', role: 'alert' }, icon('alert', 20), h('span', null, T.pay.qrSample)) : qrAskEl,
    h('img', { class: 'qr-img' + (sample ? ' sample' : ''), src: shown.img, alt: sample ? T.pay.qrSampleAlt : T.pay.qrAlt }),
    sample ? h('p', { class: 'qr-ask' }, T.pay.qrSampleNote) : null,
    sample ? h('button', { class: 'btn secondary small', type: 'button', id: 'qr-setup', onclick: () => { window.addEventListener('popstate', () => { location.hash = '#/settings'; }, { once: true }); closeTopSheet(); } }, T.pay.qrSetup) : null,
    !sample && shown.label ? h('strong', { class: 'qr-name' }, shown.label) : null);
  const cashLabelEl = h('div', { class: 'label' }, T.pay.cashLabel);
  const keys = keypadEl(press);

  // Delivery: the app (GrabFood ...) pays the shop later, after keeping its commission. No cash is typed here.
  const platBtns = platforms.map((p, i) => h('button', { class: 'seg-btn' + (i === 0 ? ' on' : ''), type: 'button', id: 'plat-' + i, 'aria-pressed': String(i === 0),
    onclick: () => {
      if (busy) return;
      platIdx = i;
      for (const b of platBtns) { const on = b.id === 'plat-' + i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      paint();
    } }, p.name));
  const delivBox = h('div', { class: 'deliv-box stack', id: 'deliv-box', hidden: true },
    h('div', { class: 'label' }, T.deliv.pick),
    h('div', { class: 'seg wrap', role: 'group', 'aria-label': T.deliv.pick }, platBtns),
    h('div', { class: 'deliv-sum', id: 'deliv-sum', role: 'status' }));
  const modeRow = h('div', { class: 'seg ico-seg', role: 'group', 'aria-label': T.pay.modeLabel }, fullBtn, qrBtn, utangBtn);

  // shows only what the chosen way of paying needs
  function layout() {
    const d = isDeliv();
    modeRow.hidden = d;
    utangBox.hidden = d || !utang;
    qrBox.hidden = d || !byQr;
    for (const el of [cashLabelEl, cashEl, quickRow, keys]) el.hidden = d || byQr;
    delivBox.hidden = !d;
    if (discRow) discRow.hidden = d || !(discOpen || discType);
    extrasBtn.hidden = d; // a delivery has only its reference number (always shown)
    tipRow.hidden = !tipAllowed() || !(tipOpen || tipMode);
    numberWrap.hidden = !needsNumber();
    tagWrap.hidden = needsNumber() || !(d || tagOpen || tagInput.value.trim());
    recalc(); // the amount due follows: a delivery has no discount, and utang has no tip
    tagInput.placeholder = d ? T.deliv.ref : delivOn || noTables() ? T.order.tagShort : T.order.tag;
    tagInput.setAttribute('aria-label', tagInput.placeholder);
    paint();
  }

  function setMode(next) {
    if (busy || next === (byQr ? 'qr' : utang ? 'utang' : 'cash')) return;
    utang = next === 'utang';
    byQr = next === 'qr';
    for (const [b, on] of [[fullBtn, next === 'cash'], [qrBtn, byQr], [utangBtn, utang]]) if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    renderQuick();
    layout(); // shows or hides the utang box, the QR picture and the cash keypad
  }

  function renderQuick() {
    const list = utang
      ? QUICK.map((p) => p * 100).filter((c) => c < totalC)       // part payments
      : CASH_QUICK.map((p) => p * 100);                           // Exact Pera | 100 | 500 | 1,000 (always the same, easy to find)
    quickRow.replaceChildren(
      ...(utang ? [] : [h('button', { class: 'btn secondary quick', type: 'button', onclick: () => setCash(collectC()) }, T.pay.exact)]),
      ...list.map((c) => h('button', { class: 'btn secondary quick', type: 'button', onclick: () => setCash(c) }, fmt(c))));
  }

  function paint() {
    const c = cashC();
    cashEl.textContent = '₱ ' + (cash || '0');
    const who = cleanName(name);
    let ready;
    if (isDeliv()) {
      const p = platforms[platIdx];
      const comm = commissionC(totalC, p.bp);
      const sum = delivBox.querySelector('#deliv-sum');
      sum.replaceChildren(
        h('div', { class: 'kv' }, h('span', null, T.deliv.price), h('strong', { class: 'num' }, fmt(totalC))),
        h('div', { class: 'kv' }, h('span', null, T.deliv.comm(p.bp / 100)), h('strong', { class: 'num' }, comm ? '− ' + fmt(comm) : fmt(0))),
        h('div', { class: 'kv total' }, h('span', null, T.deliv.net), h('strong', { class: 'num' }, fmt(totalC - comm))));
      changeEl.className = p.bp ? 'change verify' : 'change short';
      changeEl.replaceChildren(icon('alert', 20), h('span', null, p.bp ? T.deliv.hint(p.name, fmt(totalC - comm)) : T.deliv.noRate(p.name)));
      setConfirm(T.deliv.confirm);
      ready = true;
    } else if (byQr && sample) {
      changeEl.className = 'change short';
      changeEl.textContent = T.pay.qrNeedSet;
      setConfirm(T.pay.qrConfirm);
      ready = false;
    } else if (byQr) {
      changeEl.className = 'change verify';
      changeEl.replaceChildren(icon('alert', 20), h('span', null, T.pay.qrHint(fmt(collectC()))));
      setConfirm(T.pay.qrConfirm);
      ready = true;
    } else if (!utang) {
      if (c === 0) { changeEl.className = 'change'; changeEl.textContent = ''; }
      else if (c < collectC()) { changeEl.className = 'change short'; changeEl.textContent = T.pay.short(fmt(collectC() - c)); }
      else { changeEl.className = 'change ok'; changeEl.textContent = T.pay.change(fmt(c - collectC())); }
      ready = c >= collectC();
      setConfirm(T.pay.confirm);
    } else {
      setConfirm(T.pay.saveUtang);
      if (c >= totalC) { changeEl.className = 'change short'; changeEl.textContent = T.pay.coversAll; ready = false; }
      else if (!who) { changeEl.className = 'change credit'; changeEl.textContent = T.pay.needName(fmt(c), fmt(totalC - c)); ready = false; }
      else { changeEl.className = 'change credit'; changeEl.textContent = T.pay.summary(fmt(c), fmt(totalC - c), who); ready = true; }
    }
    const key = utang && who && !isDeliv() && !byQr ? customerKey(who) : null;
    const known = key ? customers.find((x) => x.ckey === key) : null;
    const owedNow = key ? owedBy.get(key) || 0 : 0;
    overBy = known ? overLimitC({ limitC: known.limitC, owedC: owedNow, addC: totalC - c }) : 0;
    limitEl.hidden = !overBy;
    changeEl.hidden = !!overBy; // the warning already says what will be owed
    if (overBy) limitEl.replaceChildren(icon('alert', 20), h('span', null, T.terms.over(known.name, fmt(owedNow + totalC - c), fmt(known.limitC))));
    confirmBtn.disabled = busy || !ready;
  }

  function press(key) {
    if (busy || byQr || isDeliv()) return;
    cash = nextAmount(cash, key);
    paint();
  }

  function setCash(c) {
    if (busy || byQr || isDeliv()) return;
    cash = c % 100 ? plain(c) : String(c / 100);
    paint();
  }

  async function go() {
    if (busy || confirmBtn.disabled || (!isDeliv() && byQr && sample)) return;
    if (needsNumber() && !tableSel.value) { toast(T.mode.needTable, 'bad'); return; }
    if (overBy && !await requirePin({ enterHint: T.terms.overPin })) return;
    if (busy) return;
    busy = true;
    paint();
    try {
      const how = isDeliv()
        ? { cashC: totalC, customer: '', phone: '', method: 'qr', via: platforms[platIdx].name, platform: platforms[platIdx].name, commBp: platforms[platIdx].bp }
        : byQr
        ? { cashC: collectC(), customer: '', phone: '', method: 'qr', via: shown.label || '' }
        : { cashC: cashC(), customer: utang ? cleanName(name) : '', phone: utang ? phone : '' };
      const on = discount && discType && !isDeliv() && discC > 0;
      const typed = discBaseInput.value.trim() === '' ? null : toCentavos(discBaseInput.value);
      const disc = on ? (discType === 'promo' ? { discType, discBaseC: grossC, discMode: promoMode, discVal: promoVal(), discId: discIdInput.value } : { discType, discBaseC: Math.min(grossC, typed && typed > 0 ? typed : grossC), discId: discIdInput.value }) : {};
      const tc = tipC();
      const tip = tc > 0 ? { tipC: tc, tipKind: tipMode, ...(tipMode === 'service' ? { svcBp } : {}) } : {};
      await confirm({ ...how, ...disc, ...tip, dueC: totalC, orderType, tag: needsNumber() ? tableSel.value : tagInput.value }, { show });
    } catch (e) {
      busy = false;
      paint();
      toast(T.sell.saveFail, 'bad');
    }
  }

  // keys typed into a pop-up above this one (the owner's PIN) are not money
  const onTop = () => [...document.querySelectorAll('.sheet-back')].pop() === sheet.parentElement;
  const detach = attachKeyboard((k) => { if (onTop()) press(k); }, { onEnter: () => { if (onTop()) go(); }, onEscape: () => { if (!busy && onTop()) closeTopSheet(); } });

  // put another window in this same pop-up (the "sale saved" window) and stop listening to the keyboard
  function show(node) { detach(); sheet.replaceChildren(node); sheet.scrollTop = 0; sheet.focus(); }

  const sheet = openSheet(
    h('div', { class: 'sheet-body pay checkout' },
      h('div', { class: 'row between pay-head' },
        h('button', { class: 'pbtn', type: 'button', id: 'pay-back', title: T.common.back, 'aria-label': T.common.back, onclick: () => { if (!busy) closeTopSheet(); } }, icon('back', 24)),
        h('div', { class: 'due', 'aria-label': T.pay.due }, dueEl, dueSub)),
      h('div', { class: 'pay-info' },
        h('div', { class: 'order-type' }, h('div', { class: 'seg ico-seg', role: 'group', 'aria-label': T.order.label }, typeBtns), extrasBtn),
        numberWrap,
        tagWrap,
        tipRow,
        discRow,
        discBox,
        modeRow,
        utangBox),
      h('div', { class: 'pay-entry' },
        delivBox,
        qrBox,
        cashLabelEl,
        cashEl,
        quickRow,
        keys),
      h('div', { class: 'pay-end' },
        changeEl,
        limitEl,
        confirmBtn)),
    { label: T.pay.title, onClose: detach, wide: true });

  renderQuick();
  layout(); // also paints
}
