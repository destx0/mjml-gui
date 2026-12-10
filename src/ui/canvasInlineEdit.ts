/**
 * Universal inline double-click editor for numeric/property pills displayed on
 * the canvas (padding labels, W × H size pills, spacer height readouts,
 * `<mah-row>` column widths & gaps).
 */
const CLS = 'mjie';

export const CANVAS_INLINE_EDIT_CSS = `
.${CLS}-input {
  position: fixed;
  z-index: 30;
  min-width: 44px;
  max-width: 112px;
  height: 22px;
  padding: 1px 6px;
  box-sizing: border-box;
  border: 1.5px solid var(--mj-accent, #0d99ff);
  border-radius: 4px;
  background: var(--mj-panel, #1e222a);
  color: var(--mj-text, #f3f4f6);
  font: 600 11px/16px var(--mj-font, system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  text-align: center;
  outline: none;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.36);
  transform: translate(-50%, -50%);
}
.${CLS}-input::selection {
  background: color-mix(in srgb, var(--mj-accent, #0d99ff) 45%, transparent);
}
`;

function ensureCss() {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjml-inline-edit]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjml-inline-edit', '');
  style.textContent = CANVAS_INLINE_EDIT_CSS;
  document.head.appendChild(style);
}

export interface ParsedInlineValue {
  raw: string;
  number: number | null;
  unit: string;
  keyword: string | null;
  formatted: string;
}

export interface InlineEditOptions {
  /** Element to anchor the floating input over. */
  anchor: HTMLElement;
  /** Initial string shown in the input (e.g. "20", "50%", "hug"). */
  value: string;
  /** Default unit appended to bare numbers (e.g. "px" or "%"). */
  defaultUnit?: string;
  /** Allowed units (defaults to ['px', '%']). */
  allowedUnits?: string[];
  /** Optional keyword values accepted verbatim (e.g. ['auto', 'hug', 'fill']). */
  keywords?: string[];
  min?: number;
  max?: number;
  ariaLabel?: string;
  onCommit: (parsed: ParsedInlineValue) => void;
  onCancel?: () => void;
}

export function parseInlineValue(
  rawInput: string,
  {
    defaultUnit = 'px',
    allowedUnits = ['px', '%'],
    keywords = [],
    min = 0,
    max = Infinity,
  }: Pick<InlineEditOptions, 'defaultUnit' | 'allowedUnits' | 'keywords' | 'min' | 'max'> = {},
): ParsedInlineValue | null {
  const raw = rawInput.trim();
  if (!raw) {
    return { raw: '', number: null, unit: '', keyword: '', formatted: '' };
  }
  const lower = raw.toLowerCase();
  if (keywords.includes(lower)) {
    return { raw, number: null, unit: '', keyword: lower, formatted: lower };
  }
  const m = /^(-?\d*\.?\d+)\s*([a-z%]*)$/i.exec(raw);
  if (!m) return null;
  const num = parseFloat(m[1]);
  if (!Number.isFinite(num)) return null;
  const unitRaw = m[2].toLowerCase();
  const unit = unitRaw && allowedUnits.includes(unitRaw) ? unitRaw : defaultUnit;
  const clamped = Math.min(max, Math.max(min, num));
  const rounded = unit === '%' ? Math.round(clamped * 100) / 100 : Math.round(clamped);
  return {
    raw,
    number: rounded,
    unit,
    keyword: null,
    formatted: `${rounded}${unit}`,
  };
}

let activeClose: ((commit: boolean) => void) | null = null;

/** Close any active inline canvas editor. */
export function closeCanvasInlineEdit(commit = false) {
  activeClose?.(commit);
}

/** True while an inline canvas value input is open. */
export function isCanvasInlineEditing(): boolean {
  return activeClose !== null;
}

export function openCanvasInlineEdit(opts: InlineEditOptions): HTMLInputElement {
  ensureCss();
  if (activeClose) activeClose(false);

  const { anchor, defaultUnit = 'px', allowedUnits = ['px', '%'], keywords = [], min = 0, max = Infinity } = opts;
  const rect = anchor.getBoundingClientRect();
  const input = document.createElement('input');
  input.type = 'text';
  input.className = `${CLS}-input`;
  input.value = opts.value;
  input.setAttribute('aria-label', opts.ariaLabel || 'Edit value');
  input.style.left = `${rect.left + rect.width / 2}px`;
  input.style.top = `${rect.top + rect.height / 2}px`;
  input.style.width = `${Math.max(48, Math.min(110, Math.round(rect.width) + 22))}px`;

  document.body.appendChild(input);
  let closed = false;

  const finish = (shouldCommit: boolean) => {
    if (closed) return;
    closed = true;
    if (activeClose === finish) activeClose = null;
    input.removeEventListener('keydown', onKeyDown);
    input.removeEventListener('blur', onBlur);
    input.remove();
    if (shouldCommit) {
      const parsed = parseInlineValue(input.value, { defaultUnit, allowedUnits, keywords, min, max });
      if (parsed) opts.onCommit(parsed);
      else opts.onCancel?.();
    } else {
      opts.onCancel?.();
    }
  };

  const onBlur = () => finish(true);

  const onKeyDown = (ev: KeyboardEvent) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') {
      ev.preventDefault();
      finish(true);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      finish(false);
    } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      const parsed = parseInlineValue(input.value, { defaultUnit, allowedUnits, keywords, min, max });
      if (parsed && parsed.number !== null) {
        ev.preventDefault();
        const step = ev.shiftKey ? 4 : 1;
        const dir = ev.key === 'ArrowUp' ? 1 : -1;
        const next = Math.min(max, Math.max(min, parsed.number + dir * step));
        input.value = `${next}${parsed.unit}`;
        input.select();
      }
    }
  };

  activeClose = finish;
  input.addEventListener('keydown', onKeyDown);
  input.addEventListener('blur', onBlur);
  // Stop pointer events from bubbling to canvas / handles underneath.
  input.addEventListener('pointerdown', (e) => e.stopPropagation());
  input.addEventListener('mousedown', (e) => e.stopPropagation());
  input.addEventListener('dblclick', (e) => e.stopPropagation());

  input.focus();
  input.select();
  return input;
}
