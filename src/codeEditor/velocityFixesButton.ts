/**
 * "Fix 5" in Studio's status bar: how many Velocity mistakes have one clear
 * fix (velocityFixes.ts). A click lists them, each as it is and as it would
 * be. Nothing changes until "Fix all", or "Fix" on one of them.
 */
import { spaced } from '../ui/spacing/scale';
import { ensureProblemStyles } from './problemsList';
import { VelocityFix, velocityFixes } from './velocityFixes';

export interface VelocityFixesOptions {
  /** The code as it is now. */
  source: () => string;
  /** Puts these in, as one undo step. */
  apply: (fixes: VelocityFix[]) => void;
  reveal: (fix: VelocityFix) => void;
  focusCode: () => void;
  /** Runs before the list opens: brings the code into sight. */
  before?: () => void;
  say: (message: string) => void;
}

const P = 'mjml-probs';
const F = 'mjml-vfix';

const CSS = `
.${F}-btn { display: inline-flex; align-items: center; padding: 2px 6px; border: 0; border-radius: var(--ds-r-in); background: none; color: var(--mj-accent-2); font: inherit; font-variant-numeric: tabular-nums; white-space: nowrap; cursor: pointer; }
.${F}-btn:hover { background: var(--ds-row-hover); }
.${F}-btn[hidden] { display: none; }
.${F}-slot { display: inline-flex; align-items: center; }
.${F}-list .${P}-row { grid-template-columns: 1fr auto; }
.${F}-list .${P}-row::before { content: none; }
.${F}-code { display: block; font: 12px/18px var(--mj-mono, ui-monospace, monospace); white-space: pre-wrap; overflow-wrap: anywhere; color: var(--mj-fg); }
.${F}-code mark { border-radius: min(2px, var(--ds-r-in)); color: inherit; }
.${F}-was mark { background: color-mix(in srgb, var(--mj-danger, #e67e80) 30%, transparent); }
.${F}-now mark { background: color-mix(in srgb, var(--mj-success, #a7c080) 32%, transparent); }
.${F}-foot { display: flex; align-items: center; gap: 8px; padding: 8px 12px 10px; }
.${F}-all { height: var(--ds-ctl); padding: 0 12px; border: 0; border-radius: var(--ds-r-ctl); background: var(--mj-accent); color: var(--mj-accent-fg); font: 600 12px var(--mj-font-ui, sans-serif); cursor: pointer; }
.${F}-all:hover { filter: brightness(1.06); }
`;

function ensureStyles() {
  ensureProblemStyles();
  if (document.head.querySelector('style[data-mjml-vfix]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjml-vfix', '');
  style.textContent = spaced(CSS);
  document.head.appendChild(style);
}

const h = (tag: string, cls: string, text?: string) => {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const mistakes = (n: number) => `${n} Velocity mistake${n === 1 ? '' : 's'}`;

/** The part of each that differs from the other, as offsets. */
export function changedPart(was: string, now: string): { from: number; wasTo: number; nowTo: number } {
  let from = 0;
  while (from < was.length && from < now.length && was[from] === now[from]) from++;
  let back = 0;
  while (back < was.length - from && back < now.length - from && was[was.length - 1 - back] === now[now.length - 1 - back]) back++;
  return { from, wasTo: was.length - back, nowTo: now.length - back };
}

function line(cls: string, text: string, from: number, to: number) {
  const el = h('span', `${F}-code ${cls}`);
  el.append(text.slice(0, from), h('mark', '', text.slice(from, to)), text.slice(to));
  return el;
}

export function createVelocityFixesButton(opts: VelocityFixesOptions) {
  ensureStyles();
  const el = h('button', `${F}-btn`) as HTMLButtonElement;
  el.type = 'button';
  el.hidden = true;
  let close: (() => void) | null = null;
  let repaint: (() => void) | null = null;

  const paint = (on: boolean) => {
    const n = on ? velocityFixes(opts.source()).length : 0;
    el.hidden = !n;
    el.textContent = `Fix ${n}`;
    el.title = `${mistakes(n)} with a clear fix. Click to see the changes first.`;
    if (!on) close?.();
    else repaint?.();
  };

  const open = () => {
    opts.before?.();
    const pop = h('div', P);
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Velocity fixes');
    const top = h('div', `${P}-top`);
    const title = h('span', `${P}-title`);
    top.append(title);
    const list = h('div', `${P}-list ${F}-list`);
    const foot = h('div', `${F}-foot`);
    const all = h('button', `${F}-all`) as HTMLButtonElement;
    all.type = 'button';
    foot.append(all);
    pop.append(top, list, foot);

    const apply = (pick: (fixes: VelocityFix[]) => VelocityFix[]) => {
      const fixes = pick(velocityFixes(opts.source()));
      if (!fixes.length) return;
      opts.apply(fixes);
      opts.say(`${mistakes(fixes.length)} fixed (Ctrl+Z undoes it)`);
    };
    all.onclick = () => {
      apply((fixes) => fixes);
      close?.();
      opts.focusCode();
    };
    repaint = () => {
      const src = opts.source();
      const fixes = velocityFixes(src);
      if (!fixes.length) return close?.();
      title.textContent = mistakes(fixes.length);
      all.textContent = fixes.length === 1 ? 'Fix it' : `Fix all ${fixes.length}`;
      let at = 0;
      let row = 1;
      list.replaceChildren(
        ...fixes.map((f) => {
          for (; at < f.start; at++) if (src.charCodeAt(at) === 10) row++;
          const item = h('div', `${P}-row`);
          item.title = f.message;
          const was = src.slice(f.start, f.end);
          const part = changedPart(was, f.text);
          const body = h('div', `${P}-msg`);
          body.append(line(`${F}-was`, was, part.from, part.wasTo), line(`${F}-now`, f.text, part.from, part.nowTo), h('span', `${P}-meta`, `Line ${row}`));
          const acts = h('div', `${P}-acts`);
          const one = h('button', `${P}-ign`, 'Fix') as HTMLButtonElement;
          one.type = 'button';
          one.title = 'Fix only this one';
          one.onclick = (e) => {
            e.stopPropagation();
            apply((now) => now.filter((x) => x.start === f.start && x.text === f.text));
          };
          acts.append(one);
          item.append(body, acts);
          item.onclick = () => opts.reveal(f);
          return item;
        }),
      );
    };

    const onDown = (e: Event) => !pop.contains(e.target as Node) && !el.contains(e.target as Node) && close?.();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      close?.();
      el.focus();
    };
    close = () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      pop.remove();
      close = repaint = null;
    };
    repaint();
    document.body.appendChild(pop);
    const r = el.getBoundingClientRect();
    const w = pop.offsetWidth || 400;
    pop.style.left = `${Math.max(8, Math.min(r.right - w, globalThis.innerWidth - w - 8))}px`;
    if (!r.width || r.top > globalThis.innerHeight / 2) pop.style.bottom = `${r.width ? globalThis.innerHeight - r.top + 6 : 40}px`;
    else pop.style.top = `${r.bottom + 6}px`;
    all.focus();
    setTimeout(() => close && document.addEventListener('mousedown', onDown, true));
    document.addEventListener('keydown', onKey, true);
  };

  /** Opens the list; again: closes it. */
  const toggle = () => {
    if (close) return close();
    if (velocityFixes(opts.source()).length) open();
    else opts.say('No Velocity mistakes with a clear fix');
  };
  el.onclick = toggle;
  return { el, paint, toggle, dispose: () => close?.() };
}
