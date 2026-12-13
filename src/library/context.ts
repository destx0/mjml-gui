/**
 * Project library context: what an email may reference besides itself.
 *
 * - Presets: `<mj-class>` definitions, injected into every compile's
 *   `<mj-attributes>` so `mj-class="…"` works on the canvas and in exports.
 * - Components: linked fragments, `<mj-component ref="name"/>` expands to the
 *   component's MJML at compile time (like Figma instances).
 * - Assets: project-relative image paths (`assets/logo.png`) resolve to
 *   browser URLs on the canvas.
 *
 * The workspace sets this when a project opens; the plugin works without it.
 */
import type { Editor } from 'grapesjs';
import { MjmlNode, scanMjml } from '../mjmlScan';
import {
  DEFAULT_MODE,
  OverrideTier,
  ResponsiveMode,
  TIERS,
  Tier,
  TierOverrides,
  convertTiers,
  isResponsiveMode,
  resolveAt,
} from '../responsive/breakpoints';
import { parseMeta, RESPONSIVE_MARKER } from '../responsive/css';
import { assetForCid } from '../cidAssets';
import type { WebFont } from '../webFonts';
import { cidPlaceholder } from '../placeholder';

export const COMPONENT_TAG = 'mj-component';
/** Marks a component file whose content goes inside a column (not sections). */
export const CONTENT_MARKER = 'mjcmp-content';

export type ComponentLevel = 'section' | 'content';

export interface LibraryComponent {
  /** Display name (also the reference). */
  name: string;
  level: ComponentLevel;
  /** The MJML that replaces a reference. */
  body: string;
}

export interface LibraryContext {
  /** `<mj-class …/>` elements (inner of `<mj-attributes>`). */
  presets?: string;
  /** Per-preset extras that `<mj-class>` can't hold: kind and Tablet/Desktop values. */
  presetMeta?: Record<string, PresetMeta>;
  components?: Record<string, LibraryComponent>;
  /** Resolve a project-relative asset path to a URL the canvas can load. */
  assetUrl?: (path: string) => string | undefined;
  /** The project's brand colors (`presets.mjml`), offered by every color field. */
  brandColors?: string[];
  /** The project's self-hosted web fonts (`fonts.json`): font pickers, canvas and exports. */
  webFonts?: WebFont[];
}

interface EditorLibraryState {
  context?: LibraryContext;
  listeners: Set<(ctx: LibraryContext) => void>;
  documentAttributes: string;
  actions?: LibraryActions | null;
}

const defaultState: Required<EditorLibraryState> = {
  context: {},
  listeners: new Set(),
  documentAttributes: '',
  actions: null,
};

const editorStates = new WeakMap<Editor, EditorLibraryState>();
const stateOf = (editor: Editor): EditorLibraryState => {
  let st = editorStates.get(editor);
  if (!st) {
    st = { listeners: new Set(), documentAttributes: '' };
    editorStates.set(editor, st);
  }
  return st;
};

export const getLibraryContext = (editor?: Editor): LibraryContext => {
  if (editor) {
    const st = editorStates.get(editor);
    if (st?.context !== undefined) return st.context;
  }
  return defaultState.context;
};

export function setLibraryContext(next: LibraryContext, editor?: Editor) {
  const copy = { ...next };
  if (editor) {
    const st = stateOf(editor);
    st.context = copy;
    st.listeners.forEach((fn) => fn(copy));
    return;
  }
  defaultState.context = copy;
  defaultState.listeners.forEach((fn) => fn(copy));
}

export function onLibraryContext(fn: (ctx: LibraryContext) => void, editor?: Editor) {
  if (!editor) {
    defaultState.listeners.add(fn);
    return () => defaultState.listeners.delete(fn);
  }
  const st = stateOf(editor);
  st.listeners.add(fn);
  // If this editor hasn't set an isolated context yet, also follow default updates.
  const onDefault = (ctx: LibraryContext) => {
    if (st.context === undefined) fn(ctx);
  };
  defaultState.listeners.add(onDefault);
  const off = () => {
    st.listeners.delete(fn);
    defaultState.listeners.delete(onDefault);
  };
  editor.on?.('destroy', off);
  return off;
}

