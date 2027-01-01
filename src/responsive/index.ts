/**
 * Device tiers for the open .mah email (desktop-first): Desktop holds the
 * base styles (inline, what Outlook shows); Tablet and Mobile edits become
 * `@media (max-width)` rules (see `mah/editor/responsive.ts`).
 *
 * What is edited (`getScope`) is chosen in the Design panel and starts as the
 * base; the canvas width's tier (`getTier`) is only what is looked at.
 * Breakpoints come from the email (`tokens.css` `--bp-mobile` / `--bp-tablet`,
 * or `<body stack-at>`).
 */
import type { Editor } from 'grapesjs';
import type { RequiredPluginOptions } from '../types';
import {
  Breakpoints,
  DESKTOP_FIRST_BREAKPOINTS,
  ResponsiveMode,
  TIERS,
  StyleScope,
  Tier,
  baseTierOf,
  cascadeFor,
  isOverrideTier,
  overrideTiersOf,
  previewWidthFor,
  tierForWidth,
} from './breakpoints';
import { evResponsiveUpdate } from './props';
import { evMahState, getMahState, isMahActive } from '../mah/editor/state';
import { mahBreakpoints } from '../mah/editor/responsive';

export * from './breakpoints';
export * from './props';

/** Device used to preview each tier (ids of GrapesJS' default devices). */
const TIER_DEVICES: Record<Tier, { id: string; name: string }> = {
  mobile: { id: 'mobilePortrait', name: 'Mobile portrait' },
  tablet: { id: 'tablet', name: 'Tablet' },
  desktop: { id: 'desktop', name: 'Desktop' },
};

/** .mah emails are desktop-first. */
const MODE: ResponsiveMode = 'desktop-first';

export type ResponsiveController = ReturnType<typeof createController>;

const controllers = new WeakMap<Editor, ResponsiveController>();

/** Responsive controller of an editor (created by the plugin). */
export function getResponsive(editor: Editor): ResponsiveController {
  let ctrl = controllers.get(editor);
  if (!ctrl) {
    ctrl = createController(editor);
    controllers.set(editor, ctrl);
  }
  return ctrl;
}

const parsePx = (value: unknown): number | null => {
  const parsed = parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

function createController(editor: Editor) {
  const getMode = (): ResponsiveMode => MODE;

  const getBreakpoints = (): Breakpoints => (isMahActive(editor) ? mahBreakpoints(editor) : DESKTOP_FIRST_BREAKPOINTS);

  const getTier = (): Tier => {
    // Optional chaining: debounced updates may land after destroy.
    const device = editor.Devices?.getSelected();
    return tierForWidth(parsePx(device?.get('width')), getBreakpoints());
  };

  let scope: StyleScope = 'base';
  /** The tier shown before a device was chosen to edit, to go back to. */
  let shownBefore: Tier | undefined;

  const setTier = (tier: Tier) => {
    const { id, name } = TIER_DEVICES[tier];
    const device = editor.Devices.get(id) || editor.Devices.get(name);
    device ? editor.Devices.select(device) : editor.setDevice(name);
  };

  return {
    /** What the Design panel's styles are for. Showing another device doesn't change it. */
    getScope: (): StyleScope => scope,
    /** Edit the styles of every device (`base`), or one device's own; the canvas goes there with it. */
    setScope(next: StyleScope) {
      if (next === scope) return;
      const from = scope;
      scope = next;
      const shown = getTier();
      if (next !== 'base') {
        if (from === 'base') shownBefore = shown;
        if (shown !== next) setTier(next);
      } else {
        // Still where the device brought it: back to what was looked at.
        if (shownBefore && shown === from && shownBefore !== shown) setTier(shownBefore);
        shownBefore = undefined;
      }
      editor.trigger(evResponsiveUpdate);
    },
    /** Another email starts in the base. */
    resetScope() {
      scope = 'base';
      shownBefore = undefined;
    },
    getTier,
    getBreakpoints,
    getMode,
    trigger: () => editor.trigger(evResponsiveUpdate),

    /** The tier holding the inlined styles (what Outlook desktop shows). */
    baseTier: () => baseTierOf(MODE),
    /** The tiers that hold `@media` rules, nearest the base first. */
    overrideTiers: () => overrideTiersOf(MODE),
    isOverrideTier: (tier: Tier) => isOverrideTier(tier, MODE),
    cascadeFor: (tier: Tier) => cascadeFor(tier, MODE),

    /** Switch the canvas to the device that previews `tier`. */
    setTier,

    /** Fit the tier preview devices inside the current breakpoints. */
    syncDevices() {
      const bp = getBreakpoints();
      TIERS.forEach((tier) => {
        const { id, name } = TIER_DEVICES[tier];
        const device = editor.Devices.get(id) || editor.Devices.get(name);
        device?.set({ width: `${previewWidthFor(tier, bp)}px`, widthMedia: '' });
      });
    },
  };
}

export default function loadResponsive(editor: Editor, opts: RequiredPluginOptions) {
  const ctrl = getResponsive(editor);

  // Breakpoints arrive with each email: the tier preview devices follow.
  let doc = '';
  const onBreakpoints = () => {
    const now = getMahState(editor)?.doc ?? '';
    if (now !== doc) ctrl.resetScope();
    doc = now;
    ctrl.syncDevices();
    ctrl.trigger();
  };
  ctrl.syncDevices();
  editor.on(evMahState, onBreakpoints);
  // The tier is the canvas width's: a device switch, or dragging the canvas
  // edges across a breakpoint (same Custom device, new width).
  let lastTier = ctrl.getTier();
  editor.on('device:select', () => {
    lastTier = ctrl.getTier();
    ctrl.trigger();
  });
  editor.on('device:update', () => {
    const tier = ctrl.getTier();
    if (tier === lastTier) return;
    lastTier = tier;
    ctrl.trigger();
  });

  editor.onReady(() => {
    // Start on the base tier unless a custom canvas width was restored.
    const { startTier } = opts.responsive;
    const device = editor.Devices.getSelected();
    const start = startTier === 'base' || startTier === undefined ? ctrl.baseTier() : startTier;
    if (start && device?.id === TIER_DEVICES.desktop.id && start !== 'desktop') ctrl.setTier(start);
  });
}
