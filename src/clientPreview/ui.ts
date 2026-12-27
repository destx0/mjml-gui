/**
 * Shared pieces of the client previews: styles, the status line, the
 * findings list (Design panel and full screen) and the client list.
 */
import { uiIcon } from '../icons';
import { CLIENT_VARIANTS, ClientVariant } from './clients';
import { clientGroupIcon } from './clientIcons';
import { arrange, onEmulators, shownGroups } from './emulators';
import { Findings, missingLabel } from './draw';
import { CapturedCheck, loadModels } from './models';

/** Fits a client frame of `width` into `avail` px (never enlarges). */
export const fitScale = (width: number, avail: number) => (avail > 0 ? Math.min(1, avail / width) : 1);

/** The captured checks the models run on a whole email, for one client (cached per email). */
let checksCache: { html: string; all: CapturedCheck[] } | null = null;
export async function capturedChecks(html: string, client: string): Promise<CapturedCheck[]> {
  if (checksCache?.html !== html) {
    const { pkg } = await loadModels();
    let all: CapturedCheck[] = [];
    try {
      all = pkg.check({ html });
    } catch {
      all = [];
    }
    checksCache = { html, all };
  }
  return checksCache.all.filter((c) => c.clients.includes(client));
}

export type StatusLevel = 'busy' | 'ok' | 'warn' | 'error';

/** One line about a draw: drawing, how many changes, or why it failed. */
export function statusOf(status: 'loading' | 'drawing' | 'done' | 'error', findings: Findings | null, error: string | null): { level: StatusLevel; text: string; title: string } {
  if (status === 'loading') return { level: 'busy', text: 'Loading models…', title: 'Loading the inbox models (once per session)' };
  if (status === 'drawing' && !findings) return { level: 'busy', text: 'Drawing…', title: 'Drawing the email as the inbox shows it' };
  if (status === 'error' || !findings) return { level: 'error', text: "Couldn't draw", title: error || 'The preview failed' };
  const busy = status === 'drawing';
  const changes = findings.removed.reduce((n, r) => n + r.count, 0);
  const issues = findings.diagnostics.length;
  const missing = findings.missing.length;
  const parts = [changes ? `${changes} change${changes === 1 ? '' : 's'}` : 'No changes'];
  if (issues) parts.push(`${issues} finding${issues === 1 ? '' : 's'}`);
  if (missing) parts.push(`${missing} missing`);
  const approx = findings.approximate ? ' This inbox’s model is approximate for this email: small differences in spacing and line breaks are expected.' : '';
  return {
    level: busy ? 'busy' : issues || missing ? 'warn' : 'ok',
    text: busy ? `Redrawing… ${parts.join(' · ')}` : parts.join(' · '),
    title: `What the inbox removed or changed, and what the render found, are in the Design panel (nothing selected).${approx}`,
  };
}

const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Readable name for a model's change kind ("position (inline)" → "position (inline)"). */
const removedLabel = (what: string) => what.replace(/[-_]/g, ' ');

