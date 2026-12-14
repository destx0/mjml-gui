// Canvas viewport controls — inline in the app's bottom status bar (or, with
// no app shell, a floating dock at the bottom of the canvas desk):
//
//   [ ▯ | ▭ | ▭ ]  [ 600 px ▾ ]  [ ⊟ ]  │  [ ✉ Clients ▾ ]  [ ☾ ]  [ • VM ]
//    tier switch    width chip   ruler       client previews (Outlook, Gmail…), dark
//
// The highlighted tier always follows the canvas width, so a custom width
// (typed, picked from presets or dragged with the canvas grips) lights up
// the tier it falls into.
import type { Component, Editor } from 'grapesjs';
import { RequiredPluginOptions } from '.';
import { uiIcon } from './icons';
import { Tier, TIERS, tierForWidth, tierRange } from './responsive/breakpoints';
import { RESPONSIVE_PROP, evResponsiveUpdate, getOverrides } from './responsive/props';
import { createBreakpointEditor } from './responsive/ui';
import { getResponsive } from './responsive';
import {
  CANVAS_SCALE_PRESETS,
  evCanvasFit,
  getCanvasScale,
  getCanvasScaleMode,
  getCurrentCanvasWidth,
  getFitScale,
  setCanvasScale,
  setCustomWidth,
} from './canvasResize';
import { getTemplateLanguage } from './templating';
import { evVmVisibility, isVmHidden, setVmHidden } from './templating/component';
import { cmdClientPreview, evClientPreview, evClientFindings, getClientPreview, lastClientId, setClientPreview } from './clientPreview';
import { clientList, markCurrent } from './clientPreview/ui';
import { evDarkChange, getDarkSettings, isDarkPreview, setDarkPreview } from './darkMode';
import { isMahActive } from './mah/editor/state';
import { getMahOverrides } from './mah/editor/responsive';

const CLS = 'mjd';
const DOCK_PIN_KEY = 'mjml-dock-pinned';
const AUTO_HIDE_MS = 420;

/** `Element.toggleAttribute` (missing in older DOMs, e.g. the test jsdom). */
const toggleAttr = (node: Element, name: string, on: boolean) =>
  on ? node.setAttribute(name, '') : node.removeAttribute(name);

/** Width presets in the chip's menu. */
export const WIDTH_PRESETS: { width: number; key: string }[] = [
  { width: 320, key: 'smallPhone' },
  { width: 375, key: 'phone' },
  { width: 414, key: 'largePhone' },
  { width: 600, key: 'email' },
  { width: 768, key: 'tablet' },
  { width: 1024, key: 'laptop' },
  { width: 1280, key: 'desktop' },
];

