/**
 * One-way MJML → .mah importer (uses the MJML XML parser in `libs/mjml/`).
 *
 * Converts standard MJML and mahMail's extended tags (`mah-row`, `mah-box`,
 * `mah-dot`, `mj-icon-card`, `mj-component`, `mah-if`/`mah-each`, `<!--[vm …]-->`,
 * responsive meta, dark mode, visibility) into clean, canonical `.mah` source.
 */
import { MJMLJsonObject, MJMLParser, components as mjmlComponents } from 'mjml-browser';
import { MAH_DARK, darkModeCss, parseDarkCss } from '../darkMode';
import type { Preset } from '../library/context';
import {
  Breakpoints,
  DESKTOP_FIRST_BREAKPOINTS,
  ResponsiveMode,
  Tier,
  mediaQueryFor,
  overrideTiersOf,
} from '../responsive/breakpoints';
import { ResponsiveMeta, handWrittenCss, parseMeta } from '../responsive/css';
import { VISIBILITY_MARKER } from '../responsive/visibility';
import { protectTemplates, vmCode } from '../templating/transform';
import { velocity } from '../templating/velocity';
import { MahAttr, MahElement, MahNode, componentTagFor, el, text } from './ast';
import { CssAtRule, CssItem, CssRule, Decl, parseCss, printCss, printStyle } from './css';
import { formatMah, printMah } from './format';

export interface ImportMjmlOptions {
  /** Project presets (`presets.mjml`) so `mj-class` names stay semantic classes. */
  presets?: Preset[];
  /** Stylesheet `<link rel="stylesheet" href="…">` to include in `<head>`. */
  stylesheetHref?: string;
  /** Map MJML `<mj-component ref="Name">` → relative `.mah` path (e.g. `../components/Name.mah`). */
  componentMap?: Record<string, string>;
  /** Convert as a component fragment (no `<head>` / `<body>`). */
  isComponent?: boolean;
  /** Default email width if `<mj-body width>` is absent (default 600). */
  defaultWidth?: number;
}

export interface ImportMjmlResult {
  mah: string;
  warnings: string[];
}

const CSS_MAP: Record<string, string> = {
  'background-color': 'background-color',
  'container-background-color': 'background-color',
  color: 'color',
  'font-family': 'font-family',
  'font-size': 'font-size',
  'font-weight': 'font-weight',
  'font-style': 'font-style',
  'line-height': 'line-height',
  'letter-spacing': 'letter-spacing',
  'text-decoration': 'text-decoration',
  'text-transform': 'text-transform',
  'text-align': 'text-align',
  border: 'border',
  'border-top': 'border-top',
  'border-right': 'border-right',
  'border-bottom': 'border-bottom',
  'border-left': 'border-left',
  'border-radius': 'border-radius',
  padding: 'padding',
  'padding-top': 'padding-top',
  'padding-right': 'padding-right',
  'padding-bottom': 'padding-bottom',
  'padding-left': 'padding-left',
};

const BLOCK_HTML_RE = /<(?:div|p|ul|ol|li|table|h[1-6]|blockquote|hr|pre)\b/i;

const cleanPx = (v?: string): string | undefined => {
  if (!v) return undefined;
  const s = String(v).trim();
  return s || undefined;
};

const numPx = (v?: string): number | undefined => {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/i.exec(String(v ?? ''));
  return m ? Math.round(Number(m[1])) : undefined;
};

const attrsToDecls = (attrs: Record<string, string>, keys: string[]): Decl[] => {
  const decls: Decl[] = [];
  keys.forEach((k) => {
    const val = cleanPx(attrs[k]);
    if (!val) return;
    const prop = k === 'align' ? 'text-align' : CSS_MAP[k] || k;
    const idx = decls.findIndex((d) => d.prop === prop);
    if (idx >= 0) decls[idx] = { prop, value: val, important: false };
    else decls.push({ prop, value: val, important: false });
  });
  return decls;
};

const mergeDecls = (...lists: Decl[][]): Decl[] => {
  const out: Decl[] = [];
  for (const list of lists) {
    for (const d of list) {
      if (!d.value) continue;
      const idx = out.findIndex((x) => x.prop === d.prop);
      if (idx >= 0) out[idx] = d;
      else out.push(d);
    }
  }
  return out;
};

const makeAttrs = (pairs: [string, string | null | undefined][]): MahAttr[] => {
  const out: MahAttr[] = [];
  for (const [name, value] of pairs) {
    if (value === undefined || value === '') continue;
    out.push({ name, value });
  }
  return out;
};

/** CSS declarations for an MJML class / preset (used for `<mj-class>` and `presetsToScss`). */
function mjClassDecls(attrs: Record<string, string>): Decl[] {
  const decls: Decl[] = [];
  const add = (prop: string, value?: string) => {
    const v = cleanPx(value);
    if (!v) return;
    const i = decls.findIndex((d) => d.prop === prop);
    if (i >= 0) decls[i] = { prop, value: v, important: false };
    else decls.push({ prop, value: v, important: false });
  };
  add('font-family', attrs['font-family']);
  add('font-size', attrs['font-size']);
  add('line-height', attrs['line-height']);
  add('font-weight', attrs['font-weight']);
  add('font-style', attrs['font-style']);
  add('letter-spacing', attrs['letter-spacing']);
  add('text-transform', attrs['text-transform']);
  add('text-decoration', attrs['text-decoration']);
  add('color', attrs.color);
  add('background-color', attrs['background-color'] || attrs['container-background-color']);
  add('border', attrs.border);
  add('border-radius', attrs['border-radius']);
  if (attrs['inner-padding'] !== undefined) {
    // Card/box preset: MJML `padding` is outer margin, `inner-padding` is inner padding.
    add('padding', attrs['inner-padding']);
    add('margin', attrs.padding);
  } else {
    add('padding', attrs.padding);
  }
  add('text-align', attrs['text-align'] || attrs.align);
  return decls;
}

