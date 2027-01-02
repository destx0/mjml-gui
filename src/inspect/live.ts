/** The elements on screen: what is tried on them, what the inbox made of them, and the frame around the one pointed at. */
import { INSPECT_MARK as MARK } from '../clientPreview/updateInPlace';
import { SIDES } from './edits';

type Styled = HTMLElement;

/** Shows `values` on `els` until called back; never written anywhere. */
export function tryOn(els: Element[], values: Record<string, string>): () => void {
  const kept = els.map((el) => [el as Styled, el.getAttribute('style')] as const);
  kept.forEach(([el]) => Object.entries(values).forEach(([name, value]) => el.style?.setProperty(name, value, 'important')));
  return () =>
    kept.forEach(([el, style]) => {
      // Chromium keeps an empty one of a style it hasn't written down yet.
      if (style === null) (el.setAttribute('style', ''), el.removeAttribute('style'));
      else el.setAttribute('style', style);
    });
}

const first = (fonts: string) => fonts.split(',')[0].replace(/["'\s]/g, '').toLowerCase();

/**
 * What the inbox shows instead of `value`; undefined: just that. The element
 * is given the value for an instant: if nothing changes, it had it.
 */
export function shownInstead(el: Element, name: string, value: string): string | undefined {
  const win = el.ownerDocument.defaultView;
  if (!win || !(el as Styled).style || !el.isConnected) return undefined;
  const style = win.getComputedStyle(el);
  const before = style.getPropertyValue(name);
  const back = tryOn([el], { transition: 'none', [name]: value });
  const with_ = style.getPropertyValue(name);
  back();
  // Of the fonts it is the first that counts.
  if (name === 'font-family' && first(before) === first(value)) return undefined;
  return before === with_ ? undefined : before;
}

export const computed = (el: Element, name: string): string => el.ownerDocument.defaultView?.getComputedStyle(el).getPropertyValue(name) || '';

export interface BoxNumbers {
  margin: number[];
  border: number[];
  padding: number[];
  width: number;
  height: number;
}
export function boxOf(el: Element): BoxNumbers | undefined {
  const s = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (!s) return undefined;
  const of = (make: (side: string) => string) => SIDES.map((side) => Math.round(parseFloat(s.getPropertyValue(make(side))) * 10) / 10 || 0);
  const [margin, border, padding] = [of((x) => `margin-${x}`), of((x) => `border-${x}-width`), of((x) => `padding-${x}`)];
  const r = el.getBoundingClientRect();
  const round = (n: number) => Math.round(n * 10) / 10;
  return { margin, border, padding, width: round(r.width - border[1] - border[3] - padding[1] - padding[3]), height: round(r.height - border[0] - border[2] - padding[0] - padding[2]) };
}

/** The frame around elements, in their own page: it scrolls with them. */
export function createHighlight() {
  let host: HTMLElement | null = null;
  const clear = () => {
    host?.remove();
    host = null;
  };
  return {
    clear,
    show(els: Element[], label = '') {
      clear();
      const seen = els.filter((el) => el.isConnected && el.getClientRects().length);
      const doc = seen[0]?.ownerDocument;
      const win = doc?.defaultView;
      if (!doc?.documentElement || !win) return;
      host = doc.createElement('div');
      host.setAttribute(MARK, '');
      host.style.cssText = 'all:initial;position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483647';
      const root = host.attachShadow({ mode: 'open' });
      const at = (() => {
        const r = doc.documentElement.getBoundingClientRect();
        return { x: r.left, y: r.top };
      })();
      const part = (css: string, text = '') => {
        const d = doc.createElement('div');
        d.style.cssText = `position:absolute;box-sizing:border-box;${css}`;
        d.textContent = text;
        root.append(d);
        return d;
      };
      seen.slice(0, 60).forEach((el, i) => {
        const r = el.getBoundingClientRect();
        const [x, y] = [r.left - at.x, r.top - at.y];
        const box = boxOf(el);
        const place = (l: number, t: number, w: number, h: number) => `left:${l}px;top:${t}px;width:${Math.max(0, w)}px;height:${Math.max(0, h)}px;`;
        if (box && seen.length === 1) {
          const [m, b, p] = [box.margin.map((n) => Math.max(0, n)), box.border, box.padding];
          part(`${place(x - m[3], y - m[0], r.width + m[1] + m[3], r.height + m[0] + m[2])}border:0 solid rgba(246,178,107,.45);border-width:${m.map((n) => `${n}px`).join(' ')}`);
          part(`${place(x + b[3], y + b[0], r.width - b[1] - b[3], r.height - b[0] - b[2])}border:0 solid rgba(147,196,125,.5);border-width:${p.map((n) => `${n}px`).join(' ')}`);
        }
        part(`${place(x, y, r.width, r.height)}outline:1.5px solid #4a90e2;outline-offset:-1px;background:rgba(111,168,220,.18)`);
        if (i || !label) return;
        const tip = part('white-space:nowrap;font:11px/18px ui-monospace,Menlo,Consolas,monospace;color:#fff;background:#23303b;border-radius:3px;padding:0 6px', `${label}  ${Math.round(r.width)} × ${Math.round(r.height)}`);
        const above = r.top > 22;
        tip.style.left = `${Math.max(-at.x, x)}px`;
        tip.style.top = `${above ? y - 20 : y + r.height + 2}px`;
      });
      doc.documentElement.append(host);
    },
  };
}
export type Highlight = ReturnType<typeof createHighlight>;

/** Every click in `win` picks what is under it, until called back. `hover`: null when the pointer leaves. */
export function pickIn(win: Window, on: { hover(el: Element | null): void; pick(el: Element): void; stop(): void }): () => void {
  const doc = win.document;
  const target = (e: Event) => {
    const t = e.composedPath()[0] as Node | undefined;
    return t?.nodeType === 1 ? (t as Element) : t?.parentElement || null;
  };
  let last: Element | null = null;
  const move = (e: Event) => {
    const el = target(e);
    if (el !== last) on.hover((last = el));
  };
  const leave = () => on.hover((last = null));
  const eat = (e: Event) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const click = (e: Event) => {
    eat(e);
    const el = target(e);
    if (el && (e as MouseEvent).button === 0) on.pick(el);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    eat(e);
    on.stop();
  };
  const cursor = doc.createElement('style');
  cursor.setAttribute(MARK, '');
  cursor.textContent = '*{cursor:crosshair!important}';
  doc.documentElement.append(cursor);
  const EATEN = ['mousedown', 'mouseup', 'dblclick', 'pointerup'] as const;
  win.addEventListener('pointermove', move, true);
  win.addEventListener('click', click, true);
  win.addEventListener('keydown', key, true);
  doc.documentElement.addEventListener('mouseleave', leave);
  EATEN.forEach((type) => win.addEventListener(type, eat, true));
  return () => {
    cursor.remove();
    win.removeEventListener('pointermove', move, true);
    win.removeEventListener('click', click, true);
    win.removeEventListener('keydown', key, true);
    doc.documentElement?.removeEventListener('mouseleave', leave);
    EATEN.forEach((type) => win.removeEventListener(type, eat, true));
  };
}
