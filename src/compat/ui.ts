/**
 * Shared bits of the "Can I email" UI: styles, verdict marks, and the code
 * view's popover (which inboxes to check, how loud, this file's issues).
 *
 * Visual language: quiet. Color only on a small dot (verdict or severity),
 * text carries the rest; no pills, no tinted boxes.
 */
import { uiIcon } from '../icons';
import { KEY_FAMILIES, Tier, familyName, tierInfo } from './data';
import { CompatIssue, IssueGroup, Severity, countIssues, groupIssues } from './diagnose';
import { CompatLevel, compatSettings, onCompatSettings, setCompatSettings, toggleCompatFamily } from './settings';

/** Product name of the feature (after caniemail.com, whose data it uses). */
export const COMPAT_NAME = 'Can I email';

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  className && (el.className = className);
  text !== undefined && (el.textContent = text);
  return el;
}

/** Three signal colors plus neutrals: fine, careful, breaks. */
export const TIER_COLOR: Record<Tier, string> = {
  safe: 'var(--mj-success, #a7c080)',
  partial: 'var(--mj-fg-3, #888)',
  outlook: 'var(--mj-warn, #dbbc7f)',
  progressive: 'var(--mj-warn, #dbbc7f)',
  avoid: 'var(--mj-danger, #e67e80)',
  unknown: 'var(--mj-line-2, #555)',
};
export const SEVERITY_COLOR: Record<Severity, string> = {
  error: 'var(--mj-danger, #e67e80)',
  warning: 'var(--mj-warn, #dbbc7f)',
  hint: 'var(--mj-fg-3, #888)',
};