/** The findings of one draw, as compact lists (explanations in tooltips). */
export function findingsList(findings: Findings | null, checks: CapturedCheck[] = []): HTMLElement {
  ensureClientPreviewStyles();
  const box = document.createElement('div');
  box.className = 'mjcp-findings';
  if (!findings) return box;
  const group = (title: string, tip: string, rows: Array<{ icon: 'alert' | 'info' | 'minus' | 'check'; level: string; text: string; tip?: string; count?: number }>) => {
    if (!rows.length) return;
    const head = document.createElement('div');
    head.className = 'mjcp-f-head';
    head.title = tip;
    head.innerHTML = `<span>${esc(title)}</span><span class="mjcp-f-count">${rows.length}</span>`;
    const list = document.createElement('ul');
    list.className = 'mjcp-f-list';
    for (const row of rows) {
      const li = document.createElement('li');
      li.dataset.level = row.level;
      if (row.tip) li.title = row.tip;
      li.innerHTML = `${uiIcon(row.icon)}<span class="mjcp-f-text">${esc(row.text)}</span>${row.count && row.count > 1 ? `<span class="mjcp-f-n">×${row.count}</span>` : ''}`;
      list.appendChild(li);
    }
    box.append(head, list);
  };
  if (findings.error) {
    group('Preview failed', 'The inbox’s render failed; the email may not compile.', [{ icon: 'alert', level: 'error', text: findings.error }]);
    return box;
  }
  group(
    'Found in the render',
    'Problems the model found in what it drew: extra lines in Outlook, dark-mode contrast in Apple Mail, Gmail clipping.',
    findings.diagnostics.map((d) => ({ icon: d.severity === 'info' ? 'info' : 'alert', level: d.severity === 'info' ? 'info' : 'warn', text: d.message, tip: [d.fix && `Fix: ${d.fix}`, d.selector && `Element: ${d.selector}`].filter(Boolean).join('\n') || undefined })),
  );
  group(
    'Removed or changed',
    'What the inbox strips or rewrites in this email, by kind, as the model counts it.',
    findings.removed.map((r) => ({ icon: 'minus', level: 'info', text: removedLabel(r.what), count: r.count })),
  );
  group(
    'Checks',
    'Checks of the whole email, from captures of the real inbox.',
    checks.map((c) => ({ icon: c.severity === 'warning' ? 'alert' : 'info', level: c.severity === 'warning' ? 'warn' : 'info', text: c.message, tip: [c.fix && `Fix: ${c.fix}`, c.line && `Line ${c.line} of the compiled HTML`].filter(Boolean).join('\n') || undefined })),
  );
  group(
    'Missing',
    'What this preview could not load. The render may differ from the inbox there.',
    findings.missing.map((m) => ({ icon: 'alert', level: 'warn', text: missingLabel(m) })),
  );
  if (!box.childElementCount) {
    const ok = document.createElement('div');
    ok.className = 'mjcp-f-ok';
    ok.innerHTML = `${uiIcon('check')}<span>Drawn without changes</span>`;
    box.appendChild(ok);
  }
  return box;
}

/** What a list made by clientList() can be told. */
const lists = new WeakMap<HTMLElement, { mark: (id: string | null) => void; destroy: () => void }>();

/**
 * The clients: a brand icon each (a click shows that brand's first client),
 * then the clients of the brand in view as buttons (`data-id`). `keep`: a
 * brand was picked, there may be more to choose.
 */
export function clientList(opts: { className?: string; current?: string | null; onPick: (variant: ClientVariant, keep: boolean) => void }): HTMLElement {
  ensureClientPreviewStyles();
  const list = document.createElement('div');
  list.className = `mjcp-clients ${opts.className || ''}`;
  let current = opts.current ?? null;
  /** The brand in view when no client is shown. */
  let brand: string | null = null;
  const paint = () => {
    const shown = arrange(CLIENT_VARIANTS);
    const groups = shownGroups(CLIENT_VARIANTS);
    const own = shown.find((c) => c.id === current)?.group;
    const open = own || (brand && groups.includes(brand) ? brand : groups[0]);
    const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : null;
    list.innerHTML = '';
    const brands = document.createElement('div');
    brands.className = 'mjcp-brands';
    for (const group of groups) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mjcp-brand';
      btn.dataset.group = group;
      btn.setAttribute('role', 'menuitemradio');
      btn.setAttribute('aria-label', group);
      btn.setAttribute('aria-checked', String(group === own));
      btn.innerHTML = clientGroupIcon(group);
      btn.addEventListener('click', () => {
        const first = shown.find((c) => c.group === group);
        if (!first) return;
        brand = group;
        if (group !== own) opts.onPick(first, true);
      });
      brands.appendChild(btn);
    }
    list.appendChild(brands);
    for (const v of shown.filter((c) => c.group === open)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mjcp-client';
      btn.dataset.id = v.id;
      btn.setAttribute('role', 'menuitemradio');
      btn.setAttribute('aria-checked', String(v.id === current));
      btn.innerHTML = `${uiIcon(v.device === 'phone' ? 'mobile' : 'desktop')}<span class="mjcp-client-name">${esc(v.short)}</span>${v.dark ? `<span class="mjcp-client-dark" aria-label="Dark mode modeled">${uiIcon('moon')}</span>` : '<span></span>'}`;
      btn.addEventListener('click', () => opts.onPick(v, false));
      list.appendChild(btn);
    }
    if (focused) list.querySelector<HTMLElement>(focused.id ? `[data-id="${focused.id}"]` : `[data-group="${focused.group}"]`)?.focus();
  };
  paint();
  // Reordered or hidden in Settings: the open list follows.
  const off = onEmulators(paint);
  lists.set(list, {
    mark: (id) => {
      if (id === current) return;
      current = id;
      paint();
    },
    destroy: off,
  });
  return list;
}

