/** The open email as source: what the canvas holds, and with its components expanded. */
import type { Editor } from 'grapesjs';
import { MahAttr, MahNode, el, isBlankText, text } from '../ast';
import { printMah } from '../format';
import { expandIncludes } from '../include';
import { parseMah } from '../parse';
import { hasSass } from '../styles';
import { documentCss, stylesCached } from './canvas';
import { astOf } from './convert';
import { getMahState, hostOf, isMahActive } from './state';

/** The canvas as .mah source, canonically formatted. */
export function readMah(editor: Editor): string {
  const state = getMahState(editor);
  if (!state) return '';
  const content = astOf(editor.getWrapper()?.components().models || [], editor);
  const nodes: MahNode[] = [];
  const trimEnd = (list: MahNode[]) => {
    const out = list.slice();
    while (out.length && isBlankText(out[out.length - 1])) out.pop();
    return out;
  };
  if (state.body) {
    nodes.push(...trimEnd(state.prefix));
    if (state.bodyBlank && nodes.length) nodes.push(text('\n\n'));
    nodes.push(el('body', state.body.map((a: MahAttr) => ({ ...a })), content), ...state.suffix);
  } else {
    const prefix = trimEnd(state.prefix);
    nodes.push(...prefix, ...(prefix.length && content.length ? [text('\n')] : []), ...content);
  }
  return printMah(nodes, { source: true });
}

let auditCache: { src: string; files: Record<string, string>; out: string } | null = null;

/**
 * The open .mah email with its includes expanded and its stylesheets
 * compiled into a `<style>` block: what the compatibility audit and the
 * template-variable scans should read (components and SCSS included).
 */
export function mahAuditSource(editor: Editor): string {
  const state = getMahState(editor);
  if (!state) return '';
  const src = readMah(editor);
  if (auditCache && auditCache.src === src && auditCache.files === state.files) return auditCache.out;
  let out = src;
  try {
    const files = { ...state.files, [state.path]: src };
    const nodes = expandIncludes(parseMah(src).doc.children, { host: hostOf({ ...state, files }), file: state.path, diagnostics: [] }, src);
    let css = '';
    try {
      css = hasSass() || stylesCached(state) ? documentCss(state) : '';
    } catch {
      // stylesheet errors show in the code view
    }
    out = (css ? `<style>\n${css}\n</style>\n` : '') + printMah(nodes, { source: true });
  } catch {
    // unparseable mid-edit: the raw source
  }
  auditCache = { src, files: state.files, out };
  return out;
}

/** Source for template-variable scans and audits: the open email, includes expanded. */
export function templateSource(editor: Editor): string {
  return isMahActive(editor) ? mahAuditSource(editor) : '';
}
