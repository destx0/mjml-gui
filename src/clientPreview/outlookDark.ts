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

import { darkened } from '../mah/color';

export { darkened };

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