/** Convert MJML responsive override attributes into CSS declarations. */
function overrideDecls(attrs: Record<string, string>, tag?: string): Decl[] {
  const decls: Decl[] = [];
  const add = (prop: string, value?: string) => {
    const v = cleanPx(value);
    if (v) decls.push({ prop, value: v, important: false });
  };
  Object.entries(attrs).forEach(([k, v]) => {
    if (!v) return;
    if (k === 'align') add('text-align', v);
    else if (k === 'inner-padding') add('padding', v);
    else if (k === 'width' || k === 'height' || k === 'max-width') add(k, v);
    else if (k === 'layout' && v === 'row') {
      add('display', 'table');
      add('width', '100%');
    } else if (k === 'layout' && v === 'stack') {
      add('display', 'block');
      add('width', '100%');
    } else if (CSS_MAP[k]) {
      // On mj-text, padding/margin stays padding unless box-like.
      if (tag === 'mj-button' && k === 'padding') add('margin', v);
      else add(CSS_MAP[k], v);
    }
  });
  return decls;
}

/**
 * Convert a project's MJML `presets.mjml` (brand colors + `<mj-class>` presets
 * + per-tier text styles) into `.mah` `styles/tokens.scss` and `styles/system.scss`.
 */
export function presetsToScss(
  presets: Preset[],
  brandColors: string[] = [],
  breakpoints: Breakpoints = DESKTOP_FIRST_BREAKPOINTS,
  mode: ResponsiveMode = 'desktop-first',
): { tokensScss: string; systemScss: string } {
  const tokenLines: string[] = ['// Brand tokens (imported from MJML presets).', ''];
  if (brandColors.length) {
    tokenLines.push('// Palette');
    brandColors.forEach((c, i) => tokenLines.push(`$brand-${i + 1}: ${c};`));
    tokenLines.push('');
  }
  tokenLines.push('// Spacing');
  tokenLines.push('$space-xs: 8px;');
  tokenLines.push('$space-sm: 16px;');
  tokenLines.push('$space-md: 24px;');
  tokenLines.push('$space-lg: 32px;');
  tokenLines.push('$space-xl: 40px;');
  tokenLines.push('');
  tokenLines.push('// Breakpoints');
  tokenLines.push(`$bp-tablet: ${breakpoints.desktop - 1}px;`);
  tokenLines.push(`$bp-mobile: ${breakpoints.tablet - 1}px;`);

  const baseRules: CssItem[] = [];
  const tierMedia = new Map<Tier, CssRule[]>();
  const tiers = overrideTiersOf(mode);

  presets.forEach((p) => {
    const cls = `.${p.name}`;
    const decls = mjClassDecls(p.attrs || {});
    if (decls.length) baseRules.push({ type: 'rule', selector: cls, decls });
    if (p.tiers) {
      tiers.forEach((tier) => {
        const tAttrs = p.tiers?.[tier];
        if (!tAttrs) return;
        const tDecls = overrideDecls(tAttrs);
        if (!tDecls.length) return;
        const arr = tierMedia.get(tier) || (tierMedia.set(tier, []), tierMedia.get(tier)!);
        arr.push({ type: 'rule', selector: cls, decls: tDecls });
      });
    }
  });

  const mediaItems: CssItem[] = [];
  tiers.forEach((tier) => {
    const rules = tierMedia.get(tier);
    if (!rules?.length) return;
    const mq = mediaQueryFor(tier, breakpoints, mode).replace(/^only screen and\s+/i, '');
    mediaItems.push({ type: 'at', name: 'media', prelude: mq, rules });
  });

  const sysParts = [
    '// Shared email styles (imported from MJML presets).',
    "@use 'tokens' as *;",
    '',
    printCss([...baseRules, ...mediaItems]),
  ];
  return {
    tokensScss: tokenLines.join('\n').trimEnd() + '\n',
    systemScss: sysParts.filter((x, i) => i < 3 || x).join('\n').trimEnd() + '\n',
  };
}

/** Extract clean class list from `mj-class` and `css-class`. */
function classNamesOf(attrs: Record<string, string>): string[] {
  const out: string[] = [];
  const add = (raw?: string) =>
    String(raw || '')
      .split(/\s+/)
      .filter(Boolean)
      .forEach((c) => !out.includes(c) && out.push(c));
  add(attrs['mj-class']);
  add(attrs['css-class']);
  return out;
}

/** Wrap a fragment (component or body snippet) in `<mjml><mj-body>` so MJMLParser can parse it. */
function ensureMjmlEnvelope(src: string): string {
  const cleaned = src.replace(/^\uFEFF/, '');
  if (/<mjml[\s>]/i.test(cleaned)) return cleaned;
  if (/<mj-body[\s>]/i.test(cleaned)) return `<mjml>\n${cleaned}\n</mjml>`;
  return `<mjml>\n<mj-body>\n${cleaned}\n</mj-body>\n</mjml>`;
}

/**
 * Convert an MJML document (or component fragment) into canonical `.mah` source.
 */
