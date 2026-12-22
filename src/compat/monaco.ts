/**
 * Compatibility in the code editors (.mah, its stylesheets, Studio's HTML): squiggles for features that break
 * in the chosen inboxes (the line says where: "Fails in Outlook Windows"),
 * and a hover on every detected feature (safe ones too): the verdict, one
 * line per outcome (fails / partly / works, with the catch), what to use
 * instead and a link to the Compatibility page.
 *
 * Monaco's own marker row repeats the line message, so the code view's
 * stylesheet hides it for these markers (they link to GUIDE_COMMAND).
 */
import type { Editor } from 'grapesjs';
import { getWebFonts } from '../webFonts';
import { CompatHit, analyzeSource } from './analyze';
import { SupportEntry, alternativeFor, compatData, featureBySlug, loadCompat, noteText, shortClients, targetsFor, tierInfo, verdict } from './data';
import { CompatIssue, diagnose, visibleIssues } from './diagnose';
import { compatSettings, onCompatSettings } from './settings';
import { isMahActive } from '../mah/editor/state';
import { ignoreRules } from '../codeEditor/ignore';
import { pace } from '../codeEditor/pace';
import { isRuleOff } from './lintConfig';
import { linkDiagnostics } from './linkChecks';
import { htmlQuality } from './sourceQuality';
import { COMPAT_NAME, MARK_SVG, MarkKind, TIER_MARK } from './ui';

import { cmdCompatGuide } from '../core/contracts';

export { cmdCompatGuide };
const OWNER = 'email-compat';
export const LINKS_OWNER = 'email-links';
export const GUIDE_COMMAND = 'mahmail.compatGuide';

interface ModelState {
  hits: CompatHit[];
  issues: CompatIssue[];
  editor: Editor;
}
/** What the editor holds: .mah, plain email HTML, or a project stylesheet. */
export type CompatFormat = 'mah' | 'html' | 'stylesheet';
const LANGUAGES = ['mah', 'html', 'css', 'scss'];
const guideUris = new Map<string, any>();
/** The link that opens a feature on the Compatibility page. */
const guideUri = (monaco: any, slug: string) => {
  let uri = guideUris.get(slug);
  uri || guideUris.set(slug, (uri = monaco.Uri.parse(`command:${GUIDE_COMMAND}?${encodeURIComponent(JSON.stringify([slug]))}`)));
  return uri;
};
const models = new WeakMap<object, ModelState>();
const registered = new WeakSet<object>();
let lastEditor: Editor | null = null;

/** Hover colors, baked in: Monaco's markdown keeps only hex colors and data-URI images. */
export interface HoverPalette {
  y: string;
  a: string;
  n: string;
  muted: string;
}
const FALLBACK: HoverPalette = { y: '#a7c080', a: '#dbbc7f', n: '#e67e80', muted: '#7a8478' };

function themePalette(): HoverPalette {
  if (typeof document === 'undefined') return FALLBACK;
  const css = getComputedStyle(document.documentElement);
  const hex = (name: string, fallback: string) => {
    const v = css.getPropertyValue(name).trim();
    return /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback;
  };
  return { y: hex('--mj-success', FALLBACK.y), a: hex('--mj-warn', FALLBACK.a), n: hex('--mj-danger', FALLBACK.n), muted: hex('--mj-fg-3', FALLBACK.muted) };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** caniemail note markdown (`code`, [links](…)) → hover HTML. */
const noteHtml = (s: string) =>
  esc(noteText(s))
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');

function markImg(kind: MarkKind, color: string) {
  const svg = MARK_SVG[kind].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/currentColor/g, color);
  return `<img src="data:image/svg+xml,${encodeURIComponent(svg)}" width="13" height="13" alt="">`;
}
const colored = (color: string, html: string) => `<span style="color:${color};">${html}</span>`;

/**
 * Hover for one hit, as sections (Monaco draws a rule between them):
 * verdict and outcomes, what to use instead, the link. Safe: one line.
 */
