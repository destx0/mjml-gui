/**
 * Render template syntax (Velocity) out of compiled HTML or
 * subjects using the email's active sample data scenario (when saved) plus
 * scaffolded placeholder/default values for any missing variables.
 */
import { templateSource } from '../mah/editor/source';
import type { Editor } from 'grapesjs';
import { decodeEntities } from '../core/htmlText';
import { getTemplateDataStore, getTemplateLanguage } from '.';
import { activeData, parseScenarios, Scenarios, withDerived } from './scenarios';
import { hasTemplateSyntax } from './transform';
import { scaffoldData } from './velocity';

/** True when any provided string contains template syntax for the editor's language. */
export function hasTemplates(editor: Editor, ...sources: (string | undefined)[]): boolean {
  const lang = getTemplateLanguage(editor);
  if (!lang) return false;
  return sources.some((s) => Boolean(s) && hasTemplateSyntax(lang, s!));
}

/**
 * Load sample data for rendering: starts from the email's active saved scenario
 * (if any) and fills in placeholder values for any variable missing from it.
 */
export async function loadRenderData(editor: Editor, fallbackSource = ''): Promise<Record<string, any>> {
  const lang = getTemplateLanguage(editor);
  if (!lang) return {};
  const saved = await getTemplateDataStore(editor).load().catch(() => null);
  const parsed = parseScenarios(saved);
  const base = parsed ? activeData(parsed) : {};
  let src = fallbackSource;
  try {
    src = templateSource(editor) || fallbackSource;
  } catch {
    // fallbackSource is enough
  }
  return scaffoldData(lang.variables(src), base);
}

/** Render a string with `data` using the editor's template language; falls back cleanly on error. */
export function renderWithData(editor: Editor, text: string, data: Record<string, any>): string {
  const lang = getTemplateLanguage(editor);
  if (!lang || !text || !hasTemplateSyntax(lang, text)) return text;
  try {
    return lang.render(text, data);
  } catch (err: any) {
    editor.log(`Template render failed during export: ${err?.message || err}`, { ns: 'export-template', level: 'warning' });
    return text;
  }
}

/** Extract rendered `<title>` text if present (covers `#set` variables used in `<title>`). */
const renderedTitle = (html: string): string | null => {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return m ? decodeEntities(m[1].trim()) : null;
};

/**
 * Render compiled HTML (and optionally subject) without VM/template syntax,
 * using active sample data or placeholder/default values.
 */
export async function renderTemplateOutput(
  editor: Editor,
  html: string,
  subject?: string,
  preloadedData?: Record<string, any>,
): Promise<{ html: string; subject: string }> {
  const subj = subject ?? '';
  if (!hasTemplates(editor, html, subj)) return { html, subject: subj };
  const data = preloadedData ?? (await loadRenderData(editor, `${html}\n${subj}`));
  const outHtml = renderWithData(editor, html, data);
  let outSubject = subj;
  if (subj && hasTemplates(editor, subj)) {
    const fromHtml = renderedTitle(outHtml);
    const renderedSubj = renderWithData(editor, subj, data);
    // If `<title>` referenced a `#set` local from the email body, prefer the rendered `<title>`.
    outSubject = fromHtml && hasTemplates(editor, renderedSubj) ? fromHtml : renderedSubj;
  }
  return { html: outHtml, subject: outSubject };
}

/**
 * The email as each sample-data scenario receives it (or once with
 * placeholder data when none is saved). What inbox limits apply to: a
 * template holds every branch, a recipient gets one.
 */
export async function renderedScenarios(editor: Editor, html: string): Promise<{ name: string; html: string }[]> {
  const lang = getTemplateLanguage(editor);
  if (!lang || !hasTemplates(editor, html)) return [];
  const saved = await getTemplateDataStore(editor).load().catch(() => null);
  const parsed = parseScenarios(saved);
  let src = html;
  try {
    src = templateSource(editor) || html;
  } catch {
    // compiled HTML is enough
  }
  const paths = lang.variables(src);
  const all: Scenarios = parsed ?? { list: [{ name: 'Sample data', data: {} }], active: '' };
  const out: { name: string; html: string }[] = [];
  all.list.forEach(({ name, data }) => {
    try {
      out.push({ name, html: renderWithData(editor, html, scaffoldData(paths, withDerived(all, data))) });
    } catch {
      // a scenario that doesn't render is the template checks' business
    }
  });
  return out;
}
