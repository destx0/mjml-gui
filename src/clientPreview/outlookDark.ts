/**
 * Outlook.com and new Outlook in dark mode. No model has measured it, so this is a
 * simulation: every colour goes through the formula of Microsoft's own mail editor
 * (roosterjs, MIT: getDarkColor), which turns its lightness over and keeps its hue.
 *
 * As there, what was changed is marked: `data-ogsc` / `data-ogsb` on an element whose
 * style had a text or background colour, `data-ogac` / `data-ogab` where an attribute
 * had. An email's own rules for those win over the formula. Pictures, gradients and
 * borders with a colour of their own stay as they are.
 */

/** The lightness (L*) white turns into: #333333. */
const DARKEST = 21.247;

type Triple = [number, number, number];
const WHITE: Triple = [0.95047, 1, 1.08883];
const linear = (c: number) => (c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92);
const gamma = (c: number) => (c > 0.0031308 ? 1.055 * c ** (1 / 2.4) - 0.055 : 12.92 * c);

function labOf([r, g, b]: Triple): Triple {
  const [lr, lg, lb] = [r, g, b].map((c) => linear(c / 255));
  const xyz = [0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb, 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb, 0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb];
  const [x, y, z] = xyz.map((v, i) => v / WHITE[i]).map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
function rgbOf([l, a, b]: Triple): Triple {
  const y = (l + 16) / 116;
  const [x, yy, z] = [a / 500 + y, y, y - b / 200].map((v, i) => (v ** 3 > 0.008856 ? v ** 3 : (v - 16 / 116) / 7.787) * WHITE[i]);
  return [3.2404542 * x - 1.5371385 * yy - 0.4985314 * z, -0.969266 * x + 1.8760108 * yy + 0.041556 * z, 0.0556434 * x - 0.2040259 * yy + 1.0572252 * z].map((c) =>
    Math.round(Math.min(1, Math.max(0, gamma(c))) * 255),
  ) as Triple;
}

/** `color` (as computed: `rgb(…)`) in the dark; null: nothing to change. */
export function darkened(color: string): string | null {
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(color);
  if (!m || m[4] === '0') return null;
  const [l, a, b] = labOf([Number(m[1]), Number(m[2]), Number(m[3])]);
  const rgb = rgbOf([(100 - l) * ((100 - DARKEST) / 100) + DARKEST, a, b]);
  return m[4] === undefined ? `rgb(${rgb.join(', ')})` : `rgba(${rgb.join(', ')}, ${m[4]})`;
}

/** The email in `doc`, drawn light, as Outlook.com shows it in dark mode. */
export function darkenOutlook(doc: Document): void {
  const win = doc.defaultView;
  if (!win || !doc.body) return;
  const els = [doc.body, ...Array.from(doc.body.querySelectorAll<HTMLElement>('*'))].filter((el) => el.style && !el.closest('svg'));
  const read = () => els.map((el) => {
    const s = win.getComputedStyle(el);
    return [s.color, s.backgroundColor] as const;
  });
  const light = read();
  const page = win.getComputedStyle(doc.documentElement).backgroundColor;
  for (const el of els) {
    const { color, backgroundColor } = el.style;
    if (color || el === doc.body) el.setAttribute('data-ogsc', color);
    if (backgroundColor || el === doc.body) el.setAttribute('data-ogsb', backgroundColor);
    if (el.hasAttribute('color')) el.setAttribute('data-ogac', el.getAttribute('color')!);
    if (el.hasAttribute('bgcolor')) el.setAttribute('data-ogab', el.getAttribute('bgcolor')!);
  }
  // What the marks changed is the email's own choice for the dark: it stays.
  const own = read();
  els.forEach((el, i) => {
    const [color, back] = light[i];
    const ink = color === own[i][0] && darkened(color);
    const paper = back === own[i][1] && darkened(back);
    if (ink) el.style.setProperty('color', ink, 'important');
    if (paper) el.style.setProperty('background-color', paper, 'important');
  });
  doc.documentElement.style.setProperty('background-color', darkened(page) ?? darkened('rgb(255, 255, 255)')!, 'important');
}