export function hoverMarkdown(hit: CompatHit, families = compatSettings().families, palette: HoverPalette = FALLBACK): string[] | null {
  const f = featureBySlug(hit.slug);
  if (!f) return null;
  const targets = targetsFor(families);
  const v = verdict(f, targets);
  const info = tierInfo(v.tier);
  const tierColor = { y: palette.y, a: palette.a, warn: palette.a, n: palette.n, u: palette.muted }[TIER_MARK[v.tier]];
  const name = `<strong>${esc(f.title)}</strong>`;
  if (v.tier === 'safe') return [`<p>${name}&nbsp;&nbsp;${markImg('y', palette.y)}&nbsp;${colored(palette.y, 'Works in all your inboxes')}</p>`];
  if (v.tier === 'unknown') return [`<p>${name}&nbsp;&nbsp;${colored(palette.muted, 'No test data for your inboxes')}</p>`];

  const head = `<p>${name}&nbsp;&nbsp;${markImg(TIER_MARK[v.tier], tierColor)}&nbsp;${colored(tierColor, `<strong>${esc(info.label)}</strong>`)}</p>`;
  const notesOf = (list: SupportEntry[]) =>
    Array.from(new Set(list.flatMap((e) => e.notes)))
      .map((n) => f.notesByNum?.[n])
      .filter(Boolean)
      .map((t) => noteHtml(t!))
      .join(' ');
  const row = (kind: MarkKind, color: string, list: SupportEntry[], dim = false) => {
    if (!list.length) return '';
    const who = esc(shortClients(list, targets));
    const notes = dim ? '' : notesOf(list);
    return `<tr><td>${markImg(kind, color)}</td><td>${dim ? colored(palette.muted, who) : who}${notes ? ` ${colored(palette.muted, `· ${notes}`)}` : ''}</td></tr>`;
  };
  const table = `<table><tbody>${row('n', palette.n, v.no)}${row('a', palette.a, v.partial)}${row('y', palette.y, v.yes, true)}</tbody></table>`;
  const onAttr = hit.onAttr ? `<p>${colored(palette.muted, 'On a layout attribute: the layout holds; only the look differs there.')}</p>` : '';
  const sections = [head + table + onAttr];
  const alt = v.tier !== 'partial' ? alternativeFor(f.slug) : undefined;
  alt && sections.push(`<p>${colored(palette.muted, 'Instead')}&nbsp;&nbsp;${esc(alt)}</p>`);
  sections.push(`[Open in ${COMPAT_NAME}](command:${GUIDE_COMMAND}?${encodeURIComponent(JSON.stringify([f.slug]))})`);
  return sections;
}

const SEVERITY: Record<string, string> = { error: 'Error', warning: 'Warning', hint: 'Hint' };

function registerOnce(monaco: any) {
  if (registered.has(monaco)) return;
  registered.add(monaco);
  try {
    monaco.editor.registerCommand?.(GUIDE_COMMAND, (_acc: unknown, slug?: string) => lastEditor?.runCommand(cmdCompatGuide, { slug }));
  } catch {
    // older Monaco: no command links; the hover still explains
  }
  const hover = {
    provideHover(model: any, position: any) {
      const state = models.get(model);
      if (!state || !compatData()) return null;
      const offset = model.getOffsetAt(position);
      const hits = state.hits.filter((h) => h.start <= offset && offset <= h.end);
      if (!hits.length) return null;
      // Narrowest first (a unit inside a declaration), at most three.
      hits.sort((a, b) => a.end - a.start - (b.end - b.start));
      const seen = new Set<string>();
      const palette = themePalette();
      const contents = hits
        .filter((h) => !seen.has(h.slug) && seen.add(h.slug))
        .slice(0, 3)
        .flatMap((h) => hoverMarkdown(h, compatSettings().families, palette) || [])
        .map((value) => ({ value, isTrusted: true, supportHtml: true }));
      if (!contents.length) return null;
      const h0 = hits[0];
      const a = model.getPositionAt(h0.start);
      const b = model.getPositionAt(h0.end);
      return { range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column), contents };
    },
  };
  LANGUAGES.forEach((language) => monaco.languages.registerHoverProvider(language, hover));
}

export interface CompatEditorHandle {
  issues: () => CompatIssue[];
  /** Re-check now (e.g. after the text was replaced). */
  refresh: () => void;
  /** Select and show a hit in the code. */
  reveal: (issue: CompatIssue) => void;
  dispose: () => void;
}

export interface CompatAttachOptions {
  onUpdate?: (issues: CompatIssue[]) => void;
  /** What the model on screen holds; null: nothing to check (test data). Default: .mah, or HTML with no .mah open. */
  format?: (model: any) => CompatFormat | null;
  /** Check plain HTML's links and images too (the .mah code view has its own lens for them). */
  links?: boolean;
}