const innerOf = (src: string, node: MjmlNode) => (node.selfClosing || node.closeStart < 0 ? '' : src.slice(node.openEnd, node.closeStart));
const find = (nodes: MjmlNode[], tag: string): MjmlNode | undefined => {
  for (const node of nodes) {
    if (node.tag === tag) return node;
    const hit = find(node.children, tag);
    if (hit) return hit;
  }
  return undefined;
};

/** Read a component file (a full MJML document) into a library entry. */
export function parseComponentFile(name: string, src: string): LibraryComponent {
  const nodes = scanMjml(src);
  const body = find(nodes, 'mj-body');
  if (!body) return { name, level: 'content', body: '' };
  const first = body.children[0];
  if (first && body.children.length === 1 && first.tag === 'mj-section' && (first.attrs['css-class'] || '').split(/\s+/).includes(CONTENT_MARKER)) {
    const column = first.children.find((c) => c.tag === 'mj-column');
    return { name, level: 'content', body: column ? innerOf(src, column).trim() : '' };
  }
  return { name, level: 'section', body: innerOf(src, body).trim() };
}

/** Wrap a fragment as a component file. */
export function componentFile(name: string, level: ComponentLevel, fragment: string) {
  const content =
    level === 'content'
      ? `<mj-section css-class="${CONTENT_MARKER}" padding="0">\n      <mj-column>\n        ${fragment}\n      </mj-column>\n    </mj-section>`
      : fragment;
  return `<mjml>\n  <mj-head>\n    <mj-title>${name.replace(/[<>&]/g, '')}</mj-title>\n  </mj-head>\n  <mj-body>\n    ${content}\n  </mj-body>\n</mjml>\n`;
}

/** The `<mj-class>` elements of a presets file. */
export function parsePresetsFile(src: string): string {
  const nodes = scanMjml(src);
  const attrs = find(nodes, 'mj-attributes');
  return attrs ? innerOf(src, attrs).trim() : '';
}

/**
 * Text styles (and any preset with per-device values) carry a class,
 * `mah-<name>`, that the Tablet/Desktop media queries target.
 */
export const STYLE_CLASS_PREFIX = 'mah-';
export const styleClassName = (name: string) => `${STYLE_CLASS_PREFIX}${name}`;

/** What a preset stores besides its base attributes. */
export interface PresetMeta {
  /** `text`: a text style (typography), shown in the Text style picker. */
  kind?: 'text';
  /**
   * Which tier the base attributes are (absent: mobile-first, as written
   * before modes existed). An email of the other mode converts it.
   */
  mode?: ResponsiveMode;
  mobile?: Record<string, string>;
  tablet?: Record<string, string>;
  desktop?: Record<string, string>;
}

/** Tag of the JSON comment in a presets file's `<mj-style>`. */
export const PRESET_META_MARKER = 'mahmail:presets';

/** Kind and Tablet/Desktop values per preset, from a presets file (`null` when the file has no meta block). */
export function parsePresetMeta(src: string): Record<string, PresetMeta> | null {
  const at = src.indexOf(PRESET_META_MARKER);
  if (at < 0) return null;
  const end = src.indexOf('*/', at);
  try {
    const body = src.slice(at + PRESET_META_MARKER.length, end < 0 ? undefined : end);
    const brace = body.indexOf('{');
    const raw = brace < 0 ? {} : JSON.parse(body.slice(brace));
    const out: Record<string, PresetMeta> = {};
    Object.keys(raw || {}).forEach((name) => {
      const m = cleanMeta(raw[name]);
      if (m) out[name] = m;
    });
    return out;
  } catch {
    return {};
  }
}

