// Turns the receipt block into plain lines, then into ESC/POS bytes that 58 mm and 80 mm thermal printers understand.
// Cheap printers cannot print the peso sign or special letters, so everything is changed to plain ASCII first.
export const COLUMNS = { 58: 32, 80: 48 };
export const columnsFor = (paper) => COLUMNS[paper] || 32;

export function ascii(value) {
  return String(value ?? '')
    .replace(/₱\s?/g, 'P')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[×]/g, 'x')
    .replace(/[‐-―−]/g, '-')
    .replace(/[·•]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7e]/g, '')
    .trim();
}

export function wrap(value, width) {
  const out = [];
  let line = '';
  for (let word of ascii(value).split(' ')) {
    while (word.length > width) { // a very long word is cut so nothing runs off the paper
      if (line) { out.push(line); line = ''; }
      out.push(word.slice(0, width));
      word = word.slice(width);
    }
    if (!word) continue;
    if (!line) line = word;
    else if (line.length + 1 + word.length <= width) line += ' ' + word;
    else { out.push(line); line = word; }
  }
  if (line) out.push(line);
  return out;
}

// Name on the left, amount on the right. A long name wraps; the amount stays on the last line.
export function columns(left, right, width) {
  const r = ascii(right);
  if (!r) return wrap(left, width);
  const lines = wrap(left, width);
  const last = lines.length ? lines.pop() : '';
  if (last.length + r.length < width) lines.push(last + ' '.repeat(width - last.length - r.length) + r);
  else {
    if (last) lines.push(last);
    lines.push(...(r.length > width ? wrap(r, width) : [' '.repeat(width - r.length) + r]));
  }
  return lines;
}

const TALL = 0x01; // double height, same width
const HUGE = 0x11; // double height and width

// root: the receipt element made by print.js. Returns [{ text, align: 0|1, bold, size }].
export function layout(root, width) {
  const out = [];
  const add = (texts, align = 0, bold = false, size = 0) => texts.forEach((text) => out.push({ text, align, bold, size }));
  const walk = (el) => {
    if (!el || el.nodeType !== 1) return;
    const has = (c) => el.classList.contains(c);
    const text = el.textContent || '';
    if (has('rc-cut')) { out.push({ cut: true }); return; }
    if (has('rc-hr')) { add(['-'.repeat(width)]); return; }
    if (has('rc-line')) {
      const [a, b] = el.children;
      const big = has('rc-big');
      add(columns(a ? a.textContent : '', b ? b.textContent : '', width), 0, big, big ? TALL : 0);
      return;
    }
    if (has('rc-shop')) { add(wrap(text, Math.floor(width / 2)), 1, true, HUGE); return; }
    if (has('rc-huge')) { add(wrap(text, Math.floor(width / 2)), 1, true, HUGE); return; }
    if (has('rc-item')) { add(wrap(text, width), 0, true, TALL); return; }
    if (has('rc-void')) { add(wrap(text, width), 1, true, TALL); return; }
    if (has('rc-title')) { add(wrap(text, width), 1, true); return; }
    if (has('rc-center') || has('rc-sub')) { add(wrap(text, width), 1); return; }
    if (has('rc-note')) { add(wrap(text, width - 2).map((t) => '  ' + t)); return; }
    for (const child of el.children) walk(child);
  };
  walk(root);
  return out;
}

export function encode(lines, { autoCut = false } = {}) {
  const bytes = [0x1b, 0x40]; // reset the printer
  const style = (align, bold, size) => bytes.push(0x1b, 0x61, align, 0x1b, 0x45, bold ? 1 : 0, 0x1d, 0x21, size);
  const finish = () => {
    style(0, false, 0);
    bytes.push(0x0a, 0x0a, 0x0a); // space to tear the paper
    if (autoCut) bytes.push(0x1d, 0x56, 0x42, 0x00);
  };
  for (const l of lines) {
    if (l.cut) { finish(); continue; }
    style(l.align, l.bold, l.size);
    for (let i = 0; i < l.text.length; i++) bytes.push(l.text.charCodeAt(i) & 0x7f);
    bytes.push(0x0a);
  }
  finish();
  return Uint8Array.from(bytes);
}