/** Attach checks to a Monaco editor; they follow its model. */
export function attachCompat(editor: Editor, monaco: any, codeEditor: any, { onUpdate, format, links: withLinks }: CompatAttachOptions = {}): CompatEditorHandle {
  registerOnce(monaco);
  lastEditor = editor;
  let timer: any = null;
  let issues: CompatIssue[] = [];
  let disposed = false;
  /** What the last check took, ms. */
  let cost = 0;

  const run = () => {
    timer = null;
    if (disposed) return;
    const model = codeEditor.getModel?.();
    if (!model) return;
    loadCompat()
      .then(() => {
        if (disposed || codeEditor.getModel?.() !== model) return;
        const started = performance.now();
        const src = model.getValue();
        const { families, level } = compatSettings();
        const webFonts = getWebFonts(editor).map((f) => f.family);
        const kind = format ? format(model) : isMahActive(editor) ? 'mah' : 'html';
        const hits = kind ? analyzeSource(src, { webFonts, mah: kind === 'mah', stylesheet: kind === 'stylesheet' }) : [];
        // Ignore comments (`<!-- mah-ignore-next-line html-semantics -->`) silence a feature.
        const ignored = ignoreRules(src);
        issues = diagnose(src, { families, webFonts, hits }).filter(
          (i) => !ignored(model.getPositionAt(i.hit.start).lineNumber, { rule: i.feature.slug, group: 'compat' }),
        );
        models.set(model, { hits, issues, editor });
        const markers = visibleIssues(issues, level === 'all' ? 'all' : level).map((i) => {
          const a = model.getPositionAt(i.hit.start);
          const b = model.getPositionAt(Math.max(i.hit.end, i.hit.start + 1));
          return {
            severity: monaco.MarkerSeverity[SEVERITY[i.severity]],
            // What to use instead is in the hover right below.
            message: i.message,
            source: COMPAT_NAME,
            // Opens the feature on the Compatibility page; also how the hover CSS finds these rows.
            code: { value: i.feature.slug, target: guideUri(monaco, i.feature.slug) },
            startLineNumber: a.lineNumber,
            startColumn: a.column,
            endLineNumber: b.lineNumber,
            endColumn: b.column,
          };
        });
        monaco.editor.setModelMarkers(model, OWNER, markers);
        const off = (rule: string) => isRuleOff(editor, rule);
        const links = withLinks && kind === 'html' && level !== 'off' ? [...linkDiagnostics(src, off), ...htmlQuality(src, off)] : [];
        withLinks && monaco.editor.setModelMarkers(
          model,
          LINKS_OWNER,
          links
            .map((d) => ({ d, a: model.getPositionAt(d.start), b: model.getPositionAt(d.end) }))
            .filter(({ d, a }) => !ignored(a.lineNumber, { rule: d.code!, group: 'mah' }))
            .map(({ d, a, b }) => ({
              severity: d.severity === 'info' ? monaco.MarkerSeverity.Info ?? monaco.MarkerSeverity.Hint : monaco.MarkerSeverity.Warning,
              message: d.message,
              source: d.source,
              code: d.code,
              startLineNumber: a.lineNumber,
              startColumn: a.column,
              endLineNumber: b.lineNumber,
              endColumn: b.column,
            })),
        );
        onUpdate?.(issues);
        cost = performance.now() - started;
      })
      .catch(() => {
        // Data chunk failed to load (offline): no checks, editing unaffected.
      });
  };
  const schedule = (delay = pace(cost)) => {
    timer && clearTimeout(timer);
    timer = setTimeout(run, delay);
  };

  const sub = codeEditor.onDidChangeModelContent?.(() => schedule());
  const modelSub = codeEditor.onDidChangeModel?.(() => schedule(0));
  const focusSub = codeEditor.onDidFocusEditorText?.(() => (lastEditor = editor));
  const offSettings = onCompatSettings(() => schedule(0));
  schedule(0);

  return {
    issues: () => issues,
    refresh: () => schedule(0),
    reveal: (issue) => {
      const model = codeEditor.getModel?.();
      if (!model) return;
      const a = model.getPositionAt(issue.hit.start);
      const b = model.getPositionAt(issue.hit.end);
      codeEditor.setSelection(new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column));
      codeEditor.revealRangeInCenterIfOutsideViewport?.(new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column));
      codeEditor.focus?.();
    },
    dispose: () => {
      disposed = true;
      timer && clearTimeout(timer);
      sub?.dispose?.();
      modelSub?.dispose?.();
      focusSub?.dispose?.();
      offSettings();
      try {
        const model = codeEditor.getModel?.();
        [OWNER, LINKS_OWNER].forEach((owner) => model && monaco.editor.setModelMarkers(model, owner, []));
      } catch {
        // editor already gone
      }
    },
  };
}