function cleanMeta(input: any): PresetMeta | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const out: PresetMeta = {};
  if (input.kind === 'text') out.kind = 'text';
  if (isResponsiveMode(input.mode) && input.mode !== 'mobile-first') out.mode = input.mode;
  TIERS.forEach((tier) => {
    const style = input[tier];
    if (!style || typeof style !== 'object') return;
    const clean: Record<string, string> = {};
    Object.keys(style).forEach((k) => {
      const v = style[k];
      if (/^[a-z-]+$/.test(k) && v !== '' && v != null) clean[k] = String(v);
    });
    if (Object.keys(clean).length) out[tier] = clean;
  });
  return Object.keys(out).length ? out : undefined;
}

/** A presets file from `<mj-class>` definitions (and their meta). */
export const BRAND_COLORS_MARKER = 'mahmail:brand-colors';

const isColor = (value: unknown): value is string => typeof value === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(value.trim());

/** Brand colors from `presets.mjml` (`/* mahmail:brand-colors [...] *\/`). */
export function parseBrandColors(src: string): string[] {
  const at = src.indexOf(BRAND_COLORS_MARKER);
  if (at < 0) return [];
  const end = src.indexOf('*/', at);
  try {
    const raw = JSON.parse(src.slice(at + BRAND_COLORS_MARKER.length, end < 0 ? undefined : end).trim() || '[]');
    return cleanColors(Array.isArray(raw) ? raw : []);
  } catch {
    return [];
  }
}

/** Valid, distinct (case-insensitive) colors, in order. */
export function cleanColors(colors: unknown[]): string[] {
  const seen = new Set<string>();
  return colors.filter(isColor).map((c) => c.trim()).filter((c) => !seen.has(c.toLowerCase()) && seen.add(c.toLowerCase()));
}

