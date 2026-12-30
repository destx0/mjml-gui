/** What the inbox previews share outside their views: the line about a draw, the captured checks, and the CSS of the sheets (Studio draws on them too). */
import type { Findings } from './draw';
import { type CapturedCheck, loadModels } from './models';
import { spaced } from '../ui/spacing/scale';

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

export interface StatusLine {
  level: 'busy' | 'ok' | 'warn' | 'error';
  text: string;
  title: string;
}

/** One line about a draw: drawing, how many changes, or why it failed. */
export function statusOf(status: 'loading' | 'drawing' | 'done' | 'error', findings: Findings | null, error: string | null): StatusLine {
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

const CSS = `
.mjcp-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 26px; min-width: 26px; padding: 0 6px;
  border: 0; border-radius: var(--ds-r-ctl); background: none; color: var(--mj-fg-2); font: 500 12px/1 var(--mj-font-ui, sans-serif); cursor: pointer;
}
.mjcp-btn:not(.mjcp-btn-text):hover { background: var(--ds-row-hover); color: var(--mj-fg); }
.mjcp-btn svg { width: 15px; height: 15px; }
.mjcp-btn-text { padding: 0 9px 0 7px; }
.mjcp-sheet { position: relative; margin: 0 auto; min-height: 120px; background: #fff; box-shadow: var(--mj-frame-shadow); }
.mjcp-layer { position: absolute; top: 0; left: 0; transform-origin: 0 0; }
.mjcp-layer.is-pending { visibility: hidden; pointer-events: none; }
.mjcp-layer iframe { display: block; border: 0; background: #fff; }
.mjcp-layer iframe[data-baseline] { position: absolute; top: 0; left: 0; visibility: hidden; }
.mjcp-img { display: block; height: auto; background: #fff; }
.mjcp-dot { width: 7px; height: 7px; flex: none; border-radius: var(--ds-round); background: var(--mj-fg-3); cursor: help; }
.mjcp-dot.is-on { background: var(--mj-success, #a7c080); }
.mjcp-notice { display: flex; align-items: center; gap: 8px; max-width: 520px; margin: 0 auto 14px; padding: 8px 8px 8px 12px; border-radius: var(--ds-r-pop); background: var(--mj-bg-2); color: var(--mj-fg-2); cursor: help; }
.mjcp-notice svg { width: 14px; height: 14px; flex: none; color: var(--mj-warn, #dbbc7f); }
.mjcp-notice span { flex: 1; }
.mjcp-notice .mjcp-btn { cursor: pointer; text-decoration: none; }
`;

export function ensureClientPreviewStyles() {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjcp]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjcp', '');
  style.textContent = spaced(CSS);
  document.head.appendChild(style);
}
