/**
 * Small drawings of the built-in elements for the Elements panel: what each
 * one looks like in an email, on one 34×24 sheet. `currentColor` and the
 * accent, so they follow the theme.
 */
const box = (x: number, y: number, w: number, h: number, opacity = 0.42, r = 1.5) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="currentColor" fill-opacity="${opacity}" stroke="none"/>`;
const accent = (x: number, y: number, w: number, h: number, r = 1.5) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="var(--mj-accent)" stroke="none"/>`;
/** Lines of text: x, y, width. */
const lines = (...list: [number, number, number, number?][]) => list.map(([x, y, w, o]) => box(x, y, w, 2.2, o ?? 0.42, 1.1)).join('');
const word = (text: string, x: number, y: number, size: number, weight = 700) =>
  `<text x="${x}" y="${y}" font-family="var(--mj-font, sans-serif)" font-size="${size}" font-weight="${weight}" fill="currentColor" stroke="none">${text}</text>`;
const dots = (xs: number[], y: number, r: number) => xs.map((x) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" fill-opacity=".42" stroke="none"/>`).join('');

/** Columns in their real proportions. */
function columns(...parts: number[]): string {
  const gap = 2;
  const room = 30 - gap * (parts.length - 1);
  const total = parts.reduce((a, b) => a + b);
  let x = 2;
  return parts
    .map((p) => {
      const w = Math.round((room * p * 10) / total) / 10;
      const out = box(x, 4, w, 16);
      x += w + gap;
      return out;
    })
    .join('');
}

const SHEETS: Record<string, string> = {
  h2: word('Aa', 7, 18, 16),
  p: lines([4, 5, 26], [4, 10.9, 26], [4, 16.8, 17]),
  btn: accent(3, 6, 28, 12, 4) + '<rect x="11" y="10.9" width="12" height="2.2" rx="1.1" fill="var(--mj-accent-fg)" stroke="none"/>',
  img: box(4, 2.5, 26, 19, 0.2, 2) + '<circle cx="11" cy="8.5" r="2" fill="currentColor" stroke="none"/><path d="M6 19l7-7 4.5 4.5 3.5-3.5 7 6z" fill="currentColor" stroke="none"/>',
  list: [5, 11, 17].map((y, i) => `<circle cx="6" cy="${y + 1}" r="1.5" fill="var(--mj-accent)" stroke="none"/>` + lines([11, y, [19, 15, 17][i]])).join(''),
  quote: word('“', 3, 25, 28) + lines([17, 6, 13], [17, 11, 13], [17, 16, 8]),
  table: box(4, 3, 26, 5, 0.5, 1) + [9.5, 15.5].map((y) => box(4, y, 12.3, 4.5, 0.22, 0.5) + box(17.7, y, 12.3, 4.5, 0.22, 0.5)).join(''),
  hr: '<path d="M3 12h28"/>' + lines([9, 4, 16, 0.2], [9, 18, 16, 0.2]),
  menu: lines([2, 11, 8], [13, 11, 8], [24, 11, 8]),
  social: dots([7, 17, 27], 12, 4),
  video: box(3, 3, 28, 18, 0.25, 2) + '<path d="M14 8l8 4-8 4z" fill="var(--mj-accent)" stroke="none"/>',
  spacer: '<path d="M7 3h20M7 21h20M17 7v10M14.5 9L17 6.5 19.5 9M14.5 15l2.5 2.5 2.5-2.5"/>',
  section: box(1, 5, 32, 14, 0.3, 0) + lines([10, 11, 14, 0.7]),
  box: '<rect x="5" y="3.5" width="24" height="17" rx="3.5" fill="currentColor" fill-opacity=".15"/>' + lines([10, 11, 14, 0.6]),
  grid: [0, 1, 2].map((i) => [0, 1].map((j) => box(4 + i * 9.2, 3 + j * 9.5, 7.6, 8)).join('')).join(''),
  'row-icon': '<circle cx="8" cy="12" r="5" fill="var(--mj-accent)" stroke="none"/>' + lines([17, 8, 14], [17, 13.5, 10]),
  'bg-box': box(3, 2, 28, 20, 0.22, 2) + '<path d="M4 21l9-9 6 6 4-4 7 7z" fill="currentColor" fill-opacity=".25" stroke="none"/>' + box(9, 7, 16, 3, 0.95),
  'row-2': columns(1, 1),
  'row-3': columns(1, 1, 1),
  'row-4': columns(1, 1, 1, 1),
  'row-1-2': columns(1, 2),
  'row-2-1': columns(2, 1),
  if: word('#if', 5, 17, 14, 500),
  'if-else': word('#else', 1, 16.5, 11.5, 500),
  foreach: '<path d="M8 9a4 4 0 0 1 4-4h12M21 2l3 3-3 3M26 15a4 4 0 0 1-4 4H10M13 22l-3-3 3-3"/>',
  set: word('$ =', 4, 17, 14, 500),
  raw: '<path d="M11 7l-5 5 5 5M23 7l5 5-5 5M19 5l-4 14"/>',
  // The groups of the shelf.
  sections: box(4, 2, 26, 5, 0.7) + box(4, 8.5, 26, 7, 0.35) + box(4, 17, 26, 5, 0.7),
  cards: '<rect x="4" y="3.5" width="26" height="17" rx="3"/><circle cx="10.5" cy="9.5" r="2.4" fill="currentColor" stroke="none"/>' + lines([16, 8.5, 10], [9, 15, 17]),
  parts: '<path d="M17 12V3.5A8.5 8.5 0 1 0 25.5 12z"/><path d="M21 8.5V2.8a7 7 0 0 1 5.7 5.7z" fill="currentColor"/>',
  library: '<path d="M8 4v16M13 4v16"/><path d="M18.5 5l4 15"/>',
  ready: '<path d="M17 3l2.4 6.6L26 12l-6.6 2.4L17 21l-2.4-6.6L8 12l6.6-2.4z"/>',
};

/** The drawing of a built-in element (by its block's short id), or ''. */
export function specimen(id: string): string {
  const sheet = SHEETS[id];
  return sheet
    ? `<svg viewBox="0 0 34 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${sheet}</svg>`
    : '';
}
