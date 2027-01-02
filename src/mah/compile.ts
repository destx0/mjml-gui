/**
 * .mah → email HTML.
 *
 *   parse → expand includes → lower layout tags → load stylesheets
 *   → inline CSS → post passes → print (indented, never minified)
 *
 * The host's `readFile` is the only I/O.
 */
import { selectAll } from 'css-select';
import { MahAttr, MahDiagnostic, MahElement, MahNode, el, getAttr, hasAttr, isBlankText, setAttr, text } from './ast';
import { CssItem, Decl, GENERATED_STYLE_ATTR, deviceClasses, importantInMedia, inlineCss, makeAdapter, markTextStyles, paintClasses, parseCss, parseDecls, printCss } from './css';
import { printMah } from './format';
import { tidyGaps } from './boxGap';
import { shareMargins } from './gaps';
import { MahHost, expandIncludes, resolvePath } from './include';
import { darkened, toHex } from './color';
import { flattenHidden } from './conditionals';
import { LoweredDocument, MARK, isRtl, lowerDocument } from './lower';
import { parseMah } from './parse';
import { finish, layoutPass, lowerDividers, lowerLists, rewriteSelectors } from './outlook';
import { boxMediaMargins, plainColor, postProcess } from './post';
import { compileStylesheet, type CssVars, resolveVars, writeOutVars } from './styles';

export interface CompileOptions {
  /** Output tags wider than this break one attribute per line. Default 120. */
  lineWidth?: number;
  /** Keep `data-mah-at` (each element's offset in the source), for checks that point at a line. Never for an email that goes out. */
  positions?: boolean;
}

export interface CompileStats {
  bytes: number;
  lines: number;
  longestLine: number;
  tables: number;
  /** `<!--[if mso` blocks. */
  outlookBlocks: number;
  styleBytes: number;
}

export interface CompileResult {
  html: string;
  diagnostics: MahDiagnostic[];
  stats: CompileStats;
}

/**
 * Resets that stay in `<style>` (never inlined). The tables the compiler makes
 * (lists, grids, menus, social rows) take the text styles around them back:
 * a page without a doctype first (quirks mode) resets them on every table.
 */
export const BASE_CSS = `body { margin: 0; padding: 0; word-spacing: normal; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
table, td { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
img { border: 0; outline: none; text-decoration: none; -ms-interpolation-mode: bicubic; }
#outlook a { padding: 0; }
a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; }
.mah-ul, .mah-ol, .mah-grid, .mah-menu, .mah-social { font-size: inherit; font-weight: inherit; font-style: inherit; line-height: inherit; }`;

