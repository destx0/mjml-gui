/**
 * Bookmarks ("pins") on lines of Studio's emails: Ctrl+Alt+B pins the
 * cursor's line, Ctrl+Alt+L / J go to the next / previous one, and the
 * Outline view lists them (this file's first, then the folder's other files).
 * A folder's pins are kept in its studio.json, each with its line's text so a
 * file changed elsewhere (VS Code) finds its pins again.
 */

export interface Pin {
  /** 1-based. */
  line: number;
  /** The line's text when pinned (trimmed, shortened): finds the line again after outside edits. */
  text: string;
}

const MAX_TEXT = 80;
export const pinText = (line: string) => line.trim().replace(/\s+/g, ' ').slice(0, MAX_TEXT);

/** Pins valid for these lines: one whose line no longer reads as pinned moves to the nearest line that does. */
export function reanchor(pins: Pin[], lines: string[]): Pin[] {
  const out: Pin[] = [];
  const seen = new Set<number>();
  for (const p of pins) {
    let line = Math.min(Math.max(1, p.line), lines.length || 1);
    if (p.text && pinText(lines[line - 1] ?? '') !== p.text) {
      let best = -1;
      for (let d = 1; d < lines.length && best < 0; d++) {
        if (line - d >= 1 && pinText(lines[line - d - 1]) === p.text) best = line - d;
        else if (line + d <= lines.length && pinText(lines[line + d - 1]) === p.text) best = line + d;
      }
      if (best > 0) line = best;
    }
    if (seen.has(line)) continue;
    seen.add(line);
    out.push({ line, text: pinText(lines[line - 1] ?? '') || p.text });
  }
  return out.sort((a, b) => a.line - b.line);
}

/** The pins with `line` pinned, or unpinned if it was. */
export function togglePin(pins: Pin[], line: number, text: string): Pin[] {
  if (pins.some((p) => p.line === line)) return pins.filter((p) => p.line !== line);
  return [...pins, { line, text: pinText(text) }].sort((a, b) => a.line - b.line);
}

/** The pin after (`dir` 1) or before (-1) `line`, round the end. */
export function stepPin(pins: Pin[], line: number, dir: 1 | -1): Pin | null {
  if (!pins.length) return null;
  const sorted = [...pins].sort((a, b) => a.line - b.line);
  if (dir > 0) return sorted.find((p) => p.line > line) ?? sorted[0];
  return [...sorted].reverse().find((p) => p.line < line) ?? sorted[sorted.length - 1];
}

/** Pins from studio.json (anything else dropped). */
export function parsePins(raw: unknown): Pin[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is { line: number; text?: unknown } => !!p && typeof p === 'object' && typeof (p as any).line === 'number' && isFinite((p as any).line))
    .map((p) => ({ line: Math.max(1, Math.floor(p.line)), text: typeof p.text === 'string' ? p.text.slice(0, MAX_TEXT) : '' }))
    .sort((a, b) => a.line - b.line);
}

export interface PinGroup {
  key: string;
  name: string;
  current: boolean;
  pins: Pin[];
}

export function createPinsList(opts: { cls: string; open: (key: string, pin: Pin) => void; remove: (key: string, pin: Pin) => void }) {
  const c = `${opts.cls}-pins`;
  const el = document.createElement('div');
  el.className = c;
  el.hidden = true;
  const head = document.createElement('div');
  head.className = `${c}-head`;
  head.textContent = 'Pins';
  head.title = 'Ctrl+Alt+B pins the cursor’s line · Ctrl+Alt+L / Ctrl+Alt+J: next / previous';
  const list = document.createElement('div');
  list.className = `${c}-list`;
  list.setAttribute('role', 'list');
  el.append(head, list);

  const paint = (groups: PinGroup[]) => {
    const shown = groups.filter((g) => g.pins.length);
    el.hidden = !shown.length;
    list.replaceChildren();
    for (const g of shown) {
      if (!g.current) {
        const f = document.createElement('div');
        f.className = `${c}-file`;
        f.textContent = g.name;
        f.title = g.key;
        list.append(f);
      }
      for (const p of g.pins) {
        const row = document.createElement('div');
        row.className = `${c}-row`;
        row.setAttribute('role', 'listitem');
        row.tabIndex = 0;
        row.title = `${g.current ? '' : `${g.name} · `}line ${p.line}`;
        const n = document.createElement('span');
        n.className = `${c}-line`;
        n.textContent = String(p.line);
        const t = document.createElement('span');
        t.className = `${c}-text`;
        t.textContent = p.text || '(empty line)';
        const x = document.createElement('button');
        x.type = 'button';
        x.className = `${c}-x`;
        x.textContent = '×';
        x.title = 'Remove this pin';
        x.addEventListener('click', (e) => {
          e.stopPropagation();
          opts.remove(g.key, p);
        });
        row.append(n, t, x);
        row.addEventListener('click', () => opts.open(g.key, p));
        row.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') opts.open(g.key, p);
          else if (e.key === 'Delete' || e.key === 'Backspace') opts.remove(g.key, p);
        });
        list.append(row);
      }
    }
  };
  return { el, paint };
}