export function presetsFile(classes: string, meta: Record<string, PresetMeta> = {}, brandColors: string[] = []) {
  // `*/` would end the comment early; `\/` is a valid JSON escape for `/`.
  const json = JSON.stringify(meta, null, 2).replace(/\*\//g, '*\\/').replace(/<\//g, '<\\/');
  const colors = cleanColors(brandColors);
  const brand = colors.length ? `/* ${BRAND_COLORS_MARKER} ${JSON.stringify(colors)} */\n` : '';
  return `<mjml>\n  <mj-head>\n    <mj-attributes>\n${classes
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => `      ${l.trim()}`)
    .join('\n')}\n    </mj-attributes>\n    <mj-style>\n${brand}/* ${PRESET_META_MARKER} Tablet/Desktop values and kinds, written by mahMail\n${json}\n*/\n    </mj-style>\n  </mj-head>\n  <mj-body></mj-body>\n</mjml>\n`;
}

export interface Preset {
  name: string;
  /** Base attributes (the base tier of `mode`). */
  attrs: Record<string, string>;
  kind?: 'text';
  /** Base tier of `attrs`; absent = mobile-first. */
  mode?: ResponsiveMode;
  /** Per-tier values (media queries on the `mah-` class). */
  tiers?: TierOverrides;
}

export const presetMode = (p: { mode?: ResponsiveMode }): ResponsiveMode => p.mode ?? 'mobile-first';

/** The preset written for an email of `mode` (same values on every tier). */
export function presetIn(p: Preset, mode: ResponsiveMode): Preset {
  if (presetMode(p) === mode || !hasTiers(p)) return mode === 'mobile-first' ? p : { ...p, mode };
  const { base, tiers } = convertTiers(p.attrs, p.tiers, presetMode(p), mode);
  const out: Preset = { ...p, attrs: base, mode };
  if (Object.keys(tiers).length) out.tiers = tiers;
  else delete out.tiers;
  if (mode === 'mobile-first') delete out.mode;
  return out;
}

export const isTextStyle = (p: Preset) => p.kind === 'text';

const hasTiers = (p: { tiers?: TierOverrides }) => !!p.tiers && TIERS.some((t) => Object.keys(p.tiers![t] || {}).length);
/** Presets that need their `mah-` class (text styles, per-device values). */
const needsClass = (p: Preset) => isTextStyle(p) || hasTiers(p);

/** Parsed presets per library context (contexts are replaced, never mutated). */
const parsedPresets = new WeakMap<LibraryContext, Preset[]>();

export function listPresets(classes?: string, editor?: Editor, meta?: Record<string, PresetMeta>): Preset[] {
  if (classes === undefined && meta === undefined) {
    const ctx = getLibraryContext(editor);
    let hit = parsedPresets.get(ctx);
    if (!hit) parsedPresets.set(ctx, (hit = parsePresetList(ctx.presets ?? '', ctx.presetMeta ?? {})));
    return hit;
  }
  return parsePresetList(classes ?? getLibraryContext(editor).presets ?? '', meta ?? {});
}

function parsePresetList(src: string, metas: Record<string, PresetMeta>): Preset[] {
  return scanMjml(`<mj-attributes>${src}</mj-attributes>`)[0]
    .children.filter((n) => n.tag === 'mj-class' && n.attrs.name)
    .map((n) => {
      // Values come back as written (escaped): decode, or every save would
      // escape them again (`&quot;` → `&amp;quot;`).
      const decoded = Object.fromEntries(Object.entries(n.attrs).map(([k, v]) => [k, decodeAttrValue(String(v))]));
      const { name, ...attrs } = decoded;
      // The `mah-` class is derived from the name: not a preset value.
      if (attrs['css-class']) {
        const rest = attrs['css-class'].split(/\s+/).filter((c) => c && c !== styleClassName(name)).join(' ');
        rest ? (attrs['css-class'] = rest) : delete attrs['css-class'];
      }
      const m = Object.prototype.hasOwnProperty.call(metas, name) ? metas[name] : undefined;
      const preset: Preset = { name, attrs };
      if (m?.kind) preset.kind = m.kind;
      if (m?.mode) preset.mode = m.mode;
      const tiers: TierOverrides = {};
      TIERS.forEach((t) => m?.[t] && (tiers[t] = { ...m[t] }));
      if (Object.keys(tiers).length) preset.tiers = tiers;
      return preset;
    });
}

const decodeAttrValue = (v: string) =>
  v.replace(/&(quot|lt|gt|#39|apos|amp);/g, (_m, e: string) => ({ quot: '"', lt: '<', gt: '>', '#39': "'", apos: "'", amp: '&' })[e]!);
const escAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function presetsToClasses(presets: Preset[]) {
  return presets
    .map((p) => {
      const attrs = { ...p.attrs };
      if (needsClass(p)) attrs['css-class'] = [styleClassName(p.name), attrs['css-class']].filter(Boolean).join(' ');
      return `<mj-class name="${escAttr(p.name)}"${Object.keys(attrs).map((k) => ` ${k}="${escAttr(attrs[k])}"`).join('')} />`;
    })
    .join('\n');
}

/** The meta block for a presets file (only presets that have any). */
export function presetsMeta(presets: Preset[]): Record<string, PresetMeta> {
  const out: Record<string, PresetMeta> = {};
  presets.forEach((p) => {
    const m = cleanMeta({ kind: p.kind, mode: p.mode, ...(p.tiers || {}) });
    if (m) out[p.name] = m;
  });
  return out;
}

/** Preset names an element uses (its `mj-class`). */
export const presetNamesOf = (cmp: { getAttributes(): Record<string, any> }) =>
  String(cmp.getAttributes()['mj-class'] || '').split(/\s+/).filter(Boolean);

/**
 * Values the element's presets give it at `tier` (MJML: later classes in
 * `mj-class` win; each preset's tiers cascade out from its base). The same
 * in either mode.
 */
export function presetValuesAt(names: string[], tier: Tier, editor?: Editor, presets?: Preset[]): Record<string, string> {
  if (!names.length) return {};
  const all = presets ?? listPresets(undefined, editor);
  const out: Record<string, string> = {};
  names.forEach((name) => {
    const p = all.find((x) => x.name === name);
    if (!p) return;
    Object.assign(out, resolveAt(p.attrs, p.tiers, tier, presetMode(p)));
  });
  delete out['css-class'];
  return out;
}

export type { OverrideTier };

const REF_RE = new RegExp(`<${COMPONENT_TAG}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${COMPONENT_TAG}>)`, 'g');
const refOf = (attrs: string) => /\bref\s*=\s*"([^"]*)"/.exec(attrs)?.[1] ?? /\bref\s*=\s*'([^']*)'/.exec(attrs)?.[1] ?? '';


/** An instance's own attributes (everything but `ref`): what it overrides. */
export function instanceOverrides(attrs: string): Record<string, string> {
  const out: Record<string, string> = {};
  attrs.replace(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (m, name: string, dq?: string, sq?: string) => {
    if (name !== 'ref') out[name] = decodeAttrValue(dq ?? sq ?? '');
    return m;
  });
  return out;
}

/** Roots that take a section's `max-width` when an instance sets `width`. */
const WIDE_ROOTS = new Set(['mj-section']);

/**
 * Per-instance overrides: the instance's attributes go on every top-level
 * element of the component (they win; `css-class` adds). On a section,
 * `width` is its max width. Template code between the roots is untouched.
 */
export function applyInstanceOverrides(body: string, overrides: Record<string, string>): string {
  const names = Object.keys(overrides);
  if (!names.length) return body;
  const roots = scanMjml(body).filter((n) => !n.parent && n.tag !== 'mj-raw' && n.tag.startsWith('mj'));
  let out = body;
  // Back to front: offsets stay valid.
  roots
    .slice()
    .reverse()
    .forEach((node) => {
      const attrs: Record<string, string> = {};
      Object.keys(node.attrs).forEach((k) => (attrs[k] = decodeAttrValue(node.attrs[k])));
      names.forEach((name) => {
        const value = overrides[name];
        const key = name === 'width' && WIDE_ROOTS.has(node.tag) ? 'max-width' : name;
        attrs[key] = key === 'css-class' && attrs[key] ? `${attrs[key]} ${value}` : value;
      });
      const open = `<${node.tag}${Object.keys(attrs)
        .map((k) => ` ${k}="${escAttr(attrs[k])}"`)
        .join('')}${node.selfClosing ? ' />' : '>'}`;
      out = out.slice(0, node.start) + open + out.slice(node.openEnd);
    });
  return out;
}

/** Replace component references with their MJML (nested up to 5 levels). */
export function expandComponents(src: string, components?: Record<string, LibraryComponent>, depth = 0, editor?: Editor): string {
  const map = components ?? getLibraryContext(editor).components ?? {};
  if (depth > 5 || src.indexOf(`<${COMPONENT_TAG}`) < 0) return src;
  return src.replace(REF_RE, (_m, attrs: string) => {
    const ref = refOf(attrs);
    // Own keys only: ref="toString" isn't a component.
    const cmp = Object.prototype.hasOwnProperty.call(map, ref) ? map[ref] : undefined;
    if (!cmp?.body) return `<mj-raw><!-- missing component: ${ref.replace(/--/g, '')} --></mj-raw>`;
    return expandComponents(applyInstanceOverrides(cmp.body, instanceOverrides(attrs)), map, depth + 1);
  });
}

/** How an editor's email is responsive (set by the responsive module). */
const modeResolvers = new WeakMap<Editor, () => ResponsiveMode>();
export const setModeResolver = (editor: Editor, fn: () => ResponsiveMode) => modeResolvers.set(editor, fn);

/** The email's mode: the editor's, else the source's meta, else the default. */
export function documentMode(src: string, editor?: Editor): ResponsiveMode {
  const fromEditor = editor && modeResolvers.get(editor);
  if (fromEditor) return fromEditor();
  if (src.includes(RESPONSIVE_MARKER)) return parseMeta(src)?.mode ?? DEFAULT_MODE;
  return DEFAULT_MODE;
}

/** `<mj-class>` definitions written for `mode` (cached per context). */
const classesByMode = new WeakMap<object, Map<string, string>>();
function classesFor(classes: string, metas: Record<string, PresetMeta> | undefined, mode: ResponsiveMode, cacheKey?: object): string {
  if (!metas || !classes.trim()) return classes;
  const cache = cacheKey ? classesByMode.get(cacheKey) || new Map<string, string>() : null;
  const key = `${mode}\n${classes}`;
  const hit = cache?.get(key);
  if (hit !== undefined) return hit;
  const list = parsePresetList(classes, metas);
  const out = list.some((p) => hasTiers(p) && presetMode(p) !== mode) ? presetsToClasses(list.map((p) => presetIn(p, mode))) : classes;
  if (cache && cacheKey) {
    cache.set(key, out);
    classesByMode.set(cacheKey, cache);
  }
  return out;
}

/**
 * Put the presets in the document's `<mj-attributes>` (first, so the email's
 * own win), written for the email's mode: a desktop-first email inlines its
 * text styles' Desktop values.
 */
export function injectPresets(src: string, presets?: string, editor?: Editor, presetMeta?: Record<string, PresetMeta>): string {
  const ctx = getLibraryContext(editor);
  const raw = presets ?? ctx.presets ?? '';
  if (!raw.trim() || !/<mjml\b/.test(src)) return src;
  const metas = presetMeta ?? (presets === undefined ? ctx.presetMeta : undefined);
  // Another email's library (thumbnails, history): its own meta says its mode.
  const mode = documentMode(src, presets === undefined ? editor : undefined);
  const classes = classesFor(raw, metas, mode, presets === undefined ? ctx : undefined);
  const block = `<mj-attributes>${classes}</mj-attributes>`;
  const head = /<mj-head\b[^>]*>/.exec(src);
  if (head) return src.slice(0, head.index + head[0].length) + block + src.slice(head.index + head[0].length);
  const root = /<mjml\b[^>]*>/.exec(src)!;
  return src.slice(0, root.index + root[0].length) + `<mj-head>${block}</mj-head>` + src.slice(root.index + root[0].length);
}

/**
 * The open email's own `<mj-attributes>` content (mj-all, mj-class, per-tag
 * defaults). The canvas compiles one element at a time without the head, so
 * these are added to every compile that has no head of its own; a full
 * document (export, preview) already carries them.
 */
export const getDocumentAttributes = (editor?: Editor) =>
  editor ? editorStates.get(editor)?.documentAttributes ?? '' : defaultState.documentAttributes;
export function setDocumentAttributes(next: string, editor?: Editor) {
  const val = next || '';
  if (editor) stateOf(editor).documentAttributes = val;
  else defaultState.documentAttributes = val;
}

function injectDocumentAttributes(src: string, docAttrs: string): string {
  if (!docAttrs.trim() || /<mj-head\b/.test(src)) return src;
  const root = /<mjml\b[^>]*>/.exec(src);
  if (!root) return src;
  const at = root.index + root[0].length;
  return `${src.slice(0, at)}<mj-head><mj-attributes>${docAttrs}</mj-attributes></mj-head>${src.slice(at)}`;
}

/** Everything the library adds before MJML compiles. */
export function expandLibrary(src: string, editor?: Editor): string {
  // Presets go first in <mj-attributes>, so the email's own attributes win.
  const ctx = getLibraryContext(editor);
  const docAttrs = getDocumentAttributes(editor);
  return injectPresets(injectDocumentAttributes(expandComponents(src, ctx.components || {}), docAttrs), undefined, editor);
}

/** A number from an HTML attribute (`width="120"`), or undefined. */
const attrNumber = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}=["']?(\\d+(?:\\.\\d+)?)(?:px)?["'\\s>]`, 'i').exec(tag);
  return m ? Number(m[1]) : undefined;
};

