/**
 * Shared bits of the compatibility UI: styles, verdict badges, the client
 * chips ("breaks in Outlook / Gmail…") and the code view's filter popover.
 */
import { uiIcon } from '../icons';
import { KEY_FAMILIES, Tier, familyName, tierInfo } from './data';
import { CompatIssue, IssueGroup, countIssues, groupIssues } from './diagnose';
import { CompatLevel, compatSettings, onCompatSettings, setCompatSettings, toggleCompatFamily } from './settings';

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  className && (el.className = className);
  text !== undefined && (el.textContent = text);
  return el;
}

export const TIER_COLOR: Record<Tier, string> = {
  safe: 'var(--mj-success, #a7c080)',
  partial: 'var(--mj-accent, #83c092)',
  outlook: 'var(--mj-override, #e69875)',
  progressive: 'var(--mj-warn, #dbbc7f)',
  avoid: 'var(--mj-danger, #e67e80)',
  unknown: 'var(--mj-fg-3, #888)',
};

const CSS = `
.mjc-badge { display: inline-flex; align-items: center; height: 18px; padding: 0 7px; border-radius: 9px; font: 600 10.5px/1 var(--mj-font, sans-serif); white-space: nowrap;
  color: var(--mjc-c); background: color-mix(in srgb, var(--mjc-c) 16%, transparent); }
.mjc-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.mjc-chip { height: 24px; padding: 0 9px; border: 1px solid var(--mj-line-2, rgba(255,255,255,.12)); border-radius: 12px; background: none; color: var(--mj-fg-2);
  font: 500 11px/1 var(--mj-font, sans-serif); cursor: pointer; white-space: nowrap; }
.mjc-chip:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjc-chip.is-on { border-color: transparent; background: var(--mj-accent-soft, rgba(131,192,146,.18)); color: var(--mj-fg); }
.mjc-chip:focus-visible, .mjc-seg button:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.mjc-seg { display: inline-flex; padding: 2px; border-radius: 7px; background: var(--mj-bg-2); }
.mjc-seg button { height: 22px; padding: 0 9px; border: 0; border-radius: 5px; background: none; color: var(--mj-fg-2); font: 500 11px/1 var(--mj-font, sans-serif); cursor: pointer; }
.mjc-seg button.is-on { background: var(--mj-bg-3, var(--mj-hover)); color: var(--mj-fg); }
.mjc-pop { position: fixed; z-index: 1001; width: 340px; max-height: min(520px, 80vh); overflow: auto; padding: 10px; border-radius: 9px;
  background: var(--mj-bg, #232429); color: var(--mj-fg); font: 12px/17px var(--mj-font, sans-serif);
  box-shadow: 0 0 0 1px var(--mj-line-2, rgba(255,255,255,.1)), 0 12px 32px rgba(0,0,0,.35); }
.mjc-pop-label { margin: 0 0 5px; color: var(--mj-fg-3); font-size: 10.5px; font-weight: 600; }
.mjc-pop-row { margin: 0 0 10px; }
.mjc-pop-list { display: grid; gap: 1px; margin: 0 -4px 8px; }
.mjc-issue { display: grid; grid-template-columns: 14px 1fr auto; align-items: center; gap: 7px; min-height: 26px; padding: 2px 4px; border: 0; border-radius: 5px;
  background: none; color: var(--mj-fg-2); font: inherit; text-align: left; cursor: pointer; }
.mjc-issue:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjc-issue svg { width: 13px; height: 13px; }
.mjc-issue[data-sev="error"] svg { color: var(--mj-danger, #e67e80); }
.mjc-issue[data-sev="warning"] svg { color: var(--mj-warn, #dbbc7f); }
.mjc-issue[data-sev="hint"] svg { color: var(--mj-fg-3); }
.mjc-issue-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mjc-issue-count { color: var(--mj-fg-3); font-size: 11px; }
.mjc-pop-empty { padding: 4px 0 10px; color: var(--mj-fg-3); }
.mjc-link { display: inline-flex; align-items: center; gap: 6px; padding: 0; border: 0; background: none; color: var(--mj-accent); font: 500 12px var(--mj-font, sans-serif); cursor: pointer; }
.mjc-link svg { width: 14px; height: 14px; }
.mjc-count { display: inline-flex; align-items: center; gap: 4px; }
.mjc-count svg { width: 13px; height: 13px; }
.mjc-count[data-sev="error"] { color: var(--mj-danger, #e67e80); }
.mjc-count[data-sev="warning"] { color: var(--mj-warn, #dbbc7f); }
.mjc-count[data-sev="ok"] { color: var(--mj-fg-3); }
.mjml-dock-compat { display: inline-flex; align-items: center; gap: 8px; height: 20px; margin-left: 8px; padding: 0 6px; border: 0; border-radius: 4px; background: none;
  color: var(--mj-fg-3); font: inherit; cursor: pointer; }
.mjml-dock-compat:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjml-dock-compat[hidden] { display: none; }
`;