const STYLES = `
.${CLS}-dock {
  position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); z-index: 8;
  max-width: calc(100% - 20px); padding: 0; border-radius: 999px;
  background: color-mix(in srgb, var(--mj-bg, #21272c) 88%, transparent);
  box-shadow: var(--mj-shadow, 0 8px 24px rgba(0, 0, 0, 0.4));
  backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
  opacity: 0.78;
  transition: bottom 0.18s cubic-bezier(.2,.8,.2,1), opacity 0.16s ease, border-radius 0.18s ease, padding 0.18s ease;
}
/* Invisible bottom hover cushion so drifting near the bottom edge wakes the dock. */
.${CLS}-dock::before {
  content: ''; position: absolute; inset: -10px -22px -12px -22px; z-index: -1;
}
.${CLS}-dock:hover, .${CLS}-dock.is-open { opacity: 1; }
.${CLS}-dock.is-open {
  bottom: 14px; padding: 4px; border-radius: 12px;
  background: color-mix(in srgb, var(--mj-bg, #21272c) 94%, transparent);
}
.${CLS}-dock:not(.is-open) > .${CLS} { display: none; }
.${CLS}-dock.is-open > .${CLS} { animation: ${CLS}-in 0.16s cubic-bezier(.2,.8,.2,1); }
.${CLS}-dock.is-open > .${CLS}-pill { display: none; }
@keyframes ${CLS}-in {
  from { opacity: 0; transform: translateY(3px) scale(0.98); }
  to { opacity: 1; transform: none; }
}
.${CLS}-pill {
  display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px;
  border: 0; border-radius: 999px; background: none; color: var(--mj-fg, #ddd);
  font: 600 11px/1 var(--mj-font, Helvetica, Arial, sans-serif); font-variant-numeric: tabular-nums;
  cursor: pointer; white-space: nowrap; user-select: none;
}
.${CLS}-pill:focus-visible { outline: 2px solid var(--mj-accent, #2f7fae); outline-offset: 2px; }
.${CLS}-pill-ico { display: inline-flex; color: var(--mj-fg-2, #9da9a0); }
.${CLS}-pill-ico svg { width: 13px; height: 13px; display: block; }
.${CLS}-pill-px { letter-spacing: 0.01em; }
.${CLS}-pill-unit { font-weight: 400; color: var(--mj-fg-3, #7a8478); margin-left: 1px; }
.${CLS}-pill-scale { font-weight: 500; color: var(--mj-fg-3, #7a8478); font-variant-numeric: tabular-nums; margin-left: 4px; }
.${CLS}-scale-input { width: 30px; }
.${CLS}-scale-chip[data-fit] .${CLS}-scale-input { color: var(--mj-fg-2, #9da9a0); }
.${CLS}-pop-scale { min-width: 170px; }
.${CLS}-pop-scale .${CLS}-preset { grid-template-columns: 16px 1fr auto; }
.${CLS}-pop-scale .${CLS}-preset svg { width: 14px; height: 14px; opacity: 0; }
.${CLS}-pop-scale .${CLS}-preset[aria-checked="true"] svg { opacity: 0.9; }
.${CLS}-pop-sep { height: 1px; margin: 4px 6px; background: var(--mj-line-2, rgba(255, 255, 255, 0.1)); }
.${CLS}-pill-lenses { display: inline-flex; align-items: center; gap: 4px; }
.${CLS}-pill-lenses:empty { display: none; }
.${CLS}-pill-badge {
  display: inline-flex; align-items: center; gap: 3px; padding: 2px 5px; border-radius: 999px;
  background: var(--mj-accent-soft, rgba(127, 187, 179, 0.18)); color: var(--mj-accent, #7fbbb3);
  font-size: 9.5px; font-weight: 600;
}
.${CLS}-pill-badge svg { width: 10px; height: 10px; display: block; }
.${CLS}-pin-btn { width: 26px; height: 28px; border-radius: 7px; opacity: 0.65; }
.${CLS}-pin-btn:hover { opacity: 1; }
.${CLS}-pin-btn[aria-pressed="true"] { opacity: 1; background: var(--mj-accent-soft, var(--mjd-thumb)); color: var(--mj-accent, #7fbbb3); }
.${CLS}, .${CLS}-pop {
  /* Popovers live in <body> (outside the dock): they need the tokens too. */
  --mjd-track: var(--mj-bg-2, rgba(0, 0, 0, 0.28));
  --mjd-line: transparent;
  --mjd-hover: var(--mj-hover, rgba(255, 255, 255, 0.07));
  --mjd-thumb: var(--mj-thumb, rgba(255, 255, 255, 0.13));
  --mjd-menu: var(--mj-bg, #232429);
  color: var(--mj-fg, #ddd);
  font-family: var(--mj-font, Helvetica, Arial, sans-serif);
}
.${CLS} {
  display: flex; align-items: center; gap: 4px;
  font-size: 11.5px; line-height: 1; user-select: none; white-space: nowrap;
}
.${CLS} button { font: inherit; color: inherit; }
.${CLS} svg { width: 15px; height: 15px; flex: none; }

/* Segmented tier switch */
.${CLS}-seg {
  position: relative; display: flex; padding: 2px; gap: 2px;
  background: var(--mjd-track); border-radius: 8px; box-shadow: inset 0 0 0 1px var(--mjd-line);
}
.${CLS}-thumb {
  position: absolute; top: 2px; bottom: 2px; left: 0; width: 0; border-radius: 6px;
  background: var(--mjd-thumb); box-shadow: 0 0 0 1px var(--mj-line, transparent), 0 1px 2px rgba(0, 0, 0, 0.12);
  transition: transform 0.22s cubic-bezier(.3,.7,.3,1), width 0.22s cubic-bezier(.3,.7,.3,1);
  pointer-events: none;
}
.${CLS}-thumb[data-instant] { transition: none; }
.${CLS}-tier {
  position: relative; z-index: 1; display: flex; align-items: center; justify-content: center; gap: 5px;
  width: 30px; height: 26px; padding: 0; border: 0; border-radius: 6px; background: none;
  cursor: pointer; color: var(--mj-fg-2); opacity: 0.78; transition: opacity 0.15s, background 0.15s, color 0.15s;
}
.${CLS}-tier:hover { opacity: 1; color: var(--mj-fg); }
.${CLS}-tier:not([aria-checked="true"]):hover { background: var(--mjd-hover); }
.${CLS}-tier[aria-checked="true"] { opacity: 1; color: var(--mj-fg); }
.${CLS}-tier:focus-visible, .${CLS}-chip:focus-within, .${CLS}-icon-btn:focus-visible {
  outline: 2px solid var(--mj-accent, #2f7fae); outline-offset: 1px;
}
.${CLS}-tier-name {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
.${CLS}-dot {
  position: absolute; top: 3px; right: 3px; width: 5px; height: 5px; border-radius: 50%;
  background: var(--mj-override, currentColor); display: none;
}
.${CLS}-tier[data-overridden] .${CLS}-dot { display: block; }

/* Width chip */
.${CLS}-chip {
  display: flex; align-items: center; height: 30px; padding: 0 2px 0 8px; gap: 4px;
  background: var(--mjd-track); border-radius: 8px; box-shadow: inset 0 0 0 1px var(--mjd-line);
}
.${CLS}-width {
  width: 38px; padding: 0; border: 0; outline: 0; background: none; color: inherit;
  font: inherit; font-weight: 600; font-variant-numeric: tabular-nums; text-align: right;
}
.${CLS}-unit { color: var(--mj-fg-3); font-size: 11px; margin-left: -2px; }
.${CLS}-sep { width: 1px; height: 16px; margin: 0 3px; background: var(--mj-line-2, rgba(255, 255, 255, 0.14)); flex: none; }
.${CLS}-icon-btn {
  display: flex; align-items: center; justify-content: center; width: 26px; height: 26px;
  border: 0; border-radius: 6px; background: none; color: var(--mj-fg-2); cursor: pointer;
  transition: color 0.15s, background 0.15s, opacity 0.15s;
}
.${CLS}-icon-btn:hover, .${CLS}-icon-btn[aria-expanded="true"] { color: var(--mj-fg); background: var(--mjd-hover); }
.${CLS}-bp-btn { width: 28px; height: 28px; border-radius: 7px; }
.${CLS}-vm-btn {
  width: auto; height: 28px; padding: 0 8px; gap: 5px; border-radius: 7px;
  font-size: 11px; font-weight: 600; letter-spacing: 0.01em;
}
.${CLS}-vm-btn[aria-pressed="true"] { color: var(--mj-fg); }
.${CLS}-toggle {
  width: auto; min-width: 28px; height: 28px; padding: 0 8px; gap: 5px; border-radius: 7px;
}
.${CLS}-toggle > span { font-size: 11px; font-weight: 500; }
.${CLS}-toggle[aria-pressed="true"] { background: var(--mj-accent-soft, var(--mjd-thumb)); color: var(--mj-accent, #7fbbb3); }
.${CLS}-vm-btn[aria-pressed="false"] { opacity: 0.55; }
.${CLS}-vm-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--mj-accent, #7fbbb3); flex: none; }
.${CLS}-vm-btn[aria-pressed="false"] .${CLS}-vm-dot { background: currentColor; opacity: 0.45; }

/* Popovers (presets menu, breakpoints) */
.${CLS}-pop {
  position: fixed; z-index: 1000; min-width: 220px; padding: 6px;
  background: #232429; background: var(--mjd-menu); color: var(--mj-fg, #ddd); border-radius: 10px;
  font-family: var(--mj-font, Helvetica, Arial, sans-serif); /* popovers sit outside the editor */
  font-size: 12px; line-height: 1; user-select: none; white-space: nowrap;
  box-shadow: var(--mj-shadow, 0 12px 32px rgba(0, 0, 0, 0.45));
  opacity: 0; transform: translateY(-4px); transition: opacity 0.14s, transform 0.14s;
}
.${CLS}-pop[data-above] { transform: translateY(4px); }
.${CLS}-pop[data-open] { opacity: 1; transform: none; }
.${CLS}-pop[hidden] { display: none; }
.${CLS}-pop-bp { width: 300px; padding: 0; }
.${CLS}-pop button { font: inherit; color: inherit; }
.${CLS}-pop svg { width: 16px; height: 16px; flex: none; }
.${CLS}-preset {
  display: grid; grid-template-columns: 18px 1fr auto; align-items: center; gap: 10px; width: 100%;
  padding: 8px 10px; border: 0; border-radius: 6px; background: none; cursor: pointer; text-align: left;
}
.${CLS}-preset:hover, .${CLS}-preset:focus-visible { background: var(--mjd-hover); outline: none; }
.${CLS}-preset[aria-current="true"] { background: var(--mjd-thumb); }
.${CLS}-preset-name { opacity: 0.9; }
.${CLS}-preset-px { font-variant-numeric: tabular-nums; opacity: 0.55; }
.${CLS}-preset svg { opacity: 0.7; }

/* Client previews menu */
.${CLS}-client-btn .${CLS}-client-label { max-width: 150px; overflow: hidden; text-overflow: ellipsis; }
.${CLS}-client-btn .${CLS}-client-caret { display: inline-flex; opacity: 0.6; margin-left: -2px; }
.${CLS}-client-btn .${CLS}-client-caret svg { width: 12px; height: 12px; }
.${CLS}-pop-clients { width: 236px; max-height: min(560px, calc(100vh - 24px)); overflow: auto; white-space: normal; }
.${CLS}-pop-clients .mjcp-clients { padding: 2px 0; }

/* Inline in the app's status bar: flat, text-like, always visible. */
.${CLS}-inline { gap: 2px; height: 100%; font-size: 11px; font-weight: 500; color: var(--mj-fg-2); }
.${CLS}-inline svg { width: 13px; height: 13px; }
.${CLS}-inline .${CLS}-seg { padding: 0; gap: 1px; background: none; box-shadow: none; }
.${CLS}-inline .${CLS}-thumb { top: 0; bottom: 0; border-radius: 5px; background: var(--mj-active); box-shadow: none; }
.${CLS}-inline .${CLS}-tier { width: 24px; height: 22px; border-radius: 5px; }
.${CLS}-inline .${CLS}-dot { top: 3px; right: 4px; width: 4px; height: 4px; }
.${CLS}-inline .${CLS}-chip { height: 22px; padding: 0 6px; gap: 0; border-radius: 5px; background: none; box-shadow: none; cursor: text; }
.${CLS}-inline .${CLS}-chip:hover, .${CLS}-inline .${CLS}-chip:focus-within { background: var(--mj-hover); }
.${CLS}-inline .${CLS}-chip:focus-within { outline: 0; box-shadow: inset 0 0 0 1px var(--mj-accent); }
.${CLS}-inline .${CLS}-width { width: auto; min-width: 2ch; field-sizing: content; text-align: left; font-weight: 500; color: var(--mj-fg); }
.${CLS}-inline .${CLS}-unit { margin: 0 0 0 1px; font-size: 11px; font-weight: 400; display: inline; }
/* A faint presets caret; the number itself is typed into. */
.${CLS}-inline .${CLS}-chip .${CLS}-icon-btn { width: 12px; height: 20px; margin: 0 -2px 0 2px; opacity: .4; background: none; }
.${CLS}-inline .${CLS}-chip:hover .${CLS}-icon-btn, .${CLS}-inline .${CLS}-chip:focus-within .${CLS}-icon-btn,
.${CLS}-inline .${CLS}-chip .${CLS}-icon-btn[aria-expanded="true"] { opacity: .85; }
.${CLS}-inline .${CLS}-scale-chip .${CLS}-unit { margin-left: 0; }
.${CLS}-inline .${CLS}-chip .${CLS}-icon-btn svg { width: 11px; height: 11px; }
.${CLS}-inline .${CLS}-scale-chip[data-fit] .${CLS}-scale-input, .${CLS}-inline .${CLS}-scale-chip[data-fit] .${CLS}-unit { color: var(--mj-fg-2); }
.${CLS}-inline .${CLS}-icon-btn, .${CLS}-inline .${CLS}-bp-btn { width: 24px; height: 22px; border-radius: 5px; }
.${CLS}-inline .${CLS}-toggle, .${CLS}-inline .${CLS}-vm-btn { width: auto; min-width: 24px; height: 22px; padding: 0 6px; border-radius: 5px; font-size: 11px; font-weight: 500; }
.${CLS}-inline .${CLS}-toggle > span { font-weight: 500; }
.${CLS}-inline .${CLS}-client-btn .${CLS}-client-caret { display: none; }
.${CLS}-lenses { flex: 1; min-width: 0; }
.${CLS}-lenses .${CLS}-client-btn { min-width: 0; }
.${CLS}-grow { flex: 1; }

/* Narrow windows: collapse the client label first, then width unit. */
@media (max-width: 980px) {
  .${CLS}-client-btn > .${CLS}-client-label, .${CLS}-client-btn > .${CLS}-client-caret { display: none; }
  .${CLS}-client-btn { padding: 0; width: 28px; }
}
@media (max-width: 780px) {
  .${CLS}-unit { display: none; }
  .${CLS}-chip { padding-left: 6px; }
}
@media (prefers-reduced-motion: reduce) {
  .${CLS}-dock, .${CLS}-dock.is-open > .${CLS}, .${CLS}-thumb, .${CLS}-tier, .${CLS}-pop, .${CLS} * { transition: none !important; animation: none !important; }
}
`;