/** Always said, so an inbox in the other direction doesn't turn the email round (a language from data says nothing). */
const directionOf = ({ dir, lang }: { dir?: string; lang: string }): MahAttr[] =>
  dir || !/[$#{]/.test(lang) ? [{ name: 'dir', value: dir || (isRtl(undefined, lang) ? 'rtl' : 'ltr') }] : [];

const PREHEADER_FILL = '&#847;&zwnj;&nbsp;'.repeat(30);

const byteLength = (s: string) => {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
};

/** Whether any element under `root` is one of `names`. */
function hasTag(root: MahElement, names: string[]): boolean {
  return root.children.some((c) => c.type === 'element' && (names.includes(c.name) || hasTag(c, names)));
}

export function statsOf(html: string): CompileStats {
  const lines = html.split('\n');
  const style = (html.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || []).join('');
  return {
    bytes: byteLength(html),
    lines: lines.length - (html.endsWith('\n') ? 1 : 0),
    longestLine: Math.max(...lines.map((l) => l.length)),
    tables: (html.match(/<table\b/gi) || []).length,
    outlookBlocks: (html.match(/<!--\[if\s+mso/gi) || []).length,
    styleBytes: byteLength(style),
  };
}

/** Phones, where iOS and Gmail enlarge small text themselves (and break the layout doing it). */
export const PHONE_WIDTH = 480;
/** Smaller than this is fine print: left as it is. */
export const BODY_TEXT_MIN = 13;

const lastDecl = (n: MahElement, prop: string) =>
  parseDecls(getAttr(n, 'style') || '')
    .filter((d) => d.prop === prop)
    .pop()?.value;

const pushClass = (n: MahElement, name: string) => {
  const cls = n.attrs.find((a) => a.name === 'class');
  if (cls) cls.value = `${cls.value} ${name}`.trim();
  else n.attrs.push({ name: 'class', value: name });
};

/** `<body text-color link-color>` as rules after the stylesheets (the canvas has the same). */
export function ownColors(text?: string, link?: string): string {
  const ok = (v?: string) => (v && !/[;{}<>]/.test(v) ? v : '');
  return [ok(text) && `p, li { color: ${text}; }`, ok(link) && `a { color: ${link}; }`].filter(Boolean).join('\n');
}

/**
 * `<body phone-text="16">`: body text from 13px up to `size` shows at `size`
 * on phones, its px line height in proportion. Buttons keep theirs, and so
 * does any rule of the author's for phones (it comes later in the sheet).
 */
function phoneText(body: MahElement, size: number, css: CssItem[]): void {
  const rules = new Map<string, Record<string, string>>();
  const walk = (list: MahNode[]) =>
    list.forEach((n) => {
      if (n.type !== 'element' || hasAttr(n, MARK.btn)) return;
      const px = /^(\d+(?:\.\d+)?)px$/.exec(lastDecl(n, 'font-size') || '');
      const from = px ? Number(px[1]) : undefined;
      if (from !== undefined && from >= BODY_TEXT_MIN && from < size) {
        const lh = /^(\d+(?:\.\d+)?)px$/.exec(lastDecl(n, 'line-height') || '');
        const grown = lh ? Math.round((Number(lh[1]) * size) / from) : undefined;
        const name = grown ? `mah-pt${grown}` : 'mah-pt';
        rules.set(name, { 'font-size': `${size}px`, ...(grown ? { 'line-height': `${grown}px` } : {}) });
        pushClass(n, name);
      }
      walk(n.children);
    });
  walk(body.children);
  if (!rules.size) return;
  css.push({
    type: 'at',
    name: 'media',
    prelude: `(max-width: ${PHONE_WIDTH}px)`,
    rules: Array.from(rules).map(([name, decls]) => ({ type: 'rule', selector: `.${name}`, decls: Object.entries(decls).map(([prop, value]) => ({ prop, value, important: true })) })),
  });
}

/** `<body link-hover link-underline="hover">`: text links under the pointer. Buttons, menus and linked images keep theirs. */
function linkHover(body: MahElement, color: string | undefined, underline: boolean, css: CssItem[]): void {
  const decls = [
    ...(color && !/[;{}<>]/.test(color) ? [{ prop: 'color', value: color, important: true }] : []),
    ...(underline ? [{ prop: 'text-decoration', value: 'underline', important: true }] : []),
  ];
  if (!decls.length) return;
  let any = false;
  const walk = (list: MahNode[]) =>
    list.forEach((n) => {
      if (n.type !== 'element' || hasAttr(n, MARK.btn) || /\bmah-(menu|social|video)\b/.test(getAttr(n, 'class') || '')) return;
      if (n.name === 'a' && hasAttr(n, 'href') && !hasTag(n, ['img'])) {
        pushClass(n, 'mah-link');
        any = true;
      }
      walk(n.children);
    });
  walk(body.children);
  if (any) css.push({ type: 'rule', selector: '.mah-link:hover', decls });
}

/** Whether a rule in a media query changes the font size an element inherits. */
function resizedText(roots: MahNode[], kept: CssItem[]): (n: MahElement) => boolean {
  const selectors: string[] = [];
  const walk = (list: CssItem[]) => list.forEach((it) => (it.type === 'rule' ? it.decls.some((d) => d.prop === 'font-size' || d.prop === 'font') && selectors.push(it.selector) : it.rules && walk(it.rules)));
  walk(kept);
  let found: Set<MahNode> | undefined;
  let parentOf: (n: MahNode) => MahElement | null = () => null;
  return (n) => {
    if (!found) {
      found = new Set();
      const adapter = makeAdapter(roots);
      parentOf = adapter.getParent;
      for (const s of selectors) {
        try {
          (selectAll(s, roots as any, { adapter: adapter as any, xmlMode: false }) as unknown as MahNode[]).forEach((x) => found!.add(x));
        } catch {
          // a selector only some inboxes know
        }
      }
    }
    for (let at: MahElement | null = n; at; at = parentOf(at)) if (found.has(at)) return true;
    return false;
  };
}

/**
 * The colour schemes an email with dark mode rules says it has: without it
 * Apple Mail may darken the email itself instead. What the author wrote
 * stands. Undefined: no dark colours (only another logo): see `darkColours`.
 */
function darkScheme(items: CssItem[]): { scheme: string } | undefined {
  let said: string | undefined;
  let colours = false;
  const walk = (list: CssItem[], dark: boolean) =>
    list.forEach((it) => {
      if (it.type !== 'rule') return void (it.rules && walk(it.rules, dark || /prefers-color-scheme\s*:\s*dark/i.test(it.prelude || '')));
      for (const d of it.decls) {
        if (d.prop === 'color-scheme') said ??= d.value;
        else if (dark && /^(color|background|background-color)$/.test(d.prop)) colours = true;
      }
    });
  walk(items, false);
  return said ? { scheme: said } : colours ? { scheme: 'light dark' } : undefined;
}

/**
 * An email with another picture for the dark (`dark-src`) but no dark colours:
 * an iPhone only swaps the picture in an email that says it has a dark look,
 * and then darkens nothing itself. So it gets the colours too, each turned
 * over as Outlook.com would (`darkened`).
 */
function darkColours(body: MahNode[]): CssItem | undefined {
  const made = new Map<string, { name: string; decls: Decl[] }>();
  const turned = (value: string): string | undefined => {
    const hex = toHex(value);
    if (!hex) return undefined;
    const rgb = darkened(`rgb(${[1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)).join(', ')})`);
    return rgb ? toHex(rgb) : undefined;
  };
  const walk = (nodes: MahNode[]): void =>
    nodes.forEach((n) => {
      if (n.type !== 'element' || n.name === 'svg') return;
      const now = new Map<string, string>();
      const set = (prop: string, value: string | undefined) => value && now.set(prop, value);
      set('background-color', turned(getAttr(n, 'bgcolor') || ''));
      for (const d of parseDecls(getAttr(n, 'style') || '')) {
        if (d.value.includes('$')) continue;
        if (d.prop === 'color') set('color', turned(d.value));
        else if (/^background(-color)?$/.test(d.prop)) set('background-color', turned(plainColor(d.value.replace(/url\([^)]*\)/gi, '')) || ''));
        else if (/^border(-(top|right|bottom|left))?(-color)?$/.test(d.prop)) {
          const colour = /#[\da-f]{3,8}\b|rgba?\([^)]*\)/i.exec(d.value)?.[0] ?? d.value.split(/\s+/).find((w) => toHex(w));
          set(`${d.prop.replace(/-color$/, '')}-color`, turned(colour || ''));
        }
      }
      if (now.size) {
        const decls = Array.from(now, ([prop, value]) => ({ prop, value, important: true }));
        const key = JSON.stringify(decls);
        const rule = made.get(key) ?? (made.set(key, { name: `mah-k${made.size}`, decls }), made.get(key)!);
        // Last: of several classes Word reads only the first.
        setAttr(n, 'class', [getAttr(n, 'class'), rule.name].filter(Boolean).join(' '));
      }
      walk(n.children);
    });
  walk(body);
  if (!made.size) return undefined;
  return { type: 'at', name: 'media', prelude: '(prefers-color-scheme: dark)', rules: Array.from(made.values(), ({ name, decls }) => ({ type: 'rule', selector: `.${name}`, decls })) };
}

/** Compile a .mah file read through `host`. */
export function compileMah(path: string, host: MahHost, opts: CompileOptions = {}): CompileResult {
  const src = host.readFile(path);
  if (src === undefined) {
    const diagnostics: MahDiagnostic[] = [{ level: 'error', code: 'mah/missing', message: `File not found: ${path}`, file: path }];
    return { html: '', diagnostics, stats: statsOf('') };
  }
  return compileMahSource(src, { path, host, ...opts });
}

/** Compile .mah source; `path` resolves relative includes and stylesheets. */
export function compileMahSource(src: string, opts: CompileOptions & { path: string; host: MahHost }): CompileResult {
  const { path, host } = opts;
  const diagnostics: MahDiagnostic[] = [];
  const parsed = parseMah(src, { file: path });
  diagnostics.push(...parsed.diagnostics);

  const expanded = expandIncludes(parsed.doc.children, { host, file: path, diagnostics }, src);

  // Stylesheets in document order; read once, by whoever needs them first.
  let sheets: CssItem[] | undefined;
  let vars: CssVars = new Map();
  const writeOut = (items: CssItem[]) => {
    const out = writeOutVars(items, diagnostics, path);
    vars = out.vars;
    return out.items;
  };
  const readSheets = (styles: LoweredDocument['styles']): CssItem[] =>
    (sheets ??= writeOut(styles.flatMap((s) => {
      const sheet = s.href ? compileStylesheet(resolvePath(path, s.href), host, diagnostics) : s.css || '';
      // <style media="…">: its rules only apply there, so they stay in a media block (never inlined).
      const rules = sheet ? parseCss(s.media ? `@media ${s.media} {\n${sheet}\n}` : sheet) : [];
      return s.href || s.media ? rules : markTextStyles(rules);
    })));
  const doc = lowerDocument(expanded, { file: path, src, diagnostics, deviceClasses: (styles) => deviceClasses(readSheets(styles)), paintClasses: (styles) => paintClasses(readSheets(styles)) });
  const items = readSheets(doc.styles);
  const inVars = (nodes: MahNode[]): void =>
    nodes.forEach((n) => {
      if (n.type !== 'element') return;
      n.attrs.forEach((a) => a.value?.includes('var(--') && (a.value = resolveVars(a.value, vars)));
      inVars(n.children);
    });
  inVars(doc.body);
  doc.rootAttrs.forEach((a) => a.value?.includes('var(--') && (a.value = resolveVars(a.value, vars)));
  // The email's own colours win over the stylesheet's for the plain tags, not over a class.
  const own = ownColors(doc.textColor, doc.linkColor);
  if (own) items.push(...parseCss(own));
  if (doc.linkUnderline) items.unshift(...parseCss('a { text-decoration: none; }'));
  // No title: the preview text (screen readers and "View in browser" pages show the title).
  if (!doc.title && doc.preheader) doc.title = doc.preheader.replace(/&quot;/g, '"');
  // Rules for the built-in blocks' tags follow them to what they compile to.
  rewriteSelectors(items, { grid: '.mah-grid', menu: '.mah-menu', social: '.mah-social', video: '.mah-video', blockquote: '.mah-quote' });

  // The email tree: root div (body class/style) > Outlook ghost table > container.
  // Content column(s): consecutive nodes share one; a <box max-width> gets its own, wider one.
  // A full-bleed box (width 0) spans the window: its own column, as wide as the window.
  const segments: { width: number; wide: boolean; nodes: MahNode[] }[] = [];
  for (const n of doc.body) {
    const wide = n.type === 'element' ? n.attrs.find((a) => a.name === MARK.wide)?.value : undefined;
    const last = segments[segments.length - 1];
    // Whitespace goes with the column before it; it never starts one.
    if (isBlankText(n)) {
      last?.nodes.push(n);
      continue;
    }
    if (wide) segments.push({ width: wide === 'full' ? 0 : Number(wide), wide: true, nodes: [n] });
    else if (last && !last.wide) last.nodes.push(n);
    else segments.push({ width: doc.width, wide: false, nodes: [n] });
  }
  const ghosts: { node: MahNode; width: number }[] = [];
  const columns: MahNode[] = segments.flatMap((seg) => {
    const ghost: MahNode = { type: 'comment', value: '' };
    ghosts.push({ node: ghost, width: seg.width });
    return [
      ghost,
      el('div', [...(seg.width ? [{ name: GENERATED_STYLE_ATTR, value: `max-width:${seg.width}px;margin:0 auto` }] : []), { name: MARK.ghost, value: null }], seg.nodes),
      { type: 'comment', value: '<!--[if mso]></td></tr></table><![endif]-->' } as MahNode,
    ];
  });
  const rootAttrs: MahAttr[] = [
    { name: 'role', value: 'article' },
    { name: 'aria-roledescription', value: 'email' },
    ...(doc.title ? [{ name: 'aria-label', value: doc.title }] : []),
    { name: 'lang', value: doc.lang },
    ...directionOf(doc),
    ...doc.rootAttrs.map((a) => ({ ...a })),
    // A word too long for its line (a long link) breaks rather than widening the email on a phone.
    { name: GENERATED_STYLE_ATTR, value: 'overflow-wrap:break-word;word-break:break-word' },
  ];
  const root = el('div', rootAttrs, columns);
  const bodyChildren: MahNode[] = [];
  if (doc.preheader) {
    bodyChildren.push(
      el(
        'div',
        [
          { name: 'style', value: 'display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all' },
          { name: 'aria-hidden', value: 'true' },
        ],
        [text(doc.preheader + ' ' + PREHEADER_FILL)],
      ),
    );
  }
  bodyChildren.push(root);
  const body = el('body', [], bodyChildren);

  const kept: CssItem[] = inlineCss([body], items);
  importantInMedia(kept);
  tidyGaps([body]);
  shareMargins([body], kept);
  boxMediaMargins([body], kept);
  // Lists and dividers become tables once their CSS is inline; rules left in <style> follow them.
  const pass = { diagnostics, file: path };
  body.children = lowerDividers(lowerLists(body.children, pass));
  rewriteSelectors(kept, { ul: '.mah-ul', ol: '.mah-ol', li: '.mah-li', hr: '.mah-hr' });
  if (doc.phoneText) phoneText(body, doc.phoneText, doc.generatedCss);
  if (doc.linkHover || doc.linkUnderline === 'hover') linkHover(body, doc.linkHover, doc.linkUnderline === 'hover', doc.generatedCss);
  body.children = postProcess(body.children, body, { diagnostics, file: path, src });
  const { msoCss, css: fluidCss, phoneCss } = layoutPass([body], { ...pass, src, resized: resizedText([body], kept) });
  // In the block of the same width, where the rules that stack the row are: its order is theirs.
  for (const at of phoneCss) {
    const same = doc.generatedCss.find((it) => it.type === 'at' && it.prelude === at.prelude);
    if (same?.type === 'at') (same.rules ??= []).push(...(at.rules ?? []));
    else doc.generatedCss.push(at);
  }
  doc.generatedCss.push(...fluidCss);
  flattenHidden(body.children);
  finish([body], opts.positions);

  // Email background: on <body> and the Outlook table too.
  const rootStyle = root.attrs.find((a) => a.name === 'style')?.value || '';
  const bg = plainColor(/(?:^|;)background(?:-color)?:([^;]+)/.exec(rootStyle)?.[1]);
  body.attrs = [{ name: 'style', value: `margin:0;padding:0;word-spacing:normal${bg ? `;background-color:${bg}` : ''}` }];
  const bgHex = toHex(bg);
  for (const g of ghosts) {
    (g.node as { value: string }).value = `<!--[if mso]><table role="presentation" align="center" width="${g.width || '100%'}" cellpadding="0" cellspacing="0" border="0"${bgHex ? ` bgcolor="${bgHex}"` : ''}><tr><td><![endif]-->`;
  }

  // Lists that stay lists (a numbered list with Velocity in it): dark mode recolours their text, not their markers.
  const darkMarkers: CssItem[] = hasTag(body, ['ul', 'ol'])
    ? [{ type: 'at', name: 'media', prelude: '(prefers-color-scheme: dark)', rules: [{ type: 'rule', selector: 'li::marker', decls: [{ prop: 'color', value: '#c4c4c4', important: true }] }] }]
    : [];
  const schemeMeta = doc.head.some((h) => h.type === 'element' && h.name === 'meta' && /^(supported-)?color-schemes?$/i.test(getAttr(h, 'name') || ''));
  let scheme = schemeMeta ? undefined : darkScheme(items);
  if (!scheme && !schemeMeta && doc.darkPictures) {
    scheme = { scheme: 'light dark' };
    const dark = darkColours([body]);
    if (dark) doc.generatedCss.push(dark);
  }
  // (A `:root` rule of the author's matches nothing here, so it isn't among the kept ones.)
  if (scheme && !printCss(kept).includes('color-scheme: ' + scheme.scheme)) doc.generatedCss.unshift(...parseCss(`:root { color-scheme: ${scheme.scheme}; supported-color-schemes: ${scheme.scheme}; }`));
  const styleText = [BASE_CSS, printCss([...doc.generatedCss, ...kept, ...darkMarkers])].filter(Boolean).join('\n');
  // The compiler's metas, unless the author wrote their own.
  const authorMeta = (test: (m: MahElement) => boolean) => doc.head.some((h) => h.type === 'element' && h.name === 'meta' && test(h));
  const metaName = (n: string) => (m: MahElement) => (getAttr(m, 'name') || '').toLowerCase() === n;
  const defaults: MahElement[] = [];
  if (!authorMeta((m) => hasAttr(m, 'charset') || (getAttr(m, 'http-equiv') || '').toLowerCase() === 'content-type')) defaults.push(el('meta', [{ name: 'charset', value: 'utf-8' }]));
  if (!authorMeta(metaName('viewport'))) defaults.push(el('meta', [{ name: 'name', value: 'viewport' }, { name: 'content', value: 'width=device-width, initial-scale=1' }]));
  if (!authorMeta(metaName('x-apple-disable-message-reformatting'))) defaults.push(el('meta', [{ name: 'name', value: 'x-apple-disable-message-reformatting' }]));
  if (!authorMeta(metaName('format-detection'))) defaults.push(el('meta', [{ name: 'name', value: 'format-detection' }, { name: 'content', value: 'telephone=no, date=no, address=no, email=no, url=no' }]));
  if (scheme) for (const name of ['color-scheme', 'supported-color-schemes']) defaults.push(el('meta', [{ name: 'name', value: name }, { name: 'content', value: scheme.scheme }]));
  const xua: MahNode[] = authorMeta((m) => (getAttr(m, 'http-equiv') || '').toLowerCase() === 'x-ua-compatible')
    ? []
    : [{ type: 'comment', value: '<!--[if !mso]><!--><meta http-equiv="X-UA-Compatible" content="IE=edge"><!--<![endif]-->' }];
  const head = el('head', [], [
    ...defaults,
    ...xua,
    ...doc.head,
    el('title', [], [text(doc.title)]),
    ...(doc.head.some((h) => h.type === 'comment' && h.value.includes('OfficeDocumentSettings'))
      ? []
      : [
          {
            type: 'comment',
            value: '<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:AllowPNG/><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->',
          } as MahNode,
        ]),
    el('style', [], [text('\n' + styleText.split('\n').map((l) => '      ' + l).join('\n') + '\n    ')]),
    // Text styles Word doesn't carry into tables: Outlook only, so other clients' @media rules are untouched.
    ...(msoCss ? [{ type: 'comment', value: `<!--[if mso]><style>\n${msoCss}\n</style><![endif]-->` } as MahNode] : []),
  ]);
  const html: MahElement = el(
    'html',
    [
      { name: 'lang', value: doc.lang },
      ...directionOf(doc),
      { name: 'xmlns:v', value: 'urn:schemas-microsoft-com:vml' },
      { name: 'xmlns:o', value: 'urn:schemas-microsoft-com:office:office' },
    ],
    [head, body],
  );

  const out = printMah([...doc.leading, { type: 'declaration', value: '<!doctype html>' }, html], { lineWidth: opts.lineWidth ?? 120 });
  return { html: out, diagnostics, stats: statsOf(out) };
}