const CSS = `
.mjc-dot { display: inline-block; width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--mjc-c); }
.mjc-tier { display: inline-flex; align-items: center; gap: 6px; color: var(--mj-fg-2); white-space: nowrap; }
.mjc-check { display: flex; flex-wrap: wrap; gap: 2px 14px; }
.mjc-check label { display: inline-flex; align-items: center; gap: 6px; height: 24px; color: var(--mj-fg-2); cursor: pointer; }
.mjc-check label:hover { color: var(--mj-fg); }
.mjc-check input { width: 13px; height: 13px; margin: 0; accent-color: var(--mj-accent); cursor: pointer; }
.mjc-seg { display: inline-flex; padding: 2px; border-radius: 7px; background: var(--mj-bg-2); }
.mjc-seg button { height: 22px; padding: 0 9px; border: 0; border-radius: 5px; background: none; color: var(--mj-fg-3); font: 500 11px/1 var(--mj-font, sans-serif); cursor: pointer; }
.mjc-seg button:hover { color: var(--mj-fg); }
.mjc-seg button.is-on { background: var(--mj-bg-3, var(--mj-hover)); color: var(--mj-fg); }
.mjc-seg button:focus-visible, .mjc-issue:focus-visible, .mjc-link:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.mjc-pop { position: fixed; z-index: 1001; width: 320px; max-height: min(520px, 80vh); overflow: auto; padding: 12px 12px 10px; border-radius: 10px;
  background: var(--mj-bg, #232429); color: var(--mj-fg); font: 12px/17px var(--mj-font, sans-serif);
  box-shadow: 0 0 0 1px var(--mj-line-2, rgba(255,255,255,.1)), 0 12px 32px rgba(0,0,0,.35); }
.mjc-pop-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 12px; }
.mjc-pop-title { font-weight: 600; }
.mjc-pop-label { margin: 0 0 4px; color: var(--mj-fg-3); font-size: 11px; }
.mjc-pop-row { margin: 0 0 12px; }
.mjc-list { display: grid; margin: 0 -6px; }
.mjc-issue { display: grid; grid-template-columns: 7px 1fr auto; align-items: center; gap: 9px; min-height: 26px; padding: 0 6px; border: 0; border-radius: 5px;
  background: none; color: var(--mj-fg-2); font: inherit; text-align: left; cursor: pointer; }
.mjc-issue:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjc-issue-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mjc-issue-count { color: var(--mj-fg-3); font-size: 11px; font-variant-numeric: tabular-nums; }
.mjc-muted { color: var(--mj-fg-3); }
.mjc-link { display: inline-flex; align-items: center; gap: 4px; padding: 0; border: 0; background: none; color: var(--mj-accent); font: 500 12px var(--mj-font, sans-serif); cursor: pointer; }
.mjc-link:hover { text-decoration: underline; text-underline-offset: 3px; }
.mjc-count { display: inline-flex; align-items: center; gap: 5px; line-height: 1; }
.mjc-count svg { width: 12px; height: 12px; flex: none; color: var(--mj-success, #a7c080); }
.mjml-dock-compat { display: inline-flex; align-items: center; flex: none; height: 18px; margin-left: 4px; padding: 0 6px; border: 0; border-radius: 4px; background: none;
  color: var(--mj-fg-3); font: inherit; font-size: 11px; line-height: 1; white-space: nowrap; cursor: pointer; }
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

export function dot(color: string) {
  const d = h('span', 'mjc-dot');
  d.style.setProperty('--mjc-c', color);
  d.setAttribute('aria-hidden', 'true');
  return d;
}

/** "● Avoid": the verdict as a dot and a word. */
export function tierMark(tier: Tier, long = false) {
  const info = tierInfo(tier);
  const m = h('span', 'mjc-tier');
  m.append(dot(TIER_COLOR[tier]), document.createTextNode(long ? info.label : info.short));
  m.title = info.description;
  return m;
}

/** Checkbox per key client: which inboxes the checks count. At least one stays on. */
export function clientChecks(families = KEY_FAMILIES) {
  const wrap = h('div', 'mjc-check');
  const paint = () => {
    wrap.textContent = '';
    const on = compatSettings().families;
    families.forEach((fam) => {
      const label = h('label');
      const box = h('input');
      box.type = 'checkbox';
      box.checked = on.includes(fam);
      box.disabled = box.checked && on.length === 1;
      box.addEventListener('change', () => toggleCompatFamily(fam));
      label.append(box, document.createTextNode(familyName(fam)));
      wrap.appendChild(label);
    });
  };
  paint();
  const off = onCompatSettings(paint);
  return Object.assign(wrap, { dispose: off });
}

export function segmented<T extends string>(options: [T, string, string?][], get: () => T, set: (v: T) => void, label?: string) {
  const wrap = h('div', 'mjc-seg');
  wrap.setAttribute('role', 'group');
  label && wrap.setAttribute('aria-label', label);
  const paint = () => {
    wrap.textContent = '';
    options.forEach(([value, text, title]) => {
      const b = h('button', get() === value ? 'is-on' : '', text);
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
  ['errors', 'Errors', 'Only what fails in most of your inboxes'],
  ['off', 'Off', 'Hide every marker'],
];

/** Compact status-bar summary: "Compat ✓", "Compat: off", or "● 2 err, 3 warn". */
export function issueCounts(issues: CompatIssue[], level = compatSettings().level) {
  const wrap = h('span', 'mjc-count');
  const { errors, warnings } = countIssues(issues);
  const shownWarnings = level === 'all' ? warnings : 0;
  if (level === 'off' || (!errors && !shownWarnings)) {
    wrap.append(document.createTextNode(level === 'off' ? 'Compat: off' : 'Compat'));
    level !== 'off' && wrap.insertAdjacentHTML('beforeend', uiIcon('check'));
    return wrap;
  }
  const parts =
    errors && shownWarnings
      ? [`${errors} err`, `${shownWarnings} warn`]
      : [errors ? `${errors} error${errors === 1 ? '' : 's'}` : '', shownWarnings ? `${shownWarnings} warning${shownWarnings === 1 ? '' : 's'}` : ''].filter(Boolean);
  wrap.append(dot(errors ? SEVERITY_COLOR.error : SEVERITY_COLOR.warning), document.createTextNode(parts.join(', ')));
  return wrap;
}

export interface IssueListOptions {
  onPick: (group: IssueGroup) => void;
  /** Max rows (rest summarized). */
  limit?: number;
}

/** One row per feature: severity dot, name, how often. */
export function issueList(groups: IssueGroup[], { onPick, limit = 40 }: IssueListOptions) {
  const list = h('div', 'mjc-list');
  groups.slice(0, limit).forEach((g) => {
    const row = h('button', 'mjc-issue');
    row.type = 'button';
    row.title = g.hits[0].message;
    row.append(dot(SEVERITY_COLOR[g.severity]), h('span', 'mjc-issue-name', g.feature.title), h('span', 'mjc-issue-count', g.hits.length > 1 ? `${g.hits.length}×` : ''));
    row.addEventListener('click', () => onPick(g));
    list.appendChild(row);
  });
  groups.length > limit && list.appendChild(h('div', 'mjc-issue mjc-muted', `${groups.length - limit} more in the guide`));
  return list;
}

let closePop: (() => void) | null = null;

export interface CompatPopoverOptions {
  issues: () => CompatIssue[];
  /** Jump to a hit in the code. */
  reveal: (issue: CompatIssue) => void;
  openGuide: (slug?: string) => void;
}

/** The code view's popover: level, which inboxes, this file's issues. */
export function openCompatPopover(anchor: HTMLElement, opts: CompatPopoverOptions) {
  closePop?.();
  ensureCompatStyles();
  const pop = h('div', 'mjc-pop');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', COMPAT_NAME);

  const top = h('div', 'mjc-pop-top');
  top.append(h('span', 'mjc-pop-title', COMPAT_NAME), segmented(LEVELS, () => compatSettings().level, (level) => setCompatSettings({ level }), 'Show'));
  const clients = clientChecks();
  const clientsRow = h('div', 'mjc-pop-row');
  const clientsLabel = h('div', 'mjc-pop-label', 'Check for');
  clientsLabel.title = 'Markers count only these inboxes. Leave just Outlook on to see what breaks in Outlook.';
  clientsRow.append(clientsLabel, clients);

  const listRow = h('div', 'mjc-pop-row');
  const paintList = () => {
    listRow.textContent = '';
    const groups = groupIssues(opts.issues().filter((i) => i.severity !== 'hint'));
    if (!groups.length) {
      listRow.appendChild(h('div', 'mjc-pop-label', 'Nothing in this file breaks in these inboxes.'));
      return;
    }
    listRow.append(h('div', 'mjc-pop-label', 'In this file'), issueList(groups, { onPick: (g) => (close(), opts.reveal(g.hits[0])), limit: 12 }));
  };
  paintList();
  const guide = h('button', 'mjc-link', 'Open the guide');
  guide.type = 'button';
  guide.addEventListener('click', () => (close(), opts.openGuide()));
  pop.append(top, clientsRow, listRow, guide);
  document.body.appendChild(pop);

  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth || 320;
  pop.style.left = `${Math.max(8, Math.min(r.right - w, globalThis.innerWidth - w - 8))}px`;
  // Status-bar anchors open upwards.
  if (r.top > globalThis.innerHeight / 2) pop.style.bottom = `${globalThis.innerHeight - r.top + 6}px`;
  else pop.style.top = `${r.bottom + 6}px`;

  // Settings change → the caller re-diagnoses; repaint after it.
  const off = onCompatSettings(() => setTimeout(paintList, 0));
  const onDown = (e: Event) => !pop.contains(e.target as Node) && !anchor.contains(e.target as Node) && close();
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (close(), anchor.focus());
  setTimeout(() => document.addEventListener('mousedown', onDown, true));
  document.addEventListener('keydown', onKey, true);
  function close() {
    off();
    clients.dispose();
    document.removeEventListener('mousedown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    pop.remove();
    closePop = null;
  }
  closePop = close;
  return close;
}