/**
 * Project-relative image paths → canvas URLs (exports keep the paths).
 *
 * `cid:` references (`cid:logo`, imported emails) show their project image
 * (`assets/logo.png`); until that file exists, a labelled placeholder of
 * the image's size. Canvas and previews only: the source keeps `cid:logo`.
 */
export function resolveAssets(html: string, editor?: Editor): string {
  const { assetUrl } = getLibraryContext(editor);
  const has = (path: string) => !!assetUrl?.(path);
  const cidUrl = (ref: string) => {
    const path = assetUrl && assetForCid(ref, has);
    return (path && assetUrl!(path)) || undefined;
  };
  if (/cid:/i.test(html)) {
    html = html
      // Images: the placeholder takes the <img>'s own size.
      .replace(/<img\b[^>]*>/gi, (tag) =>
        tag.replace(/(\ssrc=)(["'])(cid:[^"']+)\2/i, (_m, a, q, ref) => `${a}${q}${cidUrl(ref) || cidPlaceholder(ref, attrNumber(tag, 'width'), attrNumber(tag, 'height'))}${q}`),
      )
      .replace(/(\s(?:src|background)=["'])(cid:[^"']+)(["'])/gi, (_m, a, ref, z) => `${a}${cidUrl(ref) || cidPlaceholder(ref)}${z}`)
      .replace(/url\((['"]?)(cid:[^'")]+)\1\)/gi, (_m, q, ref) => `url(${q}${cidUrl(ref) || cidPlaceholder(ref)}${q})`);
  }
  if (!assetUrl) return html;
  return html.replace(/(\s(?:src|background|href)=["'])(\.?\/?assets\/[^"']+)(["'])/g, (m, a, path, z) => {
    const url = assetUrl(path.replace(/^\.?\//, ''));
    return url ? `${a}${url}${z}` : m;
  }).replace(/url\((['"]?)(\.?\/?assets\/[^'")]+)\1\)/g, (m, q, path) => {
    const url = assetUrl(path.replace(/^\.?\//, ''));
    return url ? `url(${q}${url}${q})` : m;
  });
}

/** The URL a thumbnail shows for an image source (`cid:` → project image or placeholder). */
export function displayAssetUrl(src: string, editor?: Editor, width?: number, height?: number): string {
  if (!/^\s*cid:/i.test(src)) {
    const { assetUrl } = getLibraryContext(editor);
    return (/^\.?\/?assets\//.test(src) && assetUrl?.(src.replace(/^\.?\//, ''))) || src;
  }
  const { assetUrl } = getLibraryContext(editor);
  const path = assetUrl && assetForCid(src, (p) => !!assetUrl(p));
  return (path && assetUrl!(path)) || cidPlaceholder(src, width, height);
}

/**
 * What the app can do with the library (set by the workspace). The Design
 * panel shows preset controls only when actions are available.
 */
export interface LibraryActions {
  savePreset(preset: Preset): Promise<void>;
  deletePreset(name: string): Promise<void>;
  /** Presets of the shared library (not yet in the project). */
  globalPresets(): Promise<Preset[]>;
  /** A preset is applied: copy it into the project if it came from the library. */
  usePreset(preset: Preset): Promise<void>;
  /** Make a component from MJML (the selection); resolves with its name. */
  createComponent?(name: string, level: ComponentLevel, fragment: string): Promise<string>;
  /** Make a `.mah` component (`components/<name>.mah`) from source; resolves with its file name. */
  createMahComponent?(name: string, src: string): Promise<string>;
  /** Store the project's brand colors (in `presets.mjml`). */
  saveBrandColors?(colors: string[]): Promise<void>;
}

export const getLibraryActions = (editor?: Editor): LibraryActions | null => {
  if (editor) {
    const st = editorStates.get(editor);
    if (st && st.actions !== undefined) return st.actions;
  }
  return defaultState.actions;
};
export function setLibraryActions(next: LibraryActions | null, editor?: Editor) {
  if (editor) stateOf(editor).actions = next;
  else defaultState.actions = next;
}
