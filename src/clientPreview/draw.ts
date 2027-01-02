/**
 * Draws an email as a client shows it, in sandboxed frames inside the
 * editor. Ported from @hyper-elements/email-clients' preview runtime (MIT,
 * src/runtime/main.ts and frames.ts); the client rules are the models'.
 *
 * 1. The models make the client's version of the email, noting what the
 *    client removed.
 * 2. Two sandboxed frames at the client's width (no scripts, forms or
 *    navigation run in them): the client's version, and the email as written
 *    (the baseline the models compare against), both with the client's fonts.
 * 3. Fonts and images settle.
 * 4. The models' frame step runs (classic Outlook's line breaks, and how the
 *    client sizes an image that failed); then those images become gray boxes.
 * 5. The models' findings, the system fonts check and Gmail's clip; then what
 *    the models don't know: ownChecks.ts, and Outlook.com in the dark.
 */
import type { ClientVariant } from './clients';
import { CLIENT_FILES, isApproximate, unnamedFamilies } from './clients';
import { DrawnFinding, Models, fontUrl } from './models';
import { darkenOutlook } from './outlookDark';
import { detectionOff, linkDetected, ownChecks } from './ownChecks';
import { withoutPictures } from './pictures';

/** How long a preview may take to draw (ms). */
const DEADLINE = 10_000;
/** A client's window height while the frame loads and is measured. */
export const WINDOW = { desktop: 900, phone: 812 } as const;

export type Missing = { kind: 'font' | 'substituted'; family: string } | { kind: 'author-font'; family: string; src: string } | { kind: 'image'; src: string };

export interface Findings {
  variant: string;
  dark: boolean;
  width: number;
  /** ok; incomplete (something missing, or the deadline passed); error. */
  ready: 'ok' | 'incomplete' | 'error';
  approximate: boolean;
  removed: Array<{ what: string; count: number }>;
  missing: Missing[];
  fonts: Array<{ family: string; verified: 'present' | 'widths' }>;
  diagnostics: DrawnFinding[];
  error: string | null;
  /** Gmail: the email's bytes, and where it is cut (null: whole). */
  clip?: { size: number; cut: number | null };
}

export interface Drawn {
  frame: HTMLIFrameElement | null;
  findings: Findings;
}

/** A stand-in that is only the models' fallback where no file is given (" Local"). */
const isFallback = (family: string) => family.endsWith(' Local');

function until<T>(promise: Promise<T>, deadline: number, fallback: T): Promise<T> {
  const left = deadline - performance.now();
  if (left <= 0) return Promise.resolve(fallback);
  return Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), left))]);
}

async function frame(host: HTMLElement, html: string, width: number, height: number, title: string, deadline: number, sandbox = 'allow-same-origin'): Promise<HTMLIFrameElement> {
  const el = document.createElement('iframe');
  el.setAttribute('sandbox', sandbox);
  el.setAttribute('title', title);
  el.setAttribute('tabindex', '-1');
  el.style.width = `${width}px`;
  el.style.height = `${height}px`;
  const loaded = new Promise<void>((resolve) => el.addEventListener('load', () => resolve(), { once: true }));
  el.srcdoc = html;
  host.appendChild(el);
  await until(loaded, deadline, undefined);
  return el;
}

/** `css` in `html`'s head, after the client's own processing. */
export function withCss(html: string, css: string): string {
  if (!css) return html;
  const style = `<style>${css}</style>`;
  const head = html.search(/<\/head>/i);
  return head >= 0 ? html.slice(0, head) + style + html.slice(head) : style + html;
}

/** The frame as tall as what it shows. */
export function grow(el: HTMLIFrameElement): void {
  const doc = el.contentDocument;
  if (!doc) return;
  el.style.height = `${Math.ceil(Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0))}px`;
}

async function loadFaces(doc: Document, faces: readonly string[], deadline: number): Promise<void> {
  await until(Promise.all(faces.map((face) => doc.fonts.load(face).catch(() => []))), deadline, []);
}

/** Waits for every image, loaded or failed. */
async function imagesDone(doc: Document, deadline: number): Promise<void> {
  const images = Array.from(doc.images);
  for (const img of images) if (img.loading === 'lazy') img.loading = 'eager';
  const done = (img: HTMLImageElement) =>
    img.complete ||
    new Promise<void>((resolve) => {
      img.addEventListener('load', () => resolve(), { once: true });
      img.addEventListener('error', () => resolve(), { once: true });
    });
  await until(Promise.all(images.map(done)), deadline, []);
}