/** Mark `id` as the current client in a list made by clientList(). */
export const markCurrent = (list: HTMLElement, id: string | null) => lists.get(list)?.mark(id);
/** The list is gone: it stops following Settings. */
export const destroyClientList = (list: HTMLElement) => lists.get(list)?.destroy();

const CSS = `
.mjcp-stage {
  position: absolute; inset: 0; z-index: 7; display: flex; flex-direction: column; container: mjcp / inline-size;
  background: var(--mj-canvas, #181d20); color: var(--mj-fg); font: 12px/1.3 var(--mj-font, sans-serif);
}
.mjcp-bar {
  display: flex; align-items: center; gap: 10px; flex: none; height: 38px; padding: 0 8px 0 14px;
  background: var(--mj-bg, #21272c); box-shadow: 0 1px 0 var(--mj-line, rgba(255,255,255,.06));
}
.mjcp-name { min-width: 0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mjcp-bar > .mjcp-btn, .mjcp-bar > .mjcp-engine { flex: none; }
.mjcp-meta { color: var(--mj-fg-3); font-variant-numeric: tabular-nums; white-space: nowrap; }
.mjcp-grow { flex: 1; }
.mjcp-status { display: inline-flex; align-items: center; gap: 6px; min-width: 0; color: var(--mj-fg-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: default; }
.mjcp-status span { overflow: hidden; text-overflow: ellipsis; }
.mjcp-status i { width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--mj-fg-3); }
.mjcp-status.is-ok i { background: var(--mj-success, #a7c080); }
.mjcp-status.is-warn i { background: var(--mj-warn, #dbbc7f); }
.mjcp-status.is-error i { background: var(--mj-danger, #e67e80); }
.mjcp-status.is-error { color: var(--mj-danger, #e67e80); }
.mjcp-status.is-busy i { background: var(--mj-accent); animation: mjcp-pulse 1s ease-in-out infinite; }
@keyframes mjcp-pulse { 50% { opacity: .3; } }
.mjcp-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 26px; min-width: 26px; padding: 0 6px;
  border: 0; border-radius: 6px; background: none; color: var(--mj-fg-2); font: 500 12px/1 var(--mj-font, sans-serif); cursor: pointer;
}
.mjcp-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjcp-btn:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.mjcp-btn[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.mjcp-btn svg { width: 15px; height: 15px; }
.mjcp-btn-text { padding: 0 9px 0 7px; background: var(--mj-bg-3, var(--mj-hover)); color: var(--mj-fg); }
/* A narrow canvas (a laptop with both panels open): the buttons keep their room. */
@container mjcp (max-width: 520px) {
  .mjcp-bar { gap: 6px; }
  .mjcp-bar > .mjcp-meta { display: none; }
  .mjcp-bar > .mjcp-btn-text { padding: 0 6px; }
  .mjcp-bar > .mjcp-btn-text span { display: none; }
}
.mjcp-scroll { position: relative; flex: 1; min-height: 0; overflow: auto; padding: 24px 16px 72px; }
.mjcp-sheet { position: relative; margin: 0 auto; min-height: 120px; background: #fff; box-shadow: var(--mj-frame-shadow, 0 4px 18px rgba(0,0,0,.3)); }
.mjcp-layer { position: absolute; top: 0; left: 0; transform-origin: 0 0; }
.mjcp-layer.is-pending { visibility: hidden; pointer-events: none; }
.mjcp-layer iframe { display: block; border: 0; background: #fff; }
.mjcp-layer iframe[data-baseline] { position: absolute; top: 0; left: 0; visibility: hidden; }
.mjcp-img { display: block; height: auto; background: #fff; }

.mjcp-engine { display: inline-flex; align-items: center; gap: 6px; }
.mjcp-engine[hidden] { display: none; }
.mjcp-engine .mjcp-seg { display: inline-flex; padding: 2px; border-radius: 7px; background: var(--mj-bg-2); }
.mjcp-engine .mjcp-seg button { height: 22px; padding: 0 9px; border: 0; border-radius: 5px; background: none; color: var(--mj-fg-3); font: 500 12px/1 var(--mj-font, sans-serif); cursor: pointer; }
.mjcp-engine .mjcp-seg button:hover { color: var(--mj-fg); }
.mjcp-engine .mjcp-seg button:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.mjcp-engine .mjcp-seg button[aria-checked="true"] { background: var(--mj-bg-3, var(--mj-hover)); color: var(--mj-fg); }
.mjcp-dot[hidden] { display: none; }
.mjcp-dot { width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--mj-fg-3); opacity: .6; cursor: help; }
.mjcp-dot.is-on { background: var(--mj-success, #a7c080); opacity: 1; }
.mjcp-engine .mjcp-btn[hidden] { display: none; }
.mjcp-notice { display: flex; align-items: center; gap: 8px; max-width: 520px; margin: 0 auto 14px; padding: 8px 8px 8px 12px; border-radius: 8px; background: var(--mj-bg-2); color: var(--mj-fg-2); cursor: help; }
.mjcp-notice svg { width: 14px; height: 14px; flex: none; color: var(--mj-warn, #dbbc7f); }
.mjcp-notice span { flex: 1; }
.mjcp-notice .mjcp-btn { cursor: pointer; text-decoration: none; }
.mjcp-side .mjcp-notice { margin: 0 0 10px; }

.mjcp-findings { display: flex; flex-direction: column; gap: 2px; font: 12px/1.35 var(--mj-font, sans-serif); color: var(--mj-fg); }
.mjcp-f-head { display: flex; align-items: center; justify-content: space-between; margin-top: 8px; padding: 0 2px 2px; color: var(--mj-fg-3); font-size: 12px; font-weight: 600; cursor: default; }
.mjcp-f-head:first-child { margin-top: 0; }
.mjcp-f-count { font-variant-numeric: tabular-nums; font-weight: 500; }
.mjcp-f-list { margin: 0; padding: 0; list-style: none; }
.mjcp-f-list li { display: flex; align-items: flex-start; gap: 7px; padding: 4px 4px; border-radius: 5px; color: var(--mj-fg-2); }
.mjcp-f-list li[title] { cursor: help; }
.mjcp-f-list li:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjcp-f-list svg { width: 13px; height: 13px; flex: none; margin-top: 1px; color: var(--mj-fg-3); }
.mjcp-f-list li[data-level="warn"] svg { color: var(--mj-warn, #dbbc7f); }
.mjcp-f-list li[data-level="error"] svg { color: var(--mj-danger, #e67e80); }
.mjcp-f-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.mjcp-f-n { flex: none; color: var(--mj-fg-3); font-variant-numeric: tabular-nums; }
.mjcp-f-ok { display: flex; align-items: center; gap: 7px; padding: 4px; color: var(--mj-fg-2); }
.mjcp-f-ok svg { width: 13px; height: 13px; color: var(--mj-success, #a7c080); }

.mjcp-clients { display: flex; flex-direction: column; gap: 1px; }
.mjcp-brands { --mj-brand-yahoo: #a37bff; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 2px; margin: 0 0 6px; padding: 2px; border-radius: 8px; background: var(--mj-bg-2); }
html[data-mjml-theme="light"] .mjcp-brands { --mj-brand-yahoo: #6001d2; }
.mjcp-brand { display: grid; place-items: center; height: 30px; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--mj-fg); cursor: pointer; }
.mjcp-brand .mjcp-client-icon { display: block; width: 18px; height: 18px; object-fit: contain; }
.mjcp-brand:hover { background: var(--mj-hover); }
.mjcp-brand:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -1px; }
.mjcp-brand[aria-checked="true"] { background: var(--mj-bg-3, var(--mj-hover)); box-shadow: 0 1px 2px rgba(0, 0, 0, .18); }
.mjcp-client {
  display: grid; grid-template-columns: 15px 1fr 13px; align-items: center; gap: 9px; width: 100%; padding: 6px 10px;
  border: 0; border-radius: 6px; background: none; color: var(--mj-fg-2); font: 12px/1 var(--mj-font, sans-serif); text-align: left; cursor: pointer;
}
.mjcp-client:hover, .mjcp-client:focus-visible { background: var(--mj-hover); color: var(--mj-fg); outline: none; }
.mjcp-client[aria-checked="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.mjcp-client svg { width: 14px; height: 14px; }
.mjcp-client-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mjcp-client-dark { display: inline-flex; opacity: .5; }
.mjcp-client-dark svg { width: 12px; height: 12px; }
@media (prefers-reduced-motion: reduce) { .mjcp-status.is-busy i { animation: none; } }
`;

export function ensureClientPreviewStyles() {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjcp]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjcp', '');
  style.textContent = CSS;
  document.head.appendChild(style);
}
