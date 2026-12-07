/**
 * Email support in the MJML code view: squiggles for features that break
 * in the chosen inboxes, and a hover on every detected feature (safe ones
 * too) with the verdict, the clients that fail, notes and what to use.
 */
import type { Editor } from 'grapesjs';
import { getWebFonts } from '../webFonts';
import { CompatHit, analyzeSource } from './analyze';
import {
  caniemailUrl,
  compressClients,
  estimatedSupport,
  featureBySlug,
  loadCompat,
  targetsFor,
  tierInfo,
  verdict,
  alternativeFor,
  compatData,
} from './data';
import { CompatIssue, diagnose, visibleIssues } from './diagnose';
import { compatSettings, onCompatSettings } from './settings';

export const cmdCompatGuide = 'mjml-compat-guide';
const OWNER = 'email-compat';
const GUIDE_COMMAND = 'mahmail.compatGuide';

interface ModelState {
  hits: CompatHit[];
  issues: CompatIssue[];
  editor: Editor;
}
const models = new WeakMap<object, ModelState>();
const registered = new WeakSet<object>();
let lastEditor: Editor | null = null;

const md = (s: string) => s.replace(/([\\`*_{}[\]()#+\-.!<>|])/g, '\\$1');

/** Hover markdown for one hit. */
export function hoverMarkdown(hit: CompatHit, families = compatSettings().families): string | null {
  const f = featureBySlug(hit.slug);
  if (!f) return null;
  const targets = targetsFor(families);
  const v = verdict(f, targets);
  const info = tierInfo(v.tier);
  const est = estimatedSupport(f);
  const lines: string[] = [];
  lines.push(`**${md(f.title)}** — ${info.label} · ${est.y}% supported, ${est.a}% partly (all tested clients)`);
  if (v.tier === 'safe') lines.push('Works in every client you check for.');
  if (v.no.length) lines.push(`**Not supported:** ${md(compressClients(v.no, targets))}`);
  if (v.partial.length) lines.push(`**Partly:** ${md(compressClients(v.partial, targets))}`);
  if (v.tier === 'unknown') lines.push(md(info.description));
  const nums = Array.from(new Set([...v.no, ...v.partial].flatMap((s) => s.notes))).sort((a, b) => +a - +b);
  const notes = nums.map((n) => f.notesByNum?.[n] && `${n}. ${md(f.notesByNum[n])}`).filter(Boolean);
  notes.length && lines.push(notes.join('  \n'));
  f.notes && v.tier !== 'safe' && lines.push(`_${md(f.notes)}_`);
  if (hit.mjml && v.tier !== 'safe') lines.push('_On an MJML attribute: MJML keeps the layout working; the look differs in those clients._');
  const alt = v.tier !== 'safe' && v.tier !== 'partial' ? alternativeFor(f.slug) : undefined;
  alt && lines.push(`**Instead:** ${md(alt)}`);
  const args = encodeURIComponent(JSON.stringify([f.slug]));
  lines.push(`[Open in Email support guide](command:${GUIDE_COMMAND}?${args}) · [caniemail.com](${caniemailUrl(f.slug)})`);
  return lines.join('\n\n');
}

const SEVERITY: Record<string, string> = { error: 'Error', warning: 'Warning', hint: 'Hint' };

function registerOnce(monaco: any) {
  if (registered.has(monaco)) return;
  registered.add(monaco);
  try {
    monaco.editor.registerCommand?.(GUIDE_COMMAND, (_acc: unknown, slug?: string) => lastEditor?.runCommand(cmdCompatGuide, { slug }));
  } catch {
    // older Monaco: the caniemail link still works
  }
  monaco.languages.registerHoverProvider('mjml', {
    provideHover(model: any, position: any) {
      const state = models.get(model);
      if (!state || !compatData()) return null;
      const offset = model.getOffsetAt(position);
      const hits = state.hits.filter((h) => h.start <= offset && offset <= h.end);
      if (!hits.length) return null;
      // Narrowest first (a unit inside a declaration), at most three.
      hits.sort((a, b) => a.end - a.start - (b.end - b.start));
      const seen = new Set<string>();
      const contents = hits
        .filter((h) => !seen.has(h.slug) && seen.add(h.slug))
        .slice(0, 3)
        .map((h) => hoverMarkdown(h))
        .filter(Boolean)
        .map((value) => ({ value, isTrusted: true, supportHtml: false }));
      if (!contents.length) return null;
      const h0 = hits[0];
      const a = model.getPositionAt(h0.start);
      const b = model.getPositionAt(h0.end);
      return { range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column), contents };
    },
  });
}

export interface CompatEditorHandle {
  issues: () => CompatIssue[];
  /** Re-check now (e.g. after the text was replaced). */
  refresh: () => void;
  /** Select and show a hit in the code. */
  reveal: (issue: CompatIssue) => void;
  dispose: () => void;
}

/** Attach checks to a Monaco editor holding MJML. */
export function attachCompat(editor: Editor, monaco: any, codeEditor: any, onUpdate?: (issues: CompatIssue[]) => void): CompatEditorHandle {
  registerOnce(monaco);
  lastEditor = editor;
  let timer: any = null;
  let issues: CompatIssue[] = [];
  let disposed = false;

  const run = () => {
    timer = null;
    if (disposed) return;
    const model = codeEditor.getModel?.();
    if (!model) return;
    loadCompat()
      .then(() => {
        if (disposed || codeEditor.getModel?.() !== model) return;
        const src = model.getValue();
        const { families, level } = compatSettings();
        const webFonts = getWebFonts(editor).map((f) => f.family);
        const hits = analyzeSource(src, { webFonts });
        issues = diagnose(src, { families, webFonts, hits });
        models.set(model, { hits, issues, editor });
        const markers = visibleIssues(issues, level === 'all' ? 'all' : level).map((i) => {
          const a = model.getPositionAt(i.hit.start);
          const b = model.getPositionAt(Math.max(i.hit.end, i.hit.start + 1));
          return {
            severity: monaco.MarkerSeverity[SEVERITY[i.severity]],
            // What to use instead is in the hover right below.
            message: i.message.split(' Instead: ')[0],
            source: 'Email support',
            code: { value: i.feature.slug, target: monaco.Uri.parse(caniemailUrl(i.feature.slug)) },
            startLineNumber: a.lineNumber,
            startColumn: a.column,
            endLineNumber: b.lineNumber,
            endColumn: b.column,
          };
        });
        monaco.editor.setModelMarkers(model, OWNER, markers);
        onUpdate?.(issues);
      })
      .catch(() => {
        // Data chunk failed to load (offline): no checks, editing unaffected.
      });
  };
  const schedule = (delay = 350) => {
    timer && clearTimeout(timer);
    timer = setTimeout(run, delay);
  };

  const sub = codeEditor.onDidChangeModelContent?.(() => schedule());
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
      focusSub?.dispose?.();
      offSettings();
      try {
        const model = codeEditor.getModel?.();
        model && monaco.editor.setModelMarkers(model, OWNER, []);
      } catch {
        // editor already gone
      }
    },
  };
}