export function ensureCompatStyles() {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjml-compat]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjml-compat', '');
  style.textContent = CSS;
  document.head.appendChild(style);
}

export function tierBadge(tier: Tier, short = true) {
  const info = tierInfo(tier);
  const b = h('span', 'mjc-badge', short ? info.short : info.label);
  b.style.setProperty('--mjc-c', TIER_COLOR[tier]);
  b.title = info.description;
  return b;
}

/** Client family chips; `isOn` / `toggle` decide what they mean. */
export function familyChips(isOn: (fam: string) => boolean, toggle: (fam: string) => void, families = KEY_FAMILIES, prefix = '') {
  const wrap = h('div', 'mjc-chips');
  const paint = () => {
    wrap.textContent = '';
    families.forEach((fam) => {
      const chip = h('button', `mjc-chip${isOn(fam) ? ' is-on' : ''}`, `${prefix}${familyName(fam)}`);
      chip.type = 'button';
      chip.setAttribute('aria-pressed', String(isOn(fam)));
      chip.addEventListener('click', () => {
        toggle(fam);
        paint();
      });
      wrap.appendChild(chip);
    });
  };
  paint();
  return Object.assign(wrap, { repaint: paint });
}

export function segmented<T extends string>(options: [T, string, string?][], get: () => T, set: (v: T) => void) {
  const wrap = h('div', 'mjc-seg');
  const paint = () => {
    wrap.textContent = '';
    options.forEach(([value, label, title]) => {
      const b = h('button', get() === value ? 'is-on' : '', label);
      b.type = 'button';
      title && (b.title = title);
      b.setAttribute('aria-pressed', String(get() === value));
      b.addEventListener('click', () => {
        set(value);
        paint();
      });
      wrap.appendChild(b);
    });
  };
  paint();
  return wrap;
}

export const LEVELS: [CompatLevel, string, string][] = [
  ['all', 'All', 'Errors and warnings'],
  ['errors', 'Errors', 'Only what fails in most of your clients'],
  ['off', 'Off', 'Hide every email-support marker'],
];

/** "2 ✕ · 3 ⚠" for a status bar. */
export function issueCounts(issues: CompatIssue[], level = compatSettings().level) {
  const wrap = h('span', 'mjc-count');
  const { errors, warnings } = countIssues(issues);
  wrap.textContent = '';
  if (level === 'off') {
    wrap.dataset.sev = 'ok';
    wrap.innerHTML = `${uiIcon('mail')}<span>Email support off</span>`;
    return wrap;
  }
  const shownWarnings = level === 'all' ? warnings : 0;
  if (!errors && !shownWarnings) {
    wrap.dataset.sev = 'ok';
    wrap.innerHTML = `${uiIcon('check')}<span>Email support</span>`;
    return wrap;
  }
  wrap.dataset.sev = errors ? 'error' : 'warning';
  const parts = [errors ? `${errors} error${errors === 1 ? '' : 's'}` : '', shownWarnings ? `${shownWarnings} warning${shownWarnings === 1 ? '' : 's'}` : ''].filter(Boolean);
  wrap.innerHTML = `${uiIcon('alert')}<span></span>`;
  (wrap.lastChild as HTMLElement).textContent = parts.join(', ');
  return wrap;
}

