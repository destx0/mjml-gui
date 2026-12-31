/**
 * The words beside the icons of the bottom bar, in the editor and in Studio.
 * The same setting as the rails' (railLabels.ts). A part of the bar without
 * the room shows its icons alone, so nothing else in the bar is cut for them.
 */
export const BAR_LABEL = 'mj-bar-label';
/** Read to nobody: the button says its name itself. */
export const barLabel = (text: string) => `<span class="${BAR_LABEL}" aria-hidden="true">${text}</span>`;

export function barLabelsCss(on: boolean): string {
  // Over whatever the button's own styles say of the spans in it.
  if (!on) return `.${BAR_LABEL}, .mjf-status .mjml-dock-act-label { display: none !important; }`;
  return `
[data-tight] :is(.${BAR_LABEL}, .mjml-dock-act-label) { display: none !important; }
.${BAR_LABEL} { font-size: 11px; font-weight: 500; line-height: 1; white-space: nowrap; pointer-events: none; }
.mjf-status .mjml-dock-act-label { display: inline; font-size: 11px; }
html .mjf-status :is(.mjf-status-toggle, .mjf-status-bottom-toggle):has(> .${BAR_LABEL}) { display: inline-flex; align-items: center; justify-content: center; gap: 3px; width: auto; min-width: 24px; padding: 0 4px; }
`;
}

const SLIDE = '.mj-slide';
/** How far what is in it sticks out, px. */
function over(el: HTMLElement): number {
  if (!el.clientWidth) return 0;
  // The highlight sliding under a row of buttons is still where the choice was: only the buttons count.
  if (el.matches(SLIDE) || el.querySelector(SLIDE)) return Math.max(0, ...[...el.children].map((c) => c.getBoundingClientRect().right - el.getBoundingClientRect().right));
  return Math.max(0, el.scrollWidth - el.clientWidth);
}
/** How much of the bar is cut off right now, px. */
const cut = (bar: HTMLElement) => [...bar.querySelectorAll<HTMLElement>('*')].reduce((sum, el) => sum + over(el), 0);

/** Words in each part that has the room, the first in line first. */
export function fitBarLabels(bar: HTMLElement, parts: HTMLElement[]) {
  parts.forEach((p) => p.setAttribute('data-tight', ''));
  const least = cut(bar);
  parts.forEach((p) => {
    p.removeAttribute('data-tight');
    if (cut(bar) > least + 0.5) p.setAttribute('data-tight', '');
  });
}

/** Fits them now and whenever the bar or what is in it changes. */
export function keepBarLabelsFit(bar: HTMLElement, parts: HTMLElement[]): () => void {
  let frame = 0;
  const fit = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => bar.isConnected && fitBarLabels(bar, parts));
  };
  const seen = new MutationObserver(fit);
  seen.observe(bar, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'data-off'] });
  const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
  parts.forEach((p) => sized?.observe(p));
  // The setting, the spacing and the window.
  window.addEventListener('resize', fit);
  fit();
  return () => {
    cancelAnimationFrame(frame);
    seen.disconnect();
    sized?.disconnect();
    window.removeEventListener('resize', fit);
  };
}