const ensureStyles = () => {
  if (typeof document === 'undefined' || document.querySelector(`style[data-${CLS}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(`data-${CLS}`, '');
  style.textContent = STYLES;
  document.head.appendChild(style);
};

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, html = '') => {
  const node = document.createElement(tag);
  Object.keys(attrs).forEach((name) => node.setAttribute(name, attrs[name]));
  if (html) node.innerHTML = html;
  return node;
};

interface RenderState {
  tier: Tier;
  width: number | null;
  /** Canvas scale (1 = actual size). */
  scale: number;
  /** Scale chosen by hand (not Fit). */
  manual: boolean;
  /** The client previewed over the canvas (its name), or null. */
  client: string | null;
  dark: boolean;
}

const pct = (scale: number) => `${Math.round(scale * 100)}%`;

export interface DeviceBar {
  el: HTMLElement;
  render(): void;
  destroy(): void;
  /** Internal: true while presets or breakpoints popover is open. */
  hasOpenPopover?: () => boolean;
  /** Internal: snap sliding thumb without transition on expand. */
  snapThumb?: () => void;
  /** Internal: register callback notified after popovers close or render runs. */
  onChange?: (cb: { onRender?: (state: RenderState) => void; onPopoverClose?: () => void }) => void;
}

/** Build the device bar (not mounted). */
export function createDeviceBar(editor: Editor, opts: RequiredPluginOptions): DeviceBar {
  const ctrl = getResponsive(editor);
  const pfx = editor.getConfig().stylePrefix || 'gjs-';
  const t = (key: string, params?: Record<string, any>) =>
    editor.I18n.t(`grapesjs-mjml.deviceBar.${key}`, { params }) as string;
  const tierName = (tier: Tier) => editor.I18n.t(`grapesjs-mjml.responsive.tiers.${tier}`) as string;
  const resizeOpts = opts.canvasResize || {};
  ensureStyles();

  const root = h('div', { class: CLS });

  // --- Segmented tier switch ---
  const seg = h('div', { class: `${CLS}-seg`, role: 'radiogroup', 'aria-label': t('label') });
  const thumb = h('div', { class: `${CLS}-thumb`, 'data-instant': '' });
  seg.appendChild(thumb);
  const tierBtns = {} as Record<Tier, HTMLButtonElement>;
  TIERS.forEach((tier) => {
    const btn = h(
      'button',
      { type: 'button', role: 'radio', class: `${CLS}-tier`, 'data-tier': tier, 'aria-checked': 'false' },
      `${uiIcon(tier)}<span class="${CLS}-tier-name">${tierName(tier)}</span><i class="${CLS}-dot ${pfx}four-color"></i>`,
    ) as HTMLButtonElement;
    btn.addEventListener('click', () => ctrl.setTier(tier));
    tierBtns[tier] = btn;
    seg.appendChild(btn);
  });
  // Arrow keys move between tiers (radio group behaviour).
  seg.addEventListener('keydown', (ev) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[ev.key];
    if (!step) return;
    ev.preventDefault();
    const next = TIERS[(TIERS.indexOf(ctrl.getTier()) + step + TIERS.length) % TIERS.length];
    ctrl.setTier(next);
    tierBtns[next].focus();
  });

  // --- Width chip ---
  const chip = h('div', { class: `${CLS}-chip`, title: t('widthTitle') });
  const input = h('input', {
    class: `${CLS}-width`,
    type: 'text',
    inputmode: 'numeric',
    spellcheck: 'false',
    'aria-label': t('widthLabel'),
  }) as HTMLInputElement;
  const presetsBtn = h(
    'button',
    { type: 'button', class: `${CLS}-icon-btn`, title: t('presets'), 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
    uiIcon('chevron'),
  ) as HTMLButtonElement;
  chip.append(input, h('span', { class: `${CLS}-unit` }, 'px'), presetsBtn);

  // --- Scale chip: Fit (follows the canvas) or a manual zoom ---
  const scaleChip = h('div', {
    class: `${CLS}-chip ${CLS}-scale-chip`,
    title: 'Canvas scale. Fit shrinks wide viewports to the canvas; type a % or pick one to set it yourself. Ctrl/⌘ + scroll zooms, Space + drag pans.',
  });
  const scaleInput = h('input', {
    class: `${CLS}-width ${CLS}-scale-input`,
    type: 'text',
    inputmode: 'numeric',
    spellcheck: 'false',
    'aria-label': 'Canvas scale (percent)',
  }) as HTMLInputElement;
  const scaleBtn = h(
    'button',
    { type: 'button', class: `${CLS}-icon-btn`, title: 'Scale presets', 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
    uiIcon('chevron'),
  ) as HTMLButtonElement;
  scaleChip.append(scaleInput, h('span', { class: `${CLS}-unit` }, '%'), scaleBtn);

  const commitScale = () => {
    const raw = scaleInput.value.trim().toLowerCase();
    const parsed = parseFloat(raw);
    if (raw === 'fit' || raw === '') setCanvasScale(editor, 'fit');
    else if (Number.isFinite(parsed) && parsed > 0) setCanvasScale(editor, parsed / 100);
    render();
  };
  scaleInput.addEventListener('change', commitScale);
  scaleInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') scaleInput.blur();
    if (ev.key === 'Escape') {
      render();
      scaleInput.blur();
    }
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      const step = (ev.shiftKey ? 10 : 5) * (ev.key === 'ArrowUp' ? 1 : -1);
      scaleInput.value = String(Math.max(10, Math.round(getCanvasScale(editor) * 100) + step));
      commitScale();
    }
  });
  scaleInput.addEventListener('focus', () => scaleInput.select());

  const commitWidth = () => {
    const parsed = parseInt(input.value, 10);
    // setCustomWidth clamps to the allowed range.
    if (Number.isFinite(parsed) && parsed > 0) setCustomWidth(editor, parsed, resizeOpts);
    render();
  };
  input.addEventListener('change', commitWidth);
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') input.blur();
    if (ev.key === 'Escape') {
      render();
      input.blur();
    }
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      const step = (ev.shiftKey ? 10 : 1) * (ev.key === 'ArrowUp' ? 1 : -1);
      input.value = String((parseInt(input.value, 10) || 0) + step);
      commitWidth();
    }
  });
  input.addEventListener('focus', () => input.select());

  // --- Breakpoints button ---
  const bpBtn = h(
    'button',
    { type: 'button', class: `${CLS}-icon-btn ${CLS}-bp-btn`, title: t('breakpoints'), 'aria-haspopup': 'dialog', 'aria-expanded': 'false' },
    uiIcon('ruler'),
  ) as HTMLButtonElement;

  // --- VM script visibility toggle (viewport) ---
  let vmBtn: HTMLButtonElement | null = null;
  if (getTemplateLanguage(editor)) {
    vmBtn = h(
      'button',
      { type: 'button', class: `${CLS}-icon-btn ${CLS}-vm-btn`, 'aria-pressed': 'true' },
      `<span class="${CLS}-vm-dot" aria-hidden="true"></span><span>VM</span>`,
    ) as HTMLButtonElement;
    vmBtn.addEventListener('click', () => setVmHidden(editor, !isVmHidden(editor)));
  }

  // --- Client previews (Outlook, Gmail, Apple Mail…) and Dark mode ---
  const clientBtn = h(
    'button',
    { type: 'button', class: `${CLS}-icon-btn ${CLS}-toggle ${CLS}-client-btn`, 'aria-pressed': 'false', 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
    `${uiIcon('mail')}<span class="${CLS}-client-label">Clients</span><span class="${CLS}-client-caret">${uiIcon('chevron')}</span>`,
  ) as HTMLButtonElement;
  const clientLabel = clientBtn.querySelector(`.${CLS}-client-label`) as HTMLElement;
  const darkBtn = h('button', { type: 'button', class: `${CLS}-icon-btn ${CLS}-toggle ${CLS}-dark-btn`, 'aria-pressed': 'false' }, uiIcon('moon')) as HTMLButtonElement;
  darkBtn.addEventListener('click', () => setDarkPreview(editor, !isDarkPreview(editor)));

  const sep = h('span', { class: `${CLS}-sep`, 'aria-hidden': 'true' });
  root.append(seg, chip, scaleChip, bpBtn, sep, clientBtn, darkBtn);
  vmBtn && root.append(vmBtn);

  // --- Popovers ---
  const presetsPop = h('div', { class: `${CLS}-pop ${pfx}two-color`, role: 'menu', hidden: '' });
  const presetBtns = WIDTH_PRESETS.map(({ width, key }) => {
    const btn = h(
      'button',
      { type: 'button', role: 'menuitem', class: `${CLS}-preset`, 'data-width': String(width) },
      `<span class="${CLS}-preset-icon"></span><span class="${CLS}-preset-name">${t(`preset.${key}`)}</span><span class="${CLS}-preset-px">${width}px</span>`,
    ) as HTMLButtonElement;
    btn.addEventListener('click', () => {
      setCustomWidth(editor, width, resizeOpts);
      closePopovers();
    });
    presetsPop.appendChild(btn);
    return btn;
  });

  const scalePop = h('div', { class: `${CLS}-pop ${CLS}-pop-scale ${pfx}two-color`, role: 'menu', hidden: '' });
  const scaleItem = (label: string, value: 'fit' | number) => {
    const btn = h(
      'button',
      { type: 'button', role: 'menuitemradio', class: `${CLS}-preset`, 'aria-checked': 'false' },
      `${uiIcon('check')}<span class="${CLS}-preset-name">${label}</span><span class="${CLS}-preset-px"></span>`,
    ) as HTMLButtonElement;
    btn.addEventListener('click', () => {
      setCanvasScale(editor, value);
      closePopovers();
    });
    scalePop.appendChild(btn);
    return { btn, value };
  };
  const fitItem = scaleItem('Fit to canvas', 'fit');
  scalePop.appendChild(h('div', { class: `${CLS}-pop-sep`, role: 'separator' }));
  const scaleItems = [fitItem, ...CANVAS_SCALE_PRESETS.map((v) => scaleItem(pct(v), v))];

  // Client previews: the editable canvas, each client, and the full-screen views.
  const clientsPop = h('div', { class: `${CLS}-pop ${CLS}-pop-clients ${pfx}two-color`, role: 'menu', hidden: '', 'aria-label': 'Email client previews' });
  const menuItem = (icon: Parameters<typeof uiIcon>[0], label: string, title: string, run: () => void) => {
    const btn = h('button', { type: 'button', role: 'menuitem', class: `${CLS}-preset`, title }, `${uiIcon(icon)}<span class="${CLS}-preset-name">${label}</span><span></span>`) as HTMLButtonElement;
    btn.addEventListener('click', () => {
      closePopovers();
      run();
    });
    return btn;
  };
  const editItem = menuItem('outline', 'Editable canvas', 'Back to editing (Esc)', () => setClientPreview(editor, null));
  editItem.setAttribute('role', 'menuitemradio');
  const clientsList = clientList({ current: null, onPick: (v) => (closePopovers(), setClientPreview(editor, v.id)) });
  clientsPop.append(
    editItem,
    clientsList,
    h('div', { class: `${CLS}-pop-sep`, role: 'separator' }),
    menuItem('fullscreen', 'Full screen', 'One client at a time, with what it changed', () =>
      editor.runCommand(cmdClientPreview, { layout: 'one', id: getClientPreview(editor)?.id || lastClientId() }),
    ),
    menuItem('grid', 'Compare all clients', 'Every client side by side', () => editor.runCommand(cmdClientPreview, { layout: 'grid' })),
  );

  const bpEditor = createBreakpointEditor(editor, ctrl);
  const bpPop = h('div', { class: `${CLS}-pop ${CLS}-pop-bp ${pfx}two-color`, role: 'dialog', 'aria-label': t('breakpoints'), hidden: '' });
  bpPop.appendChild(bpEditor.el);

  const popovers: [HTMLElement, HTMLButtonElement][] = [
    [presetsPop, presetsBtn],
    [scalePop, scaleBtn],
    [bpPop, bpBtn],
    [clientsPop, clientBtn],
  ];

  const hooks: { onRender?: (state: RenderState) => void; onPopoverClose?: () => void } = {};

  const hasOpenPopover = () => popovers.some(([pop]) => !pop.hidden);

  const closePopovers = () => {
    const wasOpen = hasOpenPopover();
    popovers.forEach(([pop, btn]) => {
      pop.hidden = true;
      pop.removeAttribute('data-open');
      btn.setAttribute('aria-expanded', 'false');
    });
    if (wasOpen) hooks.onPopoverClose?.();
  };

  const togglePopover = (pop: HTMLElement, btn: HTMLButtonElement, anchor: HTMLElement) => {
    const open = pop.hidden;
    closePopovers();
    if (!open) return;
    if (!pop.isConnected) document.body.appendChild(pop);
    const rect = anchor.getBoundingClientRect();
    pop.hidden = false;
    if (pop === bpPop) bpEditor.render();
    const width = pop.offsetWidth;
    const height = pop.offsetHeight;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const openAbove = spaceBelow < height && rect.top > spaceBelow;
    const top = openAbove
      ? Math.max(8, rect.top - height - 8)
      : Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - height - 8));
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    toggleAttr(pop, 'data-above', openAbove);
    Object.assign(pop.style, { top: `${top}px`, left: `${left}px` });
    btn.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => pop.setAttribute('data-open', ''));
    (pop.querySelector('[aria-current="true"], [aria-checked="true"]') as HTMLElement | null)?.focus();
  };

  presetsBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    togglePopover(presetsPop, presetsBtn, chip);
  });
  scaleBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    togglePopover(scalePop, scaleBtn, scaleChip);
  });
  bpBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    togglePopover(bpPop, bpBtn, bpBtn);
  });
  clientBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    togglePopover(clientsPop, clientBtn, clientBtn);
  });
  const onDocDown = (ev: Event) => {
    const target = ev.target as Node;
    if (popovers.some(([pop, btn]) => pop.contains(target) || btn.contains(target))) return;
    closePopovers();
  };
  const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && closePopovers();
  document.addEventListener('mousedown', onDocDown);
  document.addEventListener('keydown', onKey);

  // --- Render ---
  const currentWidth = () => getCurrentCanvasWidth(editor);

  const moveThumb = (btn: HTMLElement) => {
    thumb.style.width = `${btn.offsetWidth}px`;
    thumb.style.transform = `translateX(${btn.offsetLeft}px)`;
  };

  function render() {
    const bp = ctrl.getBreakpoints();
    const tier = ctrl.getTier();
    const width = currentWidth();
    const cmp: Component | undefined = editor.getSelected();
    const overrides = cmp ? (isMahActive(editor) ? getMahOverrides(editor, cmp) : getOverrides(cmp)) : {};

    TIERS.forEach((btnTier) => {
      const btn = tierBtns[btnTier];
      const active = btnTier === tier;
      btn.setAttribute('aria-checked', String(active));
      btn.tabIndex = active ? 0 : -1;
      btn.classList.toggle(`${pfx}four-color`, active);
      const override = ctrl.isOverrideTier(btnTier);
      btn.title = override
        ? t('tierOverride', { tier: tierName(btnTier), px: btnTier === 'mobile' ? bp.tablet : bp[btnTier], range: tierRange(btnTier, bp, ctrl.getMode()) })
        : t('tierBase', { tier: tierName(btnTier), px: bp.tablet - 1 });
      toggleAttr(btn, 'data-overridden', override && !!overrides[btnTier]);
    });
    moveThumb(tierBtns[tier]);
    // Animate only after the first placement.
    requestAnimationFrame(() => thumb.removeAttribute('data-instant'));

    if (document.activeElement !== input) input.value = width ? String(Math.round(width)) : '';
    const scale = getCanvasScale(editor);
    const mode = getCanvasScaleMode(editor);
    if (document.activeElement !== scaleInput) scaleInput.value = String(Math.round(scale * 100));
    toggleAttr(scaleChip, 'data-fit', mode === 'fit');
    scaleItems.forEach(({ btn, value }) => btn.setAttribute('aria-checked', String(value === mode)));
    (fitItem.btn.querySelector(`.${CLS}-preset-px`) as HTMLElement).textContent = pct(getFitScale(editor));

    presetBtns.forEach((btn) => {
      const presetWidth = Number(btn.dataset.width);
      const presetTier = tierForWidth(presetWidth, bp);
      btn.setAttribute('aria-current', String(presetWidth === width));
      btn.querySelector(`.${CLS}-preset-icon`)!.innerHTML = uiIcon(presetTier);
      btn.title = tierName(presetTier);
    });
    if (vmBtn) {
      const shown = !isVmHidden(editor);
      vmBtn.setAttribute('aria-pressed', String(shown));
      vmBtn.title = shown ? 'Hide VM script in viewport' : 'Show VM script in viewport';
    }
    const client = getClientPreview(editor);
    clientBtn.setAttribute('aria-pressed', String(!!client));
    clientLabel.textContent = client ? client.name : 'Clients';
    clientBtn.title = client
      ? `${client.name}: the email as this client draws it (read-only, redrawn as you edit). Pick another client, or Editable canvas to edit.`
      : 'Preview the email in Outlook, Gmail, Apple Mail, Yahoo or AOL, as each client draws it';
    editItem.setAttribute('aria-checked', String(!client));
    markCurrent(clientsList, client?.id ?? null);
    const dark = isDarkPreview(editor);
    const darkSet = getDarkSettings(editor)?.scheme === 'light dark';
    darkBtn.setAttribute('aria-pressed', String(dark));
    darkBtn.title = client
      ? client.dark
        ? dark
          ? `${client.name} in dark mode. Click for light.`
          : `Draw ${client.name}’s dark mode`
        : `${client.name}’s dark mode isn’t modeled: it draws light. Apple Mail, Outlook for Mac, Yahoo and AOL have dark mode.`
      : dark
        ? 'Dark mode preview is on. Click to turn off.'
        : darkSet
          ? 'Preview dark mode (the email’s dark colors)'
          : 'Preview dark mode. Set dark colors in Email settings (nothing selected) → Dark mode.';
    if (!bpPop.hidden) bpEditor.render();
    hooks.onRender?.({ tier, width, scale, manual: mode !== 'fit', client: client?.name ?? null, dark });
  }

  const events = `device:select device:update ${evCanvasFit} ${evResponsiveUpdate} ${evVmVisibility} ${evClientPreview} ${evClientFindings} ${evDarkChange} component:toggled component:update:${RESPONSIVE_PROP} canvas:frame:load frame:updated mjml:layout`;
  editor.on(events, render);
  const onResize = () => render();
  window.addEventListener('resize', onResize);

  render();

  return {
    el: root,
    render,
    hasOpenPopover,
    snapThumb: () => thumb.setAttribute('data-instant', ''),
    onChange: (cb) => Object.assign(hooks, cb),
    destroy() {
      editor.off(events, render);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
      presetsPop.remove();
      scalePop.remove();
      bpPop.remove();
      clientsPop.remove();
      root.remove();
    },
  };
}

function readPinned(): boolean {
  try {
    return globalThis.localStorage?.getItem(DOCK_PIN_KEY) === '1';
  } catch {
    return false;
  }
}

function writePinned(pinned: boolean) {
  try {
    if (pinned) globalThis.localStorage?.setItem(DOCK_PIN_KEY, '1');
    else globalThis.localStorage?.removeItem(DOCK_PIN_KEY);
  } catch {
    // storage unavailable
  }
}

/** Where the controls go in a status bar: the viewport, and the preview lenses (clients, dark, VM). */
export interface DeviceBarHost {
  viewport: HTMLElement;
  lenses: HTMLElement;
}

/**
 * Mount the viewport controls. With `host` (the app's status bar) they sit
 * there inline, always visible: the viewport in one slot, the preview
 * lenses in another. Otherwise in a collapsible, auto-hiding dock over the
 * bottom of the canvas. Idempotent.
 */
export function mountDeviceBar(editor: Editor, opts: RequiredPluginOptions, host?: DeviceBarHost): DeviceBar | null {
  const canvasEl = editor.Canvas?.getElement?.() as HTMLElement | undefined;
  if (!canvasEl) return null;
  const existing = (canvasEl as any).__mjDeviceBar as DeviceBar | undefined;
  if (existing) return existing;
  const bar = createDeviceBar(editor, opts);
  if (host) {
    bar.el.classList.add(`${CLS}-inline`);
    bar.el.setAttribute('role', 'toolbar');
    bar.el.setAttribute('aria-label', 'Canvas viewport');
    const lenses = h('div', { class: `${CLS} ${CLS}-inline ${CLS}-lenses`, role: 'toolbar', 'aria-label': 'Preview lenses' });
    bar.el.querySelector(`:scope > .${CLS}-sep`)?.remove();
    // Clients at the left of its slot, dark + VM at the right.
    bar.el.querySelectorAll(`:scope > .${CLS}-client-btn, :scope > .${CLS}-dark-btn, :scope > .${CLS}-vm-btn`).forEach((btn, i) => {
      if (i === 1) lenses.appendChild(h('span', { class: `${CLS}-grow` }));
      lenses.appendChild(btn);
    });
    host.viewport.appendChild(bar.el);
    host.lenses.appendChild(lenses);
    const destroyInline = bar.destroy;
    bar.destroy = () => {
      destroyInline();
      lenses.remove();
      delete (canvasEl as any).__mjDeviceBar;
    };
    (canvasEl as any).__mjDeviceBar = bar;
    editor.on('destroy', () => bar.destroy());
    return bar;
  }

  const dock = h('div', { class: `${CLS}-dock`, role: 'toolbar', 'aria-label': 'Canvas viewport controls' });
  const pill = h(
    'button',
    { type: 'button', class: `${CLS}-pill`, title: 'Viewport controls (hover or click to expand)', 'aria-expanded': 'false' },
    `<span class="${CLS}-pill-ico"></span><span class="${CLS}-pill-px"></span><span class="${CLS}-pill-lenses"></span>`,
  ) as HTMLButtonElement;
  const pillIco = pill.querySelector(`.${CLS}-pill-ico`) as HTMLElement;
  const pillPx = pill.querySelector(`.${CLS}-pill-px`) as HTMLElement;
  const pillLenses = pill.querySelector(`.${CLS}-pill-lenses`) as HTMLElement;

  const pinSep = h('span', { class: `${CLS}-sep`, 'aria-hidden': 'true' });
  const pinBtn = h(
    'button',
    { type: 'button', class: `${CLS}-icon-btn ${CLS}-pin-btn`, 'aria-pressed': 'false', title: 'Pin viewport dock open' },
    uiIcon('pin'),
  ) as HTMLButtonElement;
  bar.el.append(pinSep, pinBtn);

  dock.append(pill, bar.el);
  canvasEl.appendChild(dock);

  let pinned = readPinned();
  let hovered = false;
  let open = false;
  let destroyed = false;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let openRaf = 0;

  const clearCloseTimer = () => {
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  };

  const setOpen = (next: boolean) => {
    if (destroyed || open === next) return;
    open = next;
    dock.classList.toggle('is-open', open);
    pill.setAttribute('aria-expanded', String(open));
    if (open) {
      bar.snapThumb?.();
      bar.render();
      cancelAnimationFrame(openRaf);
      openRaf = requestAnimationFrame(() => !destroyed && bar.render());
    }
  };

  const canAutoClose = () => !pinned && !hovered && !bar.hasOpenPopover?.() && !dock.contains(document.activeElement);

  const scheduleClose = () => {
    clearCloseTimer();
    if (!open || !canAutoClose()) return;
    closeTimer = setTimeout(() => {
      closeTimer = null;
      if (canAutoClose()) setOpen(false);
    }, AUTO_HIDE_MS);
  };

  const syncPin = () => {
    pinBtn.setAttribute('aria-pressed', String(pinned));
    pinBtn.title = pinned ? 'Pinned open — click to auto-hide' : 'Pin viewport dock open';
  };

  const paintPill = ({ tier, width, scale, manual, client, dark }: RenderState) => {
    pillIco.innerHTML = uiIcon(tier);
    const scaled = scale === 1 && !manual ? '' : `<span class="${CLS}-pill-scale" title="Canvas scale">${pct(scale)}</span>`;
    pillPx.innerHTML = width ? `${Math.round(width)}<span class="${CLS}-pill-unit">px</span>${scaled}` : tier;
    const badges: string[] = [];
    if (client) badges.push(`<span class="${CLS}-pill-badge">${uiIcon('mail')}${client.replace(/[&<>]/g, '')}</span>`);
    if (dark) badges.push(`<span class="${CLS}-pill-badge" aria-label="Dark preview">${uiIcon('moon')}</span>`);
    pillLenses.innerHTML = badges.join('');
  };

  bar.onChange?.({
    onRender: paintPill,
    onPopoverClose: scheduleClose,
  });

  const onEnter = () => {
    hovered = true;
    clearCloseTimer();
    setOpen(true);
  };
  const onLeave = () => {
    hovered = false;
    scheduleClose();
  };
  const onFocusIn = () => {
    clearCloseTimer();
    setOpen(true);
  };
  const onFocusOut = () => {
    setTimeout(() => !destroyed && scheduleClose(), 0);
  };

  dock.addEventListener('mouseenter', onEnter);
  dock.addEventListener('mouseleave', onLeave);
  dock.addEventListener('focusin', onFocusIn);
  dock.addEventListener('focusout', onFocusOut);
  pill.addEventListener('click', () => {
    clearCloseTimer();
    setOpen(true);
  });
  pinBtn.addEventListener('click', () => {
    pinned = !pinned;
    writePinned(pinned);
    syncPin();
    if (pinned) {
      clearCloseTimer();
      setOpen(true);
    } else {
      // Immediate tactile feedback when unpinning: collapse right away.
      hovered = false;
      clearCloseTimer();
      pinBtn.blur();
      setOpen(false);
    }
  });

  syncPin();
  bar.render();
  if (pinned) setOpen(true);

  const origDestroy = bar.destroy;
  bar.destroy = () => {
    if (destroyed) return;
    destroyed = true;
    clearCloseTimer();
    cancelAnimationFrame(openRaf);
    dock.removeEventListener('mouseenter', onEnter);
    dock.removeEventListener('mouseleave', onLeave);
    dock.removeEventListener('focusin', onFocusIn);
    dock.removeEventListener('focusout', onFocusOut);
    origDestroy();
    dock.remove();
    delete (canvasEl as any).__mjDeviceBar;
  };
  (canvasEl as any).__mjDeviceBar = bar;
  editor.on('destroy', () => bar.destroy());
  return bar;
}