export interface IssueListOptions {
  onPick: (group: IssueGroup) => void;
  /** Max rows (rest summarized). */
  limit?: number;
}

export function issueList(groups: IssueGroup[], { onPick, limit = 40 }: IssueListOptions) {
  const list = h('div', 'mjc-pop-list');
  groups.slice(0, limit).forEach((g) => {
    const row = h('button', 'mjc-issue');
    row.type = 'button';
    row.dataset.sev = g.severity;
    row.title = g.hits[0].message;
    row.innerHTML = uiIcon(g.severity === 'hint' ? 'info' : 'alert');
    row.append(h('span', 'mjc-issue-name', g.feature.title), h('span', 'mjc-issue-count', g.hits.length > 1 ? `×${g.hits.length}` : ''));
    row.addEventListener('click', () => onPick(g));
    list.appendChild(row);
  });
  groups.length > limit && list.appendChild(h('div', 'mjc-pop-empty', `+${groups.length - limit} more in the guide`));
  return list;
}

let closePop: (() => void) | null = null;

export interface CompatPopoverOptions {
  issues: () => CompatIssue[];
  /** Jump to a hit in the code. */
  reveal: (issue: CompatIssue) => void;
  openGuide: (slug?: string) => void;
}

/** The code view's "Email support" popover: clients, level, this file's issues. */
export function openCompatPopover(anchor: HTMLElement, opts: CompatPopoverOptions) {
  closePop?.();
  ensureCompatStyles();
  const pop = h('div', 'mjc-pop');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Email support');

  const clientsRow = h('div', 'mjc-pop-row');
  const clientsLabel = h('div', 'mjc-pop-label', 'Warn when it breaks in');
  clientsLabel.title = 'Verdicts and markers count only these inboxes. Pick just Outlook to see what breaks in Outlook.';
  clientsRow.append(
    clientsLabel,
    familyChips((fam) => compatSettings().families.includes(fam), toggleCompatFamily),
  );
  const levelRow = h('div', 'mjc-pop-row');
  levelRow.append(
    h('div', 'mjc-pop-label', 'Show'),
    segmented(LEVELS, () => compatSettings().level, (level) => setCompatSettings({ level })),
  );
  const listRow = h('div', 'mjc-pop-row');
  const paintList = () => {
    listRow.textContent = '';
    const groups = groupIssues(opts.issues().filter((i) => i.severity !== 'hint'));
    listRow.appendChild(h('div', 'mjc-pop-label', groups.length ? 'In this file' : 'In this file: nothing that breaks in these clients'));
    groups.length && listRow.appendChild(issueList(groups, { onPick: (g) => (close(), opts.reveal(g.hits[0])), limit: 12 }));
  };
  paintList();
  const guide = h('button', 'mjc-link');
  guide.type = 'button';
  guide.innerHTML = `${uiIcon('search')}<span>Email support guide</span>`;
  guide.addEventListener('click', () => (close(), opts.openGuide()));
  pop.append(clientsRow, levelRow, listRow, guide);
  document.body.appendChild(pop);

  const r = anchor.getBoundingClientRect();
  const w = 340;
  pop.style.top = `${Math.min(r.bottom + 6, globalThis.innerHeight - 120)}px`;
  pop.style.left = `${Math.max(8, Math.min(r.left, globalThis.innerWidth - w - 8))}px`;
  // Status-bar anchors: open upwards.
  if (r.top > globalThis.innerHeight / 2) {
    pop.style.top = '';
    pop.style.bottom = `${globalThis.innerHeight - r.top + 6}px`;
  }

  // Settings change → list re-computes once the caller re-diagnosed.
  const off = onCompatSettings(() => setTimeout(paintList, 0));
  const onDown = (e: Event) => !pop.contains(e.target as Node) && !anchor.contains(e.target as Node) && close();
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
  setTimeout(() => document.addEventListener('mousedown', onDown, true));
  document.addEventListener('keydown', onKey, true);
  function close() {
    off();
    document.removeEventListener('mousedown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    pop.remove();
    closePop = null;
  }
  closePop = close;
  return close;
}