const failedIn = (doc: Document) => Array.from(doc.images).filter((img) => !(img.complete && img.naturalWidth > 0));

/** Every image that failed (or still loads) becomes a gray box, as large as the client made it. Their addresses. */
async function grayOut(doc: Document, deadline: number): Promise<string[]> {
  const failed = failedIn(doc);
  const boxes = failed.map((img) => [img.offsetWidth, img.offsetHeight] as const);
  const missing = failed.map((img) => img.getAttribute('src') ?? '');
  failed.forEach((img, i) => {
    img.setAttribute('data-email-client-missing', missing[i]);
    const [width, height] = boxes[i];
    // No room at all (hidden, or nothing says its size): none for a box either.
    if (!width || !height) return;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#d0d7de"/></svg>`;
    img.removeAttribute('srcset');
    img.setAttribute('src', `data:image/svg+xml,${encodeURIComponent(svg)}`);
  });
  const swapped = failed.filter((_, i) => boxes[i][0] && boxes[i][1]);
  await until(Promise.all(swapped.map((img) => img.decode().catch(() => undefined))), deadline, []);
  failed.forEach((img, i) => {
    const [width, height] = boxes[i];
    if (!width || !height || (Math.abs(img.offsetWidth - width) <= 1 && Math.abs(img.offsetHeight - height) <= 1)) return;
    const fixed = { 'box-sizing': 'border-box', width: `${width}px`, height: `${height}px`, 'min-width': '0', 'min-height': '0', 'max-width': 'none', 'max-height': 'none' };
    for (const [name, value] of Object.entries(fixed)) img.style.setProperty(name, value, 'important');
  });
  return missing;
}

/** Waits for every image; one that failed (or is still loading) becomes a gray box of its size. */
export async function settleImages(doc: Document, deadline: number): Promise<string[]> {
  await imagesDone(doc, deadline);
  return grayOut(doc, deadline);
}

