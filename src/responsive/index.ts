import type { Component, Editor } from 'grapesjs';
import type { RequiredPluginOptions } from '..';
import {
  Breakpoints,
  OverrideTier,
  TIERS,
  Tier,
  cascadeFor,
  isOverrideTier,
  normalizeBreakpoints,
  previewWidthFor,
  sameBreakpoints,
  tierForWidth,
} from './breakpoints';
import {
  RESPONSIVE_CLASS_PREFIX,
  ResponsiveEntry,
  TierCss,
  buildExportCss,
  buildPreviewCss,
  cleanOverrides,
  parseMeta,
  handWrittenCss,
  tierRules,
} from './css';
import { listPresets, onLibraryContext, presetNamesOf, presetValuesAt, styleClassName } from '../library/context';
import { supportsResponsive, supportsResponsiveProperty } from './targets';
import { BREAKPOINTS_PROP, RESPONSIVE_PROP, evResponsiveUpdate, getOverrides } from './props';
import mountResponsiveUi from './ui';

export * from './breakpoints';
export * from './props';
export type { TierCss } from './css';

/** Extra per-tier CSS for the whole document (root `mjml` component). */
export type CssProvider = (root: Component | undefined, breakpoints: Breakpoints) => TierCss;
export { supportsResponsive, supportsResponsiveProperty } from './targets';


/** Device used to preview each tier (ids of GrapesJS' default devices). */
const TIER_DEVICES: Record<Tier, { id: string; name: string }> = {
  mobile: { id: 'mobilePortrait', name: 'Mobile portrait' },
  tablet: { id: 'tablet', name: 'Tablet' },
  desktop: { id: 'desktop', name: 'Desktop' },
};

export type ResponsiveController = ReturnType<typeof createController>;

const controllers = new WeakMap<Editor, ResponsiveController>();

/** Responsive controller of an editor (created by the plugin). */
export function getResponsive(editor: Editor): ResponsiveController {
  let ctrl = controllers.get(editor);
  if (!ctrl) {
    ctrl = createController(editor, {});
    controllers.set(editor, ctrl);
  }
  return ctrl;
}