export function importMjmlToMah(mjml: string, opts: ImportMjmlOptions = {}): ImportMjmlResult {
  const warnings: string[] = [];
  const cleaned = mjml.replace(/^\uFEFF/, '');
  // Extract any leading Velocity lines before `<mjml>` before XML parsing.
  const leading: MahNode[] = [];
  let xmlInput = cleaned;
  const mjmlStart = cleaned.search(/<mjml[\s>]/i);
  if (mjmlStart > 0) {
    const before = cleaned.slice(0, mjmlStart);
    before.split('\n').forEach((line) => {
      const t = line.trim();
      if (!t) return;
      const code = vmCode(t);
      if (code !== null) leading.push({ type: 'directive', value: code });
      else if (t.startsWith('#')) leading.push({ type: 'directive', value: t });
      else if (/^<!--[\s\S]*-->$/.test(t)) leading.push({ type: 'comment', value: t });
    });
    xmlInput = cleaned.slice(mjmlStart);
  }
  const envelope = ensureMjmlEnvelope(xmlInput);
  // Protect bare Velocity directives, <!--[vm ...]--> comments, and file-start directives
  // so MJMLParser keeps every directive in exact child order.
  const protectedXml = protectTemplates(envelope, velocity);

  let root: MJMLJsonObject;
  try {
    root = MJMLParser(protectedXml, {
      components: mjmlComponents,
      keepComments: true,
      addEmptyAttributes: true,
      convertBooleans: false,
    });
  } catch (err: any) {
    warnings.push(`Could not parse MJML cleanly: ${String(err?.message || err)}`);
    return { mah: `<raw>${mjml.trim()}</raw>\n`, warnings };
  }

  const headNode = (root.children || []).find((c) => c.tagName === 'mj-head');
  const bodyNode = (root.children || []).find((c) => c.tagName === 'mj-body');

  // Also collect any file-start markers placed inside the tree by protectTemplates.
  const collectLeading = (list: MJMLJsonObject[] = []) => {
    list.forEach((n) => {
      if (n.tagName === 'mj-raw' && n.attributes?.['data-tpl'] && n.attributes?.position === 'file-start') {
        leading.push({ type: 'directive', value: decodeURIComponent(String(n.attributes['data-tpl'])) });
      } else if (n.children?.length) {
        collectLeading(n.children);
      }
    });
  };
  collectLeading(root.children);

  // Head metadata & styles.
  let title = '';
  let preheader = '';
  let breakpointPx: number | undefined;
  const fontLinks: string[] = [];
  const allDefaults: Record<string, string> = {};
  const tagDefaults: Record<string, Record<string, string>> = {};
  const mjClassMap = new Map<string, Record<string, string>>();
  const headClassRules: CssRule[] = [];
  const authorCssItems: CssItem[] = [];
  let darkCss = '';
  let respMeta: ResponsiveMeta | null = null;
  let needFluidMobile = false;

  // Register project presets so mj-class layout attributes (like gap/inner-padding) resolve.
  (opts.presets || []).forEach((p) => {
    mjClassMap.set(p.name, { ...(p.attrs || {}) });
  });

  const parseHeadStyle = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    // Generated dark mode block → convert to .mah dark mode block.
    const dark = parseDarkCss(trimmed);
    if (dark) {
      darkCss = darkModeCss(dark, MAH_DARK);
      return;
    }
    // Generated responsive block → extract structured meta + any hand-written author CSS.
    const meta = parseMeta(trimmed);
    if (meta) {
      respMeta = meta;
      const extra = handWrittenCss(trimmed, '').trim();
      // Keep only non-mjr rules if any hand-written CSS was mixed in.
      if (extra) {
        parseCss(extra).forEach((it) => {
          if (it.type === 'rule' && !it.selector.includes('.mjr-')) authorCssItems.push(it);
        });
      }
      return;
    }
    // Generated visibility block → keep its media rules directly (works on classes as-is).
    if (trimmed.includes(VISIBILITY_MARKER)) {
      authorCssItems.push(...parseCss(trimmed));
      return;
    }
    // Regular author `<mj-style>`.
    authorCssItems.push(...parseCss(trimmed));
  };

  (headNode?.children || []).forEach((n) => {
    const attrs = n.attributes || {};
    if (n.tagName === 'mj-title') {
      title = (n.content || '').trim();
    } else if (n.tagName === 'mj-preview') {
      preheader = (n.content || '').trim();
    } else if (n.tagName === 'mj-breakpoint') {
      breakpointPx = numPx(attrs.width);
    } else if (n.tagName === 'mj-font') {
      if (attrs.href) fontLinks.push(String(attrs.href));
    } else if (n.tagName === 'mj-style') {
      parseHeadStyle(n.content || '');
    } else if (n.tagName === 'mj-attributes') {
      (n.children || []).forEach((a) => {
        const aAttrs = a.attributes || {};
        if (a.tagName === 'mj-all') {
          Object.assign(allDefaults, aAttrs);
        } else if (a.tagName === 'mj-class') {
          const name = String(aAttrs.name || '').trim();
          if (!name) return;
          const rest: Record<string, string> = {};
          Object.entries(aAttrs).forEach(([k, v]) => k !== 'name' && v !== '' && (rest[k] = String(v)));
          mjClassMap.set(name, { ...(mjClassMap.get(name) || {}), ...rest });
          // Only emit a <style> rule if not already supplied by opts.presets (which lives in system.scss).
          if (!opts.presets?.some((p) => p.name === name)) {
            const decls = mjClassDecls(rest);
            if (decls.length) headClassRules.push({ type: 'rule', selector: `.${name}`, decls });
          }
        } else if (a.tagName) {
          tagDefaults[a.tagName] = { ...(tagDefaults[a.tagName] || {}), ...aAttrs };
        }
      });
    }
  });

  // Track which MJML tag each responsive class belongs to (for accurate CSS conversion).
  const tagByRespClass = new Map<string, string>();
  const resolveAttrs = (node: MJMLJsonObject): Record<string, string> => {
    const own = node.attributes || {};
    const merged: Record<string, string> = { ...allDefaults, ...(tagDefaults[node.tagName] || {}) };
    String(own['mj-class'] || '')
      .split(/\s+/)
      .filter(Boolean)
      .forEach((cls) => {
        const def = mjClassMap.get(cls);
        if (def) Object.assign(merged, def);
      });
    Object.entries(own).forEach(([k, v]) => {
      if (v !== '' && v !== undefined) merged[k] = String(v);
    });
    return merged;
  };

  /** Own attributes that aren't already defined verbatim by the element's `mj-class`es. */
  const ownNonClassAttrs = (node: MJMLJsonObject): Record<string, string> => {
    const own = node.attributes || {};
    const fromClass: Record<string, string> = {};
    String(own['mj-class'] || '')
      .split(/\s+/)
      .filter(Boolean)
      .forEach((cls) => {
        const def = mjClassMap.get(cls);
        if (def) Object.assign(fromClass, def);
      });
    const out: Record<string, string> = {};
    // Apply tag/all defaults that aren't in mj-class, then own overrides.
    const base = { ...allDefaults, ...(tagDefaults[node.tagName] || {}) };
    Object.entries(base).forEach(([k, v]) => {
      if (v !== '' && v !== undefined && !(k in fromClass)) out[k] = String(v);
    });
    Object.entries(own).forEach(([k, v]) => {
      if (v !== '' && v !== undefined) out[k] = String(v);
    });
    return out;
  };

  const recordRespClasses = (node: MJMLJsonObject) => {
    classNamesOf(node.attributes || {}).forEach((c) => {
      if (respMeta?.overrides[c]) tagByRespClass.set(c, node.tagName);
    });
  };

  const isDirectiveRaw = (n: MJMLJsonObject) =>
    n.tagName === 'mj-raw' && (!!n.attributes?.['data-tpl'] || vmCode((n.content || '').trim()) !== null);

  const convertChildren = (nodes: MJMLJsonObject[] = [], insideWrapper = false): MahNode[] => {
    const out: MahNode[] = [];
    for (const n of nodes) {
      out.push(...convertNode(n, insideWrapper));
    }
    return out;
  };

  const convertNode = (node: MJMLJsonObject, insideWrapper = false): MahNode[] => {
    recordRespClasses(node);
    const tag = node.tagName;
    const own = node.attributes || {};
    const eff = resolveAttrs(node);
    const diff = ownNonClassAttrs(node);
    const classes = classNamesOf(own);
    const classAttr = classes.length ? classes.join(' ') : undefined;

    // Velocity markers and raw HTML.
    if (tag === 'mj-raw') {
      if (own['data-tpl']) {
        if (own.position === 'file-start') return [];
        return [{ type: 'directive', value: decodeURIComponent(String(own['data-tpl'])) }];
      }
      const raw = (node.content || '').trim();
      if (!raw) return [];
      const code = vmCode(raw);
      if (code !== null) return [{ type: 'directive', value: code }];
      if (/^<!--[\s\S]*-->$/.test(raw)) return [{ type: 'comment', value: raw }];
      return [el('raw', [], [text(raw)])];
    }

    // Visual logic wrappers (`mah-if`, `mah-elseif`, `mah-else`, `mah-each`).
    if (tag === 'mah-if') {
      const code = String(own.code || '#if($condition)');
      const out: MahNode[] = [{ type: 'directive', value: code }];
      for (const ch of node.children || []) {
        if (ch.tagName === 'mah-elseif') {
          out.push({ type: 'directive', value: String(ch.attributes?.code || '#elseif($condition)') });
          out.push(...convertChildren(ch.children, insideWrapper));
        } else if (ch.tagName === 'mah-else') {
          out.push({ type: 'directive', value: '#else' });
          out.push(...convertChildren(ch.children, insideWrapper));
        } else {
          out.push(...convertNode(ch, insideWrapper));
        }
      }
      out.push({ type: 'directive', value: '#end' });
      return out;
    }
    if (tag === 'mah-each') {
      const code = String(own.code || '#foreach($item in $items)');
      return [
        { type: 'directive', value: code },
        ...convertChildren(node.children, insideWrapper),
        { type: 'directive', value: '#end' },
      ];
    }

    // Linked component → `<Name />` (or `<include src>`).
    if (tag === 'mj-component') {
      const ref = String(own.ref || '').trim();
      if (!ref) return [];
      const mapped = opts.componentMap?.[ref] || (opts.isComponent ? `./${ref}.mah` : `../components/${ref}.mah`);
      // `<Footer />` by name when the file sits where name lookup finds it.
      const tag = /^(\.\.\/components\/|\.\/)?[^/]+\.mah$/.test(mapped) ? componentTagFor(mapped) : null;
      if (opts.componentMap && !opts.componentMap[ref]) {
        warnings.push(`Component "${ref}" not found in project; wrote ${tag ? `<${tag} />` : `<include src="${mapped}" />`}.`);
      }
      const inc = tag ? el(tag) : el('include', [{ name: 'src', value: mapped }]);
      inc.selfClosing = true;
      return [inc];
    }

    // Wrapper → `<section>`.
    if (tag === 'mj-wrapper') {
      const decls = attrsToDecls(diff, [
        'background-color',
        'padding',
        'padding-top',
        'padding-right',
        'padding-bottom',
        'padding-left',
        'border',
        'border-top',
        'border-right',
        'border-bottom',
        'border-left',
        'border-radius',
      ]);
      if (diff['background-url']) decls.push({ prop: 'background-image', value: `url(${diff['background-url']})`, important: false });
      const attrs = makeAttrs([
        ['class', classAttr],
        ['max-width', cleanPx(eff['max-width'])],
        ['align', cleanPx(eff['text-align'])],
        ['style', printStyle(decls)],
      ]);
      return [el('section', attrs, convertChildren(node.children, true))];
    }

    // Section → `<section>` (or `<box>` inside wrapper).
    if (tag === 'mj-section') {
      const decls = attrsToDecls(diff, [
        'background-color',
        'padding',
        'padding-top',
        'padding-right',
        'padding-bottom',
        'padding-left',
        'border',
        'border-top',
        'border-right',
        'border-bottom',
        'border-left',
        'border-radius',
      ]);
      if (diff['background-url']) decls.push({ prop: 'background-image', value: `url(${diff['background-url']})`, important: false });
      const secTag = insideWrapper ? 'box' : 'section';
      const secAttrs = makeAttrs([
        ['class', classAttr],
        ['max-width', !insideWrapper ? cleanPx(eff['max-width']) : undefined],
        ['align', cleanPx(eff['text-align'])],
        ['style', printStyle(decls)],
      ]);

      const kids = node.children || [];
      const nonDir = kids.filter((k) => !isDirectiveRaw(k));
      const hasGroup = nonDir.some((k) => k.tagName === 'mj-group');
      const cols = nonDir.filter((k) => k.tagName === 'mj-column');

      // Single plain column: unwrap directly inside `<section>` for clean, flat `.mah`.
      if (!hasGroup && cols.length === 1 && nonDir.length === 1) {
        const col = cols[0];
        recordRespClasses(col);
        const colDiff = ownNonClassAttrs(col);
        const colClasses = classNamesOf(col.attributes || {});
        const colDecls = attrsToDecls(colDiff, [
          'background-color',
          'padding',
          'padding-top',
          'padding-right',
          'padding-bottom',
          'padding-left',
          'border',
          'border-radius',
        ]);
        const inner: MahNode[] = [];
        for (const k of kids) {
          if (k === col) {
            const colKids = convertChildren(col.children, true);
            if (colDecls.length || colClasses.length || col.attributes?.width) {
              inner.push(
                el(
                  'box',
                  makeAttrs([
                    ['class', colClasses.join(' ')],
                    ['width', cleanPx(col.attributes?.width)],
                    ['style', printStyle(colDecls)],
                  ]),
                  colKids,
                ),
              );
            } else {
              inner.push(...colKids);
            }
          } else {
            inner.push(...convertNode(k, true));
          }
        }
        return [el(secTag, secAttrs, inner)];
      }

      // Multiple columns or group → `<row>` inside `<section>`.
      const rowNodes: MahNode[] = [];
      for (const k of kids) {
        if (k.tagName === 'mj-group') {
          const groupCols = convertChildren(k.children, true);
          rowNodes.push(
            el(
              'row',
              makeAttrs([
                ['class', classNamesOf(k.attributes || {}).join(' ')],
                ['no-stack', null],
                ['dir', eff.direction === 'rtl' ? 'rtl' : undefined],
              ]),
              groupCols,
            ),
          );
        } else {
          rowNodes.push(...convertNode(k, true));
        }
      }
      const bodyNodes = hasGroup
        ? rowNodes
        : [el('row', makeAttrs([['dir', eff.direction === 'rtl' ? 'rtl' : undefined]]), rowNodes)];
      return [el(secTag, secAttrs, bodyNodes)];
    }

    // Column → `<col>`.
    if (tag === 'mj-column') {
      const colDecls = attrsToDecls(diff, [
        'background-color',
        'padding',
        'padding-top',
        'padding-right',
        'padding-bottom',
        'padding-left',
        'border',
        'border-radius',
      ]);
      const width = cleanPx(eff.width) || (eff.sizing === 'hug' ? 'auto' : undefined);
      const colAttrs = makeAttrs([
        ['class', classAttr],
        ['width', width],
        ['valign', cleanPx(eff['vertical-align'])],
        ['style', printStyle(colDecls)],
      ]);
      return [el('col', colAttrs, convertChildren(node.children, true))];
    }

    // mah-row → `<row>` (wrapped in `<box>` if it has fill/border/padding).
    if (tag === 'mah-row') {
      const rowAttrs = makeAttrs([
        ['gap', cleanPx(eff.gap)],
        ['valign', cleanPx(eff['vertical-align'])],
        ['no-stack', eff['mobile-layout'] === 'row' ? null : undefined],
        ['dir', eff.direction === 'rtl' ? 'rtl' : undefined],
        ['width', eff.align ? 'auto' : undefined],
      ]);
      const boxDecls = mergeDecls(
        attrsToDecls(diff, ['background-color', 'border', 'border-radius']),
        diff['inner-padding'] ? [{ prop: 'padding', value: diff['inner-padding'], important: false }] : [],
        diff.padding ? [{ prop: 'margin', value: diff.padding, important: false }] : [],
      );
      const rowEl = el('row', rowAttrs, convertChildren(node.children, true));
      if (boxDecls.length || classAttr || eff.align) {
        return [
          el(
            'box',
            makeAttrs([
              ['class', classAttr],
              ['align', cleanPx(eff.align)],
              ['style', printStyle(boxDecls)],
            ]),
            [rowEl],
          ),
        ];
      }
      return [rowEl];
    }

    // mah-box → `<box>`.
    if (tag === 'mah-box') {
      const boxDecls = mergeDecls(
        attrsToDecls(diff, ['background-color', 'border', 'border-radius']),
        diff['inner-padding'] !== undefined && diff['inner-padding'] !== ''
          ? [{ prop: 'padding', value: diff['inner-padding'], important: false }]
          : [],
        diff.padding ? [{ prop: 'margin', value: diff.padding, important: false }] : [],
      );
      return [
        el(
          'box',
          makeAttrs([
            ['class', classAttr],
            ['width', cleanPx(eff.width)],
            ['align', cleanPx(eff.align)],
            ['style', printStyle(boxDecls)],
          ]),
          convertChildren(node.children, true),
        ),
      ];
    }

    // mj-icon-card → `<row>` (or `<box>` wrapping `<row>`).
    if (tag === 'mj-icon-card') {
      const pos = eff['icon-position'] || 'left';
      const kids = node.children || [];
      const iconIdx = kids.findIndex((k) => k.tagName === 'mj-image' || k.tagName === 'mah-dot');
      const iconNode = iconIdx >= 0 ? kids[iconIdx] : null;
      const rest = kids.filter((_, i) => i !== iconIdx);

      const boxDecls = mergeDecls(
        attrsToDecls(diff, ['background-color', 'border', 'border-radius']),
        diff['inner-padding'] ? [{ prop: 'padding', value: diff['inner-padding'], important: false }] : [],
        diff.padding ? [{ prop: 'margin', value: diff.padding, important: false }] : [],
      );

      let inner: MahNode[];
      if (pos === 'top' || !iconNode) {
        inner = convertChildren(kids, true);
      } else {
        const iconW = cleanPx(iconNode.attributes?.width) || '60px';
        const rowEl = el(
          'row',
          makeAttrs([
            ['gap', cleanPx(eff.gap) || '16px'],
            ['valign', cleanPx(eff['vertical-align']) || 'top'],
            ['no-stack', null],
            ['dir', pos === 'right' ? 'rtl' : undefined],
          ]),
          [
            el('col', makeAttrs([['width', iconW]]), convertNode(iconNode, true)),
            el('col', [], convertChildren(rest, true)),
          ],
        );
        inner = [rowEl];
      }

      if (boxDecls.length || classAttr) {
        return [
          el(
            'box',
            makeAttrs([
              ['class', classAttr],
              ['style', printStyle(boxDecls)],
            ]),
            inner,
          ),
        ];
      }
      return inner;
    }

    // mj-text → `<p>` or `<div>`.
    if (tag === 'mj-text') {
      const content = (node.content || '').trim();
      const decls = attrsToDecls(diff, [
        'font-family',
        'font-size',
        'line-height',
        'font-weight',
        'font-style',
        'letter-spacing',
        'text-transform',
        'text-decoration',
        'color',
        'container-background-color',
        'padding',
        'padding-top',
        'padding-right',
        'padding-bottom',
        'padding-left',
        'align',
      ]);
      const htmlTag = BLOCK_HTML_RE.test(content) ? 'div' : 'p';
      return [
        el(
          htmlTag,
          makeAttrs([
            ['class', classAttr],
            ['style', printStyle(decls)],
          ]),
          content ? [text(content)] : [],
        ),
      ];
    }

    // mj-button → `<btn>`.
    if (tag === 'mj-button') {
      const content = (node.content || '').trim();
      const decls = mergeDecls(
        attrsToDecls(diff, [
          'background-color',
          'color',
          'border',
          'border-radius',
          'font-family',
          'font-size',
          'line-height',
          'font-weight',
          'font-style',
          'letter-spacing',
          'text-decoration',
          'text-transform',
        ]),
        diff['inner-padding'] ? [{ prop: 'padding', value: diff['inner-padding'], important: false }] : [],
        diff.padding ? [{ prop: 'margin', value: diff.padding, important: false }] : [],
      );
      const widthNum = numPx(eff.width);
      return [
        el(
          'btn',
          makeAttrs([
            ['class', classAttr],
            ['href', cleanPx(eff.href) || '#'],
            ['width', widthNum !== undefined ? String(widthNum) : cleanPx(eff.width)],
            ['align', cleanPx(eff.align)],
            ['style', printStyle(decls)],
          ]),
          content ? [text(content)] : [],
        ),
      ];
    }

    // mj-image → `<img>` (wrapped in `<a>` when linked, `<div>` when padded/aligned).
    if (tag === 'mj-image') {
      const imgClasses = [...classes];
      if (eff['fluid-on-mobile'] === 'true') {
        needFluidMobile = true;
        imgClasses.push('fluid-mobile');
      }
      const imgDecls = attrsToDecls(diff, ['border', 'border-radius']);
      const w = numPx(eff.width);
      const h = numPx(eff.height);
      const imgAttrs = makeAttrs([
        ['class', imgClasses.join(' ')],
        ['src', cleanPx(eff.src) || ''],
        ['width', w !== undefined ? String(w) : cleanPx(eff.width)],
        ['height', h !== undefined ? String(h) : cleanPx(eff.height)],
        ['style', printStyle(imgDecls)],
      ]);
      imgAttrs.push({ name: 'alt', value: String(eff.alt ?? '') });
      const imgEl = el('img', imgAttrs);
      const linked = eff.href ? el('a', makeAttrs([['href', eff.href]]), [imgEl]) : imgEl;
      const wrapDecls = attrsToDecls(diff, [
        'container-background-color',
        'padding',
        'padding-top',
        'padding-right',
        'padding-bottom',
        'padding-left',
      ]).filter((d) => !(d.prop === 'padding' && /^0(px)?(\s+0(px)?)*$/.test(d.value)));
      const align = cleanPx(eff.align);
      if (align && align !== 'left') wrapDecls.push({ prop: 'text-align', value: align, important: false });
      if (wrapDecls.length) {
        if (align === 'center') {
          const merged = printStyle([...imgDecls, { prop: 'margin', value: '0 auto', important: false }]);
          imgEl.attrs = imgEl.attrs.filter((a) => a.name !== 'style');
          imgEl.attrs.push({ name: 'style', value: merged });
        }
        return [el('div', makeAttrs([['style', printStyle(wrapDecls)]]), [linked])];
      }
      return [linked];
    }

    // mj-divider → `<hr>`.
    if (tag === 'mj-divider') {
      const bw = cleanPx(eff['border-width']) || '1px';
      const bs = cleanPx(eff['border-style']) || 'solid';
      const bc = cleanPx(eff['border-color']) || '#d9dee5';
      const decls: Decl[] = [
        { prop: 'border', value: '0', important: false },
        { prop: 'border-top', value: `${bw} ${bs} ${bc}`, important: false },
      ];
      if (diff.padding) decls.push({ prop: 'margin', value: diff.padding, important: false });
      if (eff.width) decls.push({ prop: 'width', value: eff.width, important: false });
      return [el('hr', makeAttrs([['class', classAttr], ['style', printStyle(decls)]]))];
    }

    // mj-spacer → spacer `<div>`.
    if (tag === 'mj-spacer') {
      const h = cleanPx(eff.height) || '24px';
      const decls: Decl[] = [
        { prop: 'height', value: h, important: false },
        { prop: 'line-height', value: h, important: false },
        { prop: 'font-size', value: '1px', important: false },
      ];
      return [el('div', makeAttrs([['class', classAttr], ['style', printStyle(decls)]]), [text('&nbsp;')])];
    }

    // mah-dot → circle `<div>`.
    if (tag === 'mah-dot') {
      const w = cleanPx(eff.width) || '18px';
      const decls: Decl[] = [
        { prop: 'width', value: w, important: false },
        { prop: 'height', value: w, important: false },
        { prop: 'line-height', value: w, important: false },
        { prop: 'border-radius', value: '50%', important: false },
        { prop: 'text-align', value: 'center', important: false },
        { prop: 'font-size', value: node.content ? '11px' : '1px', important: false },
      ];
      if (eff['background-color']) decls.push({ prop: 'background-color', value: eff['background-color'], important: false });
      if (eff.color) decls.push({ prop: 'color', value: eff.color, important: false });
      if (diff.padding) decls.push({ prop: 'margin', value: diff.padding, important: false });
      return [
        el('div', makeAttrs([['class', classAttr], ['style', printStyle(decls)]]), [
          text((node.content || '').trim() || '&nbsp;'),
        ]),
      ];
    }

    // mj-social → compact `<row width="auto" no-stack>` of icon links.
    if (tag === 'mj-social') {
      const iconSize = numPx(eff['icon-size']) ?? 32;
      const innerPad = cleanPx(eff['inner-padding']);
      const gapMatch = innerPad ? /(\d+px)\s+0(?:\s+0)?$/.exec(innerPad) || /(\d+px)/.exec(innerPad) : null;
      const gap = gapMatch ? gapMatch[1] : '12px';
      const cols: MahNode[] = (node.children || [])
        .filter((c) => c.tagName === 'mj-social-element')
        .map((se) => {
          const sa = se.attributes || {};
          const img = el(
            'img',
            makeAttrs([
              ['src', cleanPx(sa.src) || ''],
              ['width', String(iconSize)],
              ['height', String(iconSize)],
              ['alt', sa.alt || sa.name || ''],
            ]),
          );
          const link = sa.href ? el('a', makeAttrs([['href', sa.href]]), [img]) : img;
          return el('col', [], [link]);
        });
      const rowEl = el('row', makeAttrs([['width', 'auto'], ['gap', gap], ['no-stack', null]]), cols);
      const wrapDecls = attrsToDecls(diff, ['padding', 'background-color']);
      if (wrapDecls.length || classAttr || eff.align) {
        return [
          el(
            'box',
            makeAttrs([
              ['class', classAttr],
              ['align', cleanPx(eff.align)],
              ['style', printStyle(wrapDecls)],
            ]),
            [rowEl],
          ),
        ];
      }
      return [rowEl];
    }

    // mj-table → `<table>`.
    if (tag === 'mj-table') {
      const decls = attrsToDecls(diff, ['color', 'font-family', 'font-size', 'line-height', 'padding']);
      const raw = (node.content || '').trim();
      return [
        el(
          'table',
          makeAttrs([
            ['class', classAttr],
            ['role', 'presentation'],
            ['width', cleanPx(eff.width) || '100%'],
            ['cellpadding', '0'],
            ['cellspacing', '0'],
            ['border', '0'],
            ['style', printStyle(decls)],
          ]),
          raw ? [text(raw)] : [],
        ),
      ];
    }

    // mj-hero → `<section>` with background image.
    if (tag === 'mj-hero') {
      const decls = attrsToDecls(diff, ['background-color', 'padding']);
      if (eff['background-url']) {
        decls.push({ prop: 'background-image', value: `url(${eff['background-url']})`, important: false });
        decls.push({ prop: 'background-size', value: 'cover', important: false });
        decls.push({ prop: 'background-position', value: eff['background-position'] || 'center center', important: false });
      }
      return [
        el(
          'section',
          makeAttrs([
            ['class', classAttr],
            ['style', printStyle(decls)],
          ]),
          convertChildren(node.children, true),
        ),
      ];
    }

    // mj-navbar → `<row width="auto" no-stack>` of links (with warning).
    if (tag === 'mj-navbar') {
      warnings.push('<mj-navbar> converted to a horizontal row of links (hamburger toggle is not supported in .mah).');
      const cols = (node.children || [])
        .filter((c) => c.tagName === 'mj-navbar-link')
        .map((link) => {
          const la = link.attributes || {};
          const decls = attrsToDecls(la, ['color', 'font-family', 'font-size', 'font-weight', 'padding', 'text-decoration']);
          return el('col', [], [
            el('a', makeAttrs([['href', la.href || '#'], ['style', printStyle(decls)]]), [text((link.content || '').trim())]),
          ]);
        });
      return [el('row', makeAttrs([['class', classAttr], ['width', 'auto'], ['gap', '16px'], ['no-stack', null]]), cols)];
    }

    // mj-accordion / mj-carousel → stacked fallback + warning.
    if (tag === 'mj-accordion') {
      warnings.push('<mj-accordion> converted to stacked boxes (interactive CSS accordion is flattened).');
      const boxes = (node.children || []).map((item) => {
        const titleEl = (item.children || []).find((c) => c.tagName === 'mj-accordion-title');
        const textEl = (item.children || []).find((c) => c.tagName === 'mj-accordion-text');
        const kids: MahNode[] = [];
        if (titleEl?.content) kids.push(el('p', [{ name: 'style', value: 'font-weight:bold' }], [text(titleEl.content.trim())]));
        if (textEl?.content) kids.push(el('p', [], [text(textEl.content.trim())]));
        return el('box', [], kids);
      });
      return [el('box', makeAttrs([['class', classAttr]]), boxes)];
    }

    if (tag === 'mj-carousel') {
      warnings.push('<mj-carousel> converted to stacked images (interactive carousel is flattened).');
      const imgs = (node.children || [])
        .filter((c) => c.tagName === 'mj-carousel-image')
        .map((ci) => {
          const ca = ci.attributes || {};
          const img = el('img', makeAttrs([['src', ca.src || ''], ['alt', ca.alt || '']]));
          return ca.href ? el('a', [{ name: 'href', value: ca.href }], [img]) : img;
        });
      return [el('box', makeAttrs([['class', classAttr]]), imgs)];
    }

    // Fallback for any unknown tag.
    warnings.push(`Unknown MJML tag <${tag}> was converted to a <box>.`);
    return [el('box', makeAttrs([['class', classAttr]]), convertChildren(node.children, true))];
  };

  // Convert body tree first (so we collect responsive classes and `needFluidMobile`).
  const bodyAttrsObj = bodyNode?.attributes || {};
  if (bodyNode) recordRespClasses(bodyNode);
  const bodyChildren = convertChildren(bodyNode?.children || [], false);

  // Component fragment mode: no `<head>` or `<body>`.
  if (opts.isComponent) {
    return { mah: formatMah(printMah([...leading, ...bodyChildren])), warnings };
  }

  // Convert responsive meta overrides to clean `@media` rules.
  const meta = respMeta as ResponsiveMeta | null;
  const bp: Breakpoints = meta?.breakpoints || {
    tablet: (breakpointPx ?? 767) + 1,
    desktop: DESKTOP_FIRST_BREAKPOINTS.desktop,
  };
  const mode: ResponsiveMode = meta?.mode || 'desktop-first';
  const stackAtPx = breakpointPx ?? (mode === 'desktop-first' ? bp.tablet - 1 : bp.tablet);

  const styleItems: CssItem[] = [...headClassRules, ...authorCssItems];
  if (meta) {
    const tiers = overrideTiersOf(mode);
    tiers.forEach((tier) => {
      const rules: CssRule[] = [];
      Object.entries(meta.overrides).forEach(([cls, tierMap]) => {
        const attrs = tierMap?.[tier];
        if (!attrs) return;
        const decls = overrideDecls(attrs, tagByRespClass.get(cls));
        if (decls.length) rules.push({ type: 'rule', selector: `.${cls}`, decls });
      });
      if (rules.length) {
        const mq = mediaQueryFor(tier, bp, mode).replace(/^only screen and\s+/i, '');
        const atRule: CssAtRule = { type: 'at', name: 'media', prelude: mq, rules };
        styleItems.push(atRule);
      }
    });
  }
  if (needFluidMobile) {
    styleItems.push({
      type: 'at',
      name: 'media',
      prelude: `(max-width: ${stackAtPx}px)`,
      rules: [
        {
          type: 'rule',
          selector: '.fluid-mobile',
          decls: [
            { prop: 'width', value: '100%', important: false },
            { prop: 'height', value: 'auto', important: false },
          ],
        },
      ],
    });
  }

  // Build `<head>`.
  const headChildren: MahNode[] = [];
  if (title) headChildren.push(el('title', [], [text(title)]));
  if (preheader) {
    headChildren.push(
      el('meta', [
        { name: 'name', value: 'preheader' },
        { name: 'content', value: preheader.replace(/"/g, '&quot;') },
      ]),
    );
  }
  if (opts.stylesheetHref) {
    headChildren.push(
      el('link', [
        { name: 'rel', value: 'stylesheet' },
        { name: 'href', value: opts.stylesheetHref },
      ]),
    );
  }
  fontLinks.forEach((href) => {
    headChildren.push(
      el('link', [
        { name: 'rel', value: 'stylesheet' },
        { name: 'href', value: href },
      ]),
    );
  });
  const cssText = printCss(styleItems).trim();
  if (cssText) {
    const indented = cssText
      .split('\n')
      .map((l) => (l ? `    ${l}` : ''))
      .join('\n');
    headChildren.push(el('style', [], [text(`\n${indented}\n  `)]));
  }
  if (darkCss) {
    headChildren.push(el('style', [], [text(`\n${darkCss}\n`)]));
  }

  // Build `<body>`.
  const bodyClasses = classNamesOf(bodyAttrsObj);
  const bodyDecls = attrsToDecls(bodyAttrsObj, ['background-color', 'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left']);
  const bodyWidth = numPx(bodyAttrsObj.width) ?? opts.defaultWidth ?? 600;
  const bodyAttrs = makeAttrs([
    ['class', bodyClasses.join(' ')],
    ['width', String(bodyWidth)],
    ['stack-at', `${stackAtPx}px`],
    ['style', printStyle(bodyDecls)],
  ]);

  const docNodes: MahNode[] = [
    ...leading,
    ...(headChildren.length ? [el('head', [], headChildren)] : []),
    el('body', bodyAttrs, bodyChildren),
  ];
  return { mah: formatMah(printMah(docNodes)), warnings };
}
