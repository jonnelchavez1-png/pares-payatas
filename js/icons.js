// Simple line icons (no emoji, no files to load). Drawn as inline SVG; colour follows the text colour.
const NS = 'http://www.w3.org/2000/svg';
const PATHS = {
  sell: ['M6 8h12l1 12H5L6 8z', 'M9 8a3 3 0 0 1 6 0'],
  foods: ['M3 12h18a9 9 0 0 1-18 0z', 'M9 8.5c0-1.4 1-1.4 1-2.8', 'M14 8.5c0-1.4 1-1.4 1-2.8'],
  ulam: ['M4 13h16a8 8 0 0 1-16 0z', 'M12 5c1.5 1.5 2 2.5 2 4', 'M9 8c-1-1-1-2 0-3'],
  rice: ['M3 13h18a9 9 0 0 1-18 0z', 'M7 10c0-2 2-3 5-3s5 1 5 3'],
  drink: ['M6 4h12l-1 16H7L6 4z', 'M8 9h8', 'M14 4l2-2'],
  goods: ['M4 9h16l-1 11H5L4 9z', 'M8 9l2-5h4l2 5'],
  other: ['M5 5h14v14H5z', 'M9 9h6', 'M9 13h6'],
  bell: ['M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7z', 'M10 20.5a2.2 2.2 0 0 0 4 0'],
  wifi: ['M3 9.5a13 13 0 0 1 18 0', 'M6.3 13a8.2 8.2 0 0 1 11.4 0', 'M9.6 16.4a3.6 3.6 0 0 1 4.8 0', 'M12 19.5v.3'],
  gear: ['M10.1 5.0 L10.7 2.5 L13.3 2.5 L13.9 5.0 L15.6 5.8 L17.8 4.3 L19.7 6.2 L18.2 8.4 L19.0 10.1 L21.5 10.7 L21.5 13.3 L19.0 13.9 L18.2 15.6 L19.7 17.8 L17.8 19.7 L15.6 18.2 L13.9 19.0 L13.3 21.5 L10.7 21.5 L10.1 19.0 L8.4 18.2 L6.2 19.7 L4.3 17.8 L5.8 15.6 L5.0 13.9 L2.5 13.3 L2.5 10.7 L5.0 10.1 L5.8 8.4 L4.3 6.2 L6.2 4.3 L8.4 5.8z', 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z'],
  report: ['M5 20v-7', 'M12 20V5', 'M19 20V10'],
  settings: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 4.5v5', 'M9 14.5v5'],
  calendar: ['M4 6h16v14H4z', 'M4 10.5h16', 'M8 3.5v4', 'M16 3.5v4'],
  chevron: ['M6 9l6 6 6-6'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4'],
  alert: ['M12 4l9 16H3L12 4z', 'M12 10v4', 'M12 17v.5'],
  print: ['M7 9V4h10v5', 'M7 17H4v-7h16v7h-3', 'M7 14h10v6H7z'],
  download: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'],
  cash: ['M3 7h18v10H3z', 'M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', 'M6.5 10.5v3', 'M17.5 10.5v3'],
  peso: ['M8 20V4h5a4.5 4.5 0 0 1 0 9H8', 'M5 7.5h14', 'M5 10.5h14'],
  utang: ['M6 3.5h12v17H6z', 'M9 8h6', 'M9 12h6', 'M9 16h3'],
  qr: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h2v2h-2z', 'M18 14h2', 'M14 18h2v2h4v-4'],
  trash: ['M5 7h14', 'M10 7V4.5h4V7', 'M7 7l1 13h8l1-13', 'M10.5 11v6', 'M13.5 11v6'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  chevronUp: ['M6 15l6-6 6 6'],
  wallet: ['M3 7h16a2 2 0 0 1 2 2v9H5a2 2 0 0 1-2-2V7z', 'M3 7l2-3h12', 'M16 13h2'],
  trend: ['M4 18l5-6 4 3 7-9', 'M15 6h5v5'],
  trenddown: ['M4 6l5 6 4-3 7 9', 'M15 18h5v-5'],
  flat: ['M4 12h16', 'M16 8l4 4-4 4'],
  clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3 2'],
  receipt: ['M6 3.5h12v17l-3-2-3 2-3-2-3 2v-17z', 'M9 8h6', 'M9 12h6'],
  basket: ['M4 10h16l-1.5 9h-13L4 10z', 'M8 10l3-5', 'M16 10l-3-5'],
  cart: ['M3 4h2.5l2 11h10l2-8H7', 'M9.5 19.5h.5', 'M16.5 19.5h.5'],
  flame: ['M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 2 1.5 2C10.5 8 11 5 12 3z'],
  bus: ['M5 5h14v12H5z', 'M5 11h14', 'M8 20v-3', 'M16 20v-3', 'M8 14h.5', 'M15.5 14h.5'],
  box: ['M4 8l8-4 8 4v9l-8 4-8-4V8z', 'M4 8l8 4 8-4', 'M12 12v9'],
  bolt: ['M13 3L5 13h6l-1 8 8-10h-6l1-8z'],
  edit: ['M4 20h4L19 9l-4-4L4 16v4z', 'M13.5 6.5l4 4'],
  lock: ['M6 11h12v9H6z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3', 'M12 15v2'],
  install: ['M7 3h10v18H7z', 'M12 7.5v6', 'M9.5 11.5l2.5 2.5 2.5-2.5', 'M11 18h2'],
  offline: ['M2 8.5a15 15 0 0 1 20 0', 'M5 12a10 10 0 0 1 14 0', 'M8.5 15.5a5 5 0 0 1 7 0', 'M12 19h.01', 'M4 4l16 16'],
  backup: ['M7 18a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17 8.6 4.7 4.7 0 0 1 17 18', 'M12 18v-7', 'M9.5 13l2.5-2.5 2.5 2.5'],
  help: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.9', 'M12 16.8h.01'],
  back: ['M15 5l-7 7 7 7'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  percent: ['M18 6L6 18', 'M7.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z', 'M16.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z'],
  tag: ['M4 4h8l8 8-8 8-8-8V4z', 'M8 8h.01'],
  bike: ['M6 18a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M18 18a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M6 15l4-7h5l3 7', 'M8.5 8H7'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4.5 20a7.5 7.5 0 0 1 15 0'],
  globe: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M3 12h18', 'M12 3c2.5 2.5 3.5 5.5 3.5 9S14.5 18.5 12 21c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3z'],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v5', 'M12 8h.01'],
  finger: ['M6 11a6 6 0 0 1 12 0c0 2 0 4-.5 6', 'M9 20c.8-2.5 1-5 1-8a2 2 0 0 1 4 0c0 3-.2 6-1.200 9', 'M5 17c.7-2 1-4 1-6', 'M4 7a9 9 0 0 1 16 0'],
  moon: ['M19 14.500A8 8 0 0 1 9.500 5a8 8 0 1 0 9.500 9.500z'],
  eye: ['M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z', 'M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
  plus: ['M12 5v14', 'M5 12h14'],
  gift: ['M4 11h16v9H4z', 'M3 7h18v4H3z', 'M12 7v13', 'M12 7C10 7 7.5 6 7.5 4.5S10 2.5 12 7c2-4.5 4.5-3.5 4.5-2S14 7 12 7z'],
  dots: ['M6 12h.01', 'M12 12h.01', 'M18 12h.01'],
  more: ['M12 4.2a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 1 0 0-2.2z', 'M12 10.9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 1 0 0-2.2z', 'M12 17.6a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 1 0 0-2.2z'],
  share: ['M12 3v12', 'M8 7l4-4 4 4', 'M5 12v8h14v-8'],
  filter: ['M4 6h16', 'M7 12h10', 'M10 18h4'],
};

export function icon(name, size = 24) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', 'icon');
  for (const d of PATHS[name] || []) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}