const parsePx = (value: unknown): number | null => {
  const parsed = parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const responsiveClassName = (cmp: Component) => `${RESPONSIVE_CLASS_PREFIX}${cmp.cid}`;

/** Attributes the element sets itself (a value equal to the MJML default doesn't count). */
const ownBase = (cmp: Component): Record<string, string> => {
  const { style, id, ...attrs } = (cmp.get('attributes') || {}) as Record<string, string>;
  const defaults = (cmp.get('style-default') || {}) as Record<string, string>;
  const out: Record<string, string> = {};
  Object.keys(attrs).forEach((k) => {
    const v = attrs[k];
    if (v !== '' && v != null && v !== defaults[k]) out[k] = String(v);
  });
  return out;
};

/**
 * The element's overrides, plus what keeps its own values on top of its
 * presets' Tablet/Desktop values: those are media-query rules on the
 * preset's class, which would otherwise beat the element's own (inline)
 * value. "Own beats preset" holds on every device, like MJML's mj-class.
 */
export function effectiveOverrides(cmp: Component, editor?: Editor) {
  const own = getOverrides(cmp);
  const names = presetNamesOf(cmp);
  if (!names.length) return own;
  const presets = listPresets(undefined, editor).filter((p) => names.includes(p.name) && p.tiers);
  if (!presets.length) return own;
  const base = ownBase(cmp);
  const out: Record<OverrideTier, Record<string, string>> = { tablet: { ...own.tablet }, desktop: { ...own.desktop } };
  const attrs = new Set(presets.flatMap((p) => Object.values(p.tiers || {}).flatMap((style) => Object.keys(style || {}))));
  attrs.forEach((attr) => {
    let current = base[attr];
    (['tablet', 'desktop'] as OverrideTier[]).forEach((tier) => {
      const mine = own[tier]?.[attr];
      if (mine !== undefined && mine !== '') {
        current = mine;
        return;
      }
      if (current && presets.some((p) => p.tiers?.[tier]?.[attr])) out[tier][attr] = current;
    });
  });
  return cleanOverrides(out) || {};
}

const hasOverridesIn = (cmp: Component, editor?: Editor) =>
  supportsResponsive(cmp.get('type')!) && Object.keys(effectiveOverrides(cmp, editor)).length > 0;

/**
 * Tablet/Desktop rules of the presets (text styles) this email uses, on
 * their `mah-` class, for the element types that use them.
 */
function presetCss(editor: Editor, root: Component | undefined): TierCss {
  const presets = listPresets(undefined, editor).filter((p) => p.tiers);
  if (!presets.length || !root) return {};
  const typesOf = new Map<string, Set<string>>();
  root.forEachChild((cmp: Component) => {
    const type = String(cmp.get('type'));
    if (!supportsResponsive(type)) return;
    presetNamesOf(cmp).forEach((name) => {
      if (!typesOf.has(name)) typesOf.set(name, new Set());
      typesOf.get(name)!.add(type);
    });
  });
  const css: TierCss = {};
  presets.forEach((p) => {
    typesOf.get(p.name)?.forEach((type) => {
      (['tablet', 'desktop'] as OverrideTier[]).forEach((tier) => {
        const rules = tierRules({ type, className: styleClassName(p.name), overrides: p.tiers! }, tier);
        if (rules.length) css[tier] = [...(css[tier] || []), ...rules];
      });
    });
  });
  return css;
}

/** Text content of a component (e.g. `<mj-style>`), without HTML escaping. */
/** `.mjr-c12` → `.mjr-c40`: element classes are per session (cid based). */
const renameClasses = (css: string, rename: Map<string, string>) =>
  rename.size
    ? css.replace(new RegExp(`\\.(${RESPONSIVE_CLASS_PREFIX}[\\w-]+)`, 'g'), (m, token: string) => (rename.has(token) ? `.${rename.get(token)}` : m))
    : css;

const rawText = (cmp: Component): string =>
  (cmp.get('content') || '') + cmp.components().map((child: Component) => rawText(child)).join('');

function createController(editor: Editor, opts: RequiredPluginOptions['responsive']) {
  const defaults = normalizeBreakpoints(opts.breakpoints);
  /** True while the Style Manager reads/writes styles (see `patchStyleManager`). */
  let smScope = false;

  // `Components?.`: debounced Style Manager updates may land after destroy.
  const getRoot = (): Component | undefined => editor.Components?.getWrapper()?.findType('mjml')[0];

  const getBreakpoints = (root = getRoot()): Breakpoints =>
    normalizeBreakpoints(root?.get(BREAKPOINTS_PROP), defaults);

  const getTier = (): Tier => {
    // Optional chaining: debounced Style Manager updates may land after destroy.
    const device = editor.Devices?.getSelected();
    return tierForWidth(parsePx(device?.get('width')), getBreakpoints());
  };

  const trigger = () => editor.trigger(evResponsiveUpdate);

  /** Components adding their own per-tier rules (see `addCssProvider`). */
  const cssProviders: CssProvider[] = [];
  const extraCss = (root: Component | undefined, bp: Breakpoints): TierCss => {
    const merged: TierCss = {};
    cssProviders.forEach((provider) => {
      const css = provider(root, bp);
      TIERS.forEach((tier) => {
        // Dedupe: identical rules (e.g. two equal cards) are emitted once.
        const rules = (css[tier] || []).filter((rule) => !(merged[tier] || []).includes(rule));
        if (rules.length) merged[tier] = [...(merged[tier] || []), ...rules];
      });
    });
    return merged;
  };

  return {
    getTier,
    getBreakpoints,
    getRoot,
    trigger,

    /** Switch the canvas to the device that previews `tier`. */
    setTier(tier: Tier) {
      const { id, name } = TIER_DEVICES[tier];
      const device = editor.Devices.get(id) || editor.Devices.get(name);
      device ? editor.Devices.select(device) : editor.setDevice(name);
    },

    setBreakpoints(input: Partial<Breakpoints>) {
      const root = getRoot();
      const next = normalizeBreakpoints({ ...getBreakpoints(root), ...input }, defaults);
      if (!root || sameBreakpoints(next, getBreakpoints(root))) return;
      root.set(BREAKPOINTS_PROP, sameBreakpoints(next, defaults) ? undefined : next);
    },

    resetBreakpoints() {
      getRoot()?.unset(BREAKPOINTS_PROP);
    },

    defaultBreakpoints: () => defaults,

    /** Fit the tier preview devices inside the current breakpoints. */
    syncDevices() {
      const bp = getBreakpoints();
      (['mobile', 'tablet'] as Tier[]).forEach((tier) => {
        const { id, name } = TIER_DEVICES[tier];
        const device = editor.Devices.get(id) || editor.Devices.get(name);
        device?.set({ width: `${previewWidthFor(tier, bp)}px`, widthMedia: '' });
      });
    },

    /**
     * Override tier the Style Manager is editing right now for `cmp`,
     * `null` when it edits the base (mobile) attributes.
     */
    editingTier(cmp: Component): OverrideTier | null {
      if (!smScope || !supportsResponsive(cmp.get('type')!)) return null;
      const tier = getTier();
      return isOverrideTier(tier) ? tier : null;
    },

    withStyleManagerScope<T>(fn: () => T): T {
      const prev = smScope;
      smScope = true;
      try {
        return fn();
      } finally {
        smScope = prev;
      }
    },

    /**
     * Values a tier inherits: base attributes + lower override tiers, then
     * the presets' values up to this tier for what the element doesn't set.
     */
    inheritedStyle(cmp: Component, tier: OverrideTier): Record<string, string> {
      const { style, id, ...base } = cmp.get('attributes') || {};
      const overrides = getOverrides(cmp);
      const own = cascadeFor(tier)
        .filter((t) => t !== tier)
        .reduce((acc, t) => ({ ...acc, ...overrides[t] }), base as Record<string, string>);
      const names = presetNamesOf(cmp);
      if (!names.length) return own;
      const fromPresets = presetValuesAt(names, tier, editor);
      const mine = ownBase(cmp);
      cascadeFor(tier)
        .filter((t) => t !== tier)
        .forEach((t) => Object.assign(mine, overrides[t] || {}));
      return { ...own, ...fromPresets, ...mine };
    },

    setTierStyle(cmp: Component, tier: OverrideTier, style: Record<string, any>, setOpts: any = {}) {
      const prev = getOverrides(cmp);
      const next = cleanOverrides({ ...prev, [tier]: style });
      next ? cmp.set(RESPONSIVE_PROP, next, setOpts) : cmp.unset(RESPONSIVE_PROP, setOpts);

      // Mirror core `setStyle` events so the Style Manager refreshes.
      const before = prev[tier] || {};
      const after = next?.[tier] || {};
      const em = (cmp as any).em;
      Array.from(new Set([...Object.keys(before), ...Object.keys(after)]))
        .filter((prop) => before[prop] !== after[prop])
        .forEach((prop) => {
          cmp.trigger(`change:style:${prop}`);
          em?.trigger('styleable:change', cmp, prop, setOpts);
          em?.trigger(`styleable:change:${prop}`, cmp, prop, setOpts);
        });
    },

    /** Class token for `css-class`, empty when the component has no overrides. */
    classNameFor: (cmp: Component) => (hasOverridesIn(cmp, editor) ? responsiveClassName(cmp) : ''),

    collectEntries(root = getRoot()): ResponsiveEntry[] {
      const entries: ResponsiveEntry[] = [];
      root?.forEachChild((cmp: Component) => {
        if (hasOverridesIn(cmp, editor)) {
          entries.push({ type: cmp.get('type')!, className: responsiveClassName(cmp), overrides: effectiveOverrides(cmp, editor), own: getOverrides(cmp) });
        }
      });
      return entries;
    },

    /** Register extra per-tier rules for the export `<mj-style>` and the canvas preview. */
    addCssProvider(provider: CssProvider) {
      cssProviders.push(provider);
    },

    previewCss(): string {
      const root = getRoot();
      return buildPreviewCss(this.collectEntries(), getTier(), extraCss(root, getBreakpoints(root)));
    },

    /** Add the generated `<mj-style>` to exported MJML of `root`. */
    injectExportStyle(mjml: string, root: Component): string {
      const bp = getBreakpoints(root);
      const css = buildExportCss(this.collectEntries(root), bp, extraCss(root, bp));
      if (!css) return mjml;
      const style = `<mj-style>\n${css}\n</mj-style>`;
      if (mjml.includes('</mj-head>')) return mjml.replace('</mj-head>', () => `${style}</mj-head>`);
      return mjml.replace(/^<mjml[^>]*>/, (open) => `${open}<mj-head>${style}</mj-head>`);
    },

    /**
     * Restore overrides from a generated `<mj-style>` (import, code dock),
     * then drop that block and the class tokens — they're regenerated on export.
     */
    absorbMarkup(root: Component) {
      const head = root.components().filter((cmp: Component) => cmp.get('type') === 'mj-head')[0];
      if (!head) return;
      const styles = head.components().filter((cmp: Component) => cmp.get('type') === 'mj-style');
      /** Old class token (from the source) → this session's class name. */
      const rename = new Map<string, string>();
      styles.forEach((styleCmp: Component) => {
        const meta = parseMeta(rawText(styleCmp));
        if (!meta) return;

        if (!sameBreakpoints(meta.breakpoints, defaults)) root.set(BREAKPOINTS_PROP, meta.breakpoints);

        root.forEachChild((cmp: Component) => {
          const cssClass: string = cmp.getAttributes()['css-class'] || '';
          const tokens = cssClass.split(/\s+/).filter(Boolean);
          const own = tokens.filter((token) => token.startsWith(RESPONSIVE_CLASS_PREFIX));
          if (!own.length) return;
          own.forEach((token) => rename.set(token, responsiveClassName(cmp)));
          const overrides = own.map((token) => meta.overrides[token]).filter(Boolean)[0];
          overrides && cmp.set(RESPONSIVE_PROP, overrides);
          const rest = tokens.filter((token) => !own.includes(token)).join(' ');
          rest ? cmp.addAttributes({ 'css-class': rest }) : cmp.removeAttributes(['css-class']);
        });

        // CSS typed into the block by hand (code view) isn't in the meta:
        // keep it as the user's own <mj-style> instead of losing it.
        const bp = getBreakpoints(root);
        const generated = buildExportCss(this.collectEntries(root), bp, extraCss(root, bp));
        const own = handWrittenCss(renameClasses(rawText(styleCmp), rename), generated);
        const at = styleCmp.index();
        styleCmp.remove();
        own && head.components().add({ type: 'mj-style', tagName: 'mj-style', content: own }, { at });
      });
      // The user's own CSS may target element classes: follow the new names.
      if (rename.size) {
        head
          .components()
          .filter((cmp: Component) => cmp.get('type') === 'mj-style')
          .forEach((styleCmp: Component) => {
            const text = rawText(styleCmp);
            const next = renameClasses(text, rename);
            if (next === text) return;
            styleCmp.components().reset();
            styleCmp.set('content', next);
          });
      }
    },
  };
}

/** Wire the Style Manager: tier-aware reads/writes + inherited values. */
function patchStyleManager(editor: Editor, ctrl: ResponsiveController) {
  const sm = editor.StyleManager as any;

  ['select', '__upProps', 'addStyleTargets'].forEach((method) => {
    const orig = sm[method].bind(sm);
    sm[method] = (...args: any[]) => ctrl.withStyleManagerScope(() => orig(...args));
  });

  // Inherited tier values are shown as "parent" values, so GrapesJS' own UI
  // marks them as inherited and only real overrides get the clear (×) icon.
  const getParentRules = sm.getParentRules.bind(sm);
  sm.getParentRules = (target: any, opts: any) => {
    const cmp = opts?.component || target;
    const tier = cmp?.get && ctrl.editingTier(cmp);
    if (!tier) return getParentRules(target, opts);
    return [{ getStyle: () => ctrl.inheritedStyle(cmp, tier) }];
  };

  // Hide properties that can't be overridden at the current tier.
  const upProps = sm.__upProps;
  sm.__upProps = (...args: any[]) => {
    upProps(...args);
    const cmp = sm.model.get('component');
    const tier = ctrl.getTier();
    if (!cmp || !isOverrideTier(tier)) return;
    const type = cmp.get('type');

    sm.getSectors().forEach((sector: any) => {
      const props = sector.getProperties();
      props.forEach((prop: any) => {
        if (prop.isVisible() && !supportsResponsiveProperty(type, prop.getName())) {
          prop.set('visible', false);
        }
      });
      sector.set('visible', props.some((prop: any) => prop.isVisible()));
    });
  };
}

/** Keep `<style>` with the tier preview rules inside the canvas frame. */
function syncCanvasPreview(editor: Editor, ctrl: ResponsiveController) {
  const STYLE_ID = 'mjml-responsive-preview';
  const update = () => {
    const doc = editor.Canvas.getDocument();
    if (!doc?.head) return;
    let style = doc.getElementById(STYLE_ID);
    if (!style) {
      style = doc.createElement('style');
      style.id = STYLE_ID;
      doc.head.appendChild(style);
    }
    const css = ctrl.previewCss();
    if (style.textContent !== css) style.textContent = css;
  };
  let pending = 0;
  const schedule = () => {
    if (pending) return;
    pending = window.setTimeout(() => {
      pending = 0;
      update();
    });
  };
  editor.on(`frame:load device:select device:update component:remove ${evResponsiveUpdate}`, schedule);
  editor.on(`component:update:${RESPONSIVE_PROP} component:update:${BREAKPOINTS_PROP}`, schedule);
  update();
}

/**
 * Responsive styles: mobile-first base attributes plus Tablet/Desktop
 * overrides exported as `min-width` media queries.
 */
export default function loadResponsive(editor: Editor, opts: RequiredPluginOptions) {
  const ctrl = createController(editor, opts.responsive);
  controllers.set(editor, ctrl);

  patchStyleManager(editor, ctrl);

  // Presets' (text styles') Tablet/Desktop values, on their `mah-` class.
  ctrl.addCssProvider((root) => presetCss(editor, root));
  // A preset changed: elements using one re-render, the tier CSS follows.
  onLibraryContext(() => {
    try {
      editor.getWrapper()?.onAll((cmp: Component) => {
        if (presetNamesOf(cmp).length) (cmp.view as any)?.rerender?.();
      });
    } catch {
      return; // editor torn down
    }
    ctrl.trigger();
  }, editor);
  editor.on('component:update:attributes', (cmp: Component) => {
    const prev = (cmp.previous('attributes') || {}) as Record<string, string>;
    if (prev['mj-class'] !== cmp.getAttributes()['mj-class']) ctrl.trigger();
  });

  const refreshStyleManager = () => (editor.StyleManager as any).select(editor.getSelectedAll());

  // Breakpoints (edited, or arriving with a new template) move the tier
  // preview devices, and so maybe the current tier.
  const onBreakpoints = () => {
    ctrl.syncDevices();
    refreshStyleManager();
    ctrl.trigger();
  };
  ctrl.syncDevices();
  editor.on(`component:update:${BREAKPOINTS_PROP}`, onBreakpoints);
  editor.on('component:add', (cmp: Component) => cmp.get('type') === 'mjml' && onBreakpoints());
  // Base attributes changed while editing a tier → refresh inherited values.
  editor.on('component:update:attributes', (cmp: Component) => {
    if (isOverrideTier(ctrl.getTier()) && editor.getSelectedAll().includes(cmp)) refreshStyleManager();
  });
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
    if (startTier && device?.id === TIER_DEVICES.desktop.id) ctrl.setTier(startTier);
    syncCanvasPreview(editor, ctrl);
    mountResponsiveUi(editor, ctrl);
  });
}