function* fontFaces(doc: Document): Generator<{ family: string; style: CSSFontFaceRule['style'] }> {
  for (const sheet of Array.from(doc.styleSheets)) {
    let list: CSSRuleList;
    try {
      list = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(list)) {
      if (rule.constructor.name !== 'CSSFontFaceRule') continue;
      const style = (rule as CSSFontFaceRule).style;
      const family = style.getPropertyValue('font-family').replace(/^["']|["']$/g, '');
      if (family) yield { family, style };
    }
  }
}

const faceKey = (family: string, style: string, weight: string) => {
  const weights: Record<string, string> = { '': '400', normal: '400', bold: '700' };
  return [family.replace(/^["']|["']$/g, ''), style.trim() || 'normal', weights[weight.trim()] ?? weight.trim()].join('|');
};

/** The email's own web fonts its text asked for that failed (or still load at the deadline). */
async function missingAuthorFonts(doc: Document, standIns: ReadonlySet<string>, deadline: number): Promise<Array<{ family: string; src: string }>> {
  const rules: Array<{ family: string; src: string; face: string }> = [];
  for (const { family, style } of Array.from(fontFaces(doc))) {
    if (standIns.has(family)) continue;
    const face = faceKey(family, style.getPropertyValue('font-style'), style.getPropertyValue('font-weight'));
    rules.push({ family, src: style.getPropertyValue('src').match(/url\(["']?([^"')]+)/)?.[1] ?? '', face });
  }
  if (!rules.length) return [];
  await until(doc.fonts.ready.then(() => undefined), deadline, undefined);
  const failed = new Set(
    Array.from(doc.fonts as unknown as Iterable<FontFace>)
      .filter((face) => face.status === 'error' || face.status === 'loading')
      .map((face) => faceKey(face.family, face.style, face.weight)),
  );
  return rules
    .filter((rule) => failed.has(rule.face))
    .filter((rule, i, all) => all.findIndex((r) => r.face === rule.face) === i)
    .map(({ family, src }) => ({ family, src }));
}

const webFontFamilies = (doc: Document, standIns: ReadonlySet<string>) =>
  new Set(Array.from(fontFaces(doc)).map(({ family }) => family).filter((family) => !standIns.has(family)));

/** `css` without the @font-face rules of `families`. */
function withoutFaces(css: string, families: readonly string[]): string {
  if (!families.length) return css;
  const names = new Set(families.map((family) => family.toLowerCase()));
  return css.replace(/@font-face\s*\{[^}]*\}/gi, (rule) => {
    const family = /font-family\s*:\s*["']?([^"';}]+)/i.exec(rule)?.[1]?.trim().toLowerCase();
    return family && names.has(family) ? '' : rule;
  });
}

const unquote = (family: string) => family.replace(/^["']|["']$/g, '');

/** The font families the text in `doc` asks for (each element with its own text). */
function usedFamilies(doc: Document): Set<string> {
  const out = new Set<string>();
  const win = doc.defaultView;
  if (!win || !doc.body) return out;
  const seen = new Set<string>();
  const els = doc.body.querySelectorAll('*');
  for (let i = 0; i < els.length && i < 6000; i++) {
    const el = els[i];
    if (!Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.nodeValue!.trim())) continue;
    const stack = win.getComputedStyle(el).fontFamily;
    if (seen.has(stack)) continue;
    seen.add(stack);
    stack.split(',').forEach((f) => out.add(unquote(f.trim())));
  }
  return out;
}

export interface DrawOptions {
  /**
   * The client's frame is inspected (Studio's DevTools): it gets this
   * sandbox (scripts allowed) and its HTML goes through `prepare` (made safe,
   * a Content-Security-Policy that lets only the inspector's own script run).
   * The baseline frame never runs scripts.
   */
  inspect?: { sandbox: string; prepare: (html: string) => string };
  /**
   * Names the email's elements after the client measured it (Gmail's clip), so
   * the names don't count: `html` as given, up to `limit` where it is cut.
   */
  mark?: (html: string, limit?: number) => string;
  /** Pictures from the web are blocked (pictures.ts): their text and room show. */
  noPictures?: boolean;
}

/**
 * Draws `html` as `variant` shows it (its dark mode when `dark` and
 * measured), into `host`. The client's frame stays in `host`; the baseline is
 * removed once measured. `isStale` stops early when a newer draw started.
 */
export async function drawEmail(models: Models, host: HTMLElement, html: string, variant: ClientVariant, dark: boolean, isStale: () => boolean = () => false, opts: DrawOptions = {}): Promise<Drawn> {
  const deadline = performance.now() + DEADLINE;
  const useDark = dark && variant.dark;
  const findings: Findings = {
    variant: variant.id,
    dark: useDark,
    width: variant.width,
    ready: 'ok',
    approximate: isApproximate(variant, useDark),
    removed: [],
    missing: [],
    fonts: [],
    diagnostics: [],
    error: null,
  };
  let shown: HTMLIFrameElement | null = null;
  let baseline: HTMLIFrameElement | null = null;
  try {
    const { pkg, browser } = models;
    const { model, computer } = variant;
    const skip = unnamedFamilies(html);
    const own = CLIENT_FILES[model] ?? [];
    const fontSources = Object.fromEntries(
      pkg
        .fontFiles(model, computer)
        .filter((file) => own.includes(file) || !skip.files.has(file))
        .map((file) => [file, fontUrl(file)]),
    );
    const faces = pkg.facesToLoad(model, computer).filter((face) => !skip.families.some((family) => face.endsWith(`"${family}"`)) && !isFallback(face.replace(/^.*"([^"]+)"$/, '$1')));
    const standInList = pkg.standIns(model, computer).filter((family) => !isFallback(family));
    // HTML from the editor names no blocks: nothing to mark (Studio's Inspector ids, data-el-path, pass through as they are).
    const mark = opts.mark ?? ((text: string) => text);
    // A dark mode no model knows is put on at the end, over the light one.
    const modelDark = useDark && !variant.simulated;
    const lens = opts.noPictures ? withoutPictures : (text: string) => text;
    const processed = browser.process(model, html, { mark, dark: modelDark, fonts: fontSources, computer });
    findings.removed = Object.entries(processed.removed).map(([what, count]) => ({ what, count }));
    const fontCss = withoutFaces(browser.fontCss(model, fontSources), skip.families);
    // Outlook.com's version carries its web font from the model itself.
    const clientHtml = variant.client === 'outlook-com' ? processed.html : withCss(processed.html, fontCss);
    const height = WINDOW[variant.device];
    const inspect = opts.inspect;
    [shown, baseline] = await Promise.all([
      inspect
        ? frame(host, lens(inspect.prepare(clientHtml)), variant.width, height, `${variant.name}: the email as it draws`, deadline, inspect.sandbox)
        : frame(host, lens(clientHtml), variant.width, height, `${variant.name}: the email as it draws`, deadline),
      frame(host, lens(withCss(html, fontCss)), variant.width, height, 'The email as written', deadline),
    ]);
    baseline.setAttribute('data-baseline', '');
    if (isStale()) throw new Error('stale');
    const docs = [shown.contentDocument!, baseline.contentDocument!];
    await Promise.all(docs.map((doc) => loadFaces(doc, faces, deadline)));
    await Promise.all(docs.map((doc) => imagesDone(doc, deadline)));
    // Blocked on purpose: not missing. Read now: Classic Outlook's step puts its own notice where they were.
    const images = opts.noPictures ? [] : failedIn(docs[0]).map((img) => img.getAttribute('src') ?? '');
    const standIns = new Set(standInList);
    const author = await missingAuthorFonts(docs[0], standIns, deadline);
    const allFaces = Array.from(docs[0].fonts as unknown as Iterable<FontFace>);
    const loaded = new Set(allFaces.filter((face) => face.status === 'loaded').map((face) => unquote(face.family)));
    // A stand-in that didn't load (a local-only one, such as Consolas's, not on this computer) matters only
    // where the client's text draws with it.
    const used = usedFamilies(docs[0]);
    const standInsMissing = standInList.filter((family) => !loaded.has(family) && used.has(family) && allFaces.some((face) => unquote(face.family) === family));
    const report = processed.frameStep(shown.contentWindow!);
    if (!opts.noPictures) await Promise.all(docs.map((doc) => grayOut(doc, deadline)));
    await until(docs[0].fonts.ready.then(() => undefined), deadline, undefined);
    const system = browser.checkSystemFonts(docs[0], { loaded: [...Array.from(loaded), ...standInsMissing], standIns, webFonts: webFontFamilies(docs[1], standIns) });
    findings.missing = [
      ...standInsMissing.map((family) => ({ kind: 'font' as const, family })),
      ...system.missing,
      ...author.map((a) => ({ kind: 'author-font' as const, ...a })),
      ...images.map((src) => ({ kind: 'image' as const, src })),
    ];
    findings.fonts = system.fonts;
    findings.diagnostics.push(...browser.findings(model, { shown: docs[0], baseline: docs[1], report, types: new Map(), dark: modelDark }), ...ownChecks(variant, html));
    if (/^gmail/.test(variant.client)) findings.clip = { size: processed.size ?? 0, cut: processed.cut };
    if (processed.cut !== null && (variant.client === 'gmail' || variant.client === 'gmail-app' || variant.client === 'gmail-app-other')) {
      const size = processed.size ?? 0;
      findings.diagnostics.push({
        code: 'email/size',
        severity: variant.client === 'gmail' ? 'warning' : 'info',
        message: `The email is ${Math.round(size / 1024)} KB; Gmail clips it after ${Math.round(processed.cut / 1024)} KB ("[Message clipped]")`,
        fix: 'Shorten the email, or move long sections to a page: what follows the clip is behind a link.',
        clients: [variant.client],
      });
    }
    if (model === 'apple-mail-ios') {
      const links = linkDetected(docs[0], detectionOff(docs[1]), useDark, !opts.mark);
      if (links) findings.diagnostics.push(links);
    }
    if (useDark && variant.simulated) darkenOutlook(docs[0]);
    grow(shown);
    // A preview, not a browser: links don't navigate the frame.
    docs[0].addEventListener('click', (ev) => (ev.target as Element | null)?.closest?.('a[href]') && ev.preventDefault(), true);
    findings.ready = findings.missing.length || performance.now() > deadline ? 'incomplete' : 'ok';
  } catch (err) {
    findings.ready = 'error';
    findings.error = err instanceof Error ? err.message : String(err);
  } finally {
    baseline?.remove();
  }
  return { frame: shown, findings };
}

/** One line per finding, for lists and tooltips. */
export function missingLabel(m: Missing): string {
  if (m.kind === 'image') return `Image didn't load: ${m.src}`;
  if (m.kind === 'author-font') return `Web font didn't load: ${m.family}`;
  if (m.kind === 'substituted') return `${m.family}: another font of other widths drew instead`;
  return `Font not on this computer: ${m.family}`;
}
