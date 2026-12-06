/**
 * Keeping template code intact through the editor.
 *
 * Import (`protectTemplates`): directives between elements (`#if(…)` around a
 * section, `#set` before `<mjml>`…) would be dropped by the HTML parser and by
 * MJML. Each becomes a marker element `<mj-raw data-tpl="…">` (the code is
 * URI-encoded so the parser can't touch `&&`, `<` or quotes). An `<mj-raw>`
 * that only holds template code becomes markers too.
 *
 * Export (`restoreTemplates`): markers print as `<mj-raw>#if(…)</mj-raw>`
 * (see the component). Template code inside text and attributes comes back
 * from the editor HTML-escaped (`&amp;&amp;`, `&lt;`); this undoes that inside
 * template constructs only.
 */
import { ENDING_TAGS, MjmlNode, scanMjml } from '../mjmlScan';
import { TemplateLanguage, TemplateToken } from './types';

export const MARKER_ATTR = 'data-tpl';

/** Fast pre-check for whether `src` may contain template syntax for `lang`. */
export const hasTemplateSyntax = (lang: TemplateLanguage, src: string) =>
  lang.hasSyntax ? lang.hasSyntax(src) : lang.lex(src).some((t) => t.kind !== 'text');

/** Split text found between elements into marker sources. */
export function splitMarkers(lang: TemplateLanguage, text: string): string[] {
  const out: string[] = [];
  let run = '';
  const flush = () => {
    run.trim() && out.push(run.trim());
    run = '';
  };
  lang.lex(text).forEach((t: TemplateToken) => {
    if (t.kind === 'directive' || t.kind === 'comment' || t.kind === 'literal') {
      flush();
      out.push(t.text.trim());
    } else if (t.kind === 'text' && /\n/.test(t.text)) {
      // Line breaks separate outputs; keep each line's own text.
      const lines = t.text.split('\n');
      run += lines[0];
      lines.slice(1).forEach((line) => {
        flush();
        run = line;
      });
    } else run += t.text;
  });
  flush();
  return out;
}

/** Does this text hold only template code (and whitespace)? */
export function isOnlyTemplate(lang: TemplateLanguage, text: string) {
  const tokens = lang.lex(text);
  return tokens.some((t) => t.kind !== 'text') && tokens.every((t) => t.kind !== 'text' || !t.text.trim());
}

export const markerTag = (code: string, position = '') =>
  `<mj-raw ${MARKER_ATTR}="${encodeURIComponent(code)}"${position ? ` position="${position}"` : ''}></mj-raw>`;

const HTML_COMMENT = /<!--[\s\S]*?-->/g;

/** Markers for a gap of text between elements (HTML comments stay as they are). */
function gapMarkers(lang: TemplateLanguage, text: string, position = '') {
  if (!text.trim()) return null;
  let out = '';
  let last = 0;
  let changed = false;
  const piece = (chunk: string) => {
    if (!chunk.trim() || !lang.lex(chunk).some((t) => t.kind !== 'text')) return chunk;
    const markers = splitMarkers(lang, chunk);
    if (!markers.length) return chunk;
    changed = true;
    return `\n${markers.map((m) => markerTag(m, position)).join('\n')}\n`;
  };
  text.replace(HTML_COMMENT, (m, idx: number) => {
    out += piece(text.slice(last, idx)) + m;
    last = idx + m.length;
    return m;
  });
  out += piece(text.slice(last));
  return changed ? out : null;
}

export function protectTemplates(src: string, lang: TemplateLanguage | null): string {
  if (!lang || typeof src !== 'string' || (!src.includes(MARKER_ATTR) && !hasTemplateSyntax(lang, src))) return src;
  const roots = scanMjml(src);
  if (!roots.length) return src;
  const edits: { start: number; end: number; text: string }[] = [];

  // "file-start" code sits right under <mjml> in files; in the editor it
  // lives at the top of <mj-body> (see hoistFileStart for the way back).
  let leadExtra = '';
  const visit = (node: MjmlNode) => {
    if (node.selfClosing) return;
    if (node.tag === 'mj-raw' && node.parent?.tag === 'mjml' && node.attrs.position === 'file-start') {
      const inner = node.attrs[MARKER_ATTR] ? decodeURIComponent(node.attrs[MARKER_ATTR]) : src.slice(node.openEnd, node.closeStart);
      if (node.attrs[MARKER_ATTR] || isOnlyTemplate(lang, inner)) {
        leadExtra += `\n${splitMarkers(lang, inner).map((m) => markerTag(m, 'file-start')).join('\n')}`;
        edits.push({ start: node.start, end: node.end, text: '' });
        return;
      }
    }
    if (node.tag === 'mj-raw') {
      const inner = src.slice(node.openEnd, node.closeStart);
      if (!node.attrs[MARKER_ATTR] && isOnlyTemplate(lang, inner)) {
        const markers = splitMarkers(lang, inner).map((m) => markerTag(m, node.attrs.position || ''));
        edits.push({ start: node.start, end: node.end, text: markers.join('\n') });
      }
      return;
    }
    if (ENDING_TAGS.has(node.tag)) return;
    let cursor = node.openEnd;
    node.children.forEach((child) => {
      const gap = gapMarkers(lang, src.slice(cursor, child.start));
      gap != null && edits.push({ start: cursor, end: child.start, text: gap });
      visit(child);
      cursor = child.end;
    });
    const tail = gapMarkers(lang, src.slice(cursor, node.closeStart));
    tail != null && edits.push({ start: cursor, end: node.closeStart, text: tail });
  };
  roots.forEach(visit);

  // Code outside <mjml> (e.g. `#set` at the top of a .vm file) moves into
  // <mj-body>; "file-start" markers still print before everything.
  const mjml = roots.find((r) => r.tag === 'mjml');
  const body = mjml?.children.find((c) => c.tag === 'mj-body');
  if (mjml && body && !body.selfClosing) {
    const before = src.slice(0, mjml.start);
    const after = src.slice(mjml.end);
    let lead = before.trim() ? gapMarkers(lang, before, 'file-start') : null;
    if (leadExtra) lead = `${lead || ''}${leadExtra}\n`;
    const trail = after.trim() ? gapMarkers(lang, after) : null;
    if (lead != null) {
      before.trim() && edits.push({ start: 0, end: mjml.start, text: '' });
      edits.push({ start: body.openEnd, end: body.openEnd, text: lead });
    }
    if (trail != null) {
      edits.push({ start: body.closeStart, end: body.closeStart, text: trail });
      edits.push({ start: mjml.end, end: src.length, text: '' });
    }
  }

  if (!edits.length) return src;
  // Apply back to front; insertions at the same offset keep their order.
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let out = src;
  edits.forEach((e) => {
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  });
  return out;
}

const decodeText = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|#39|#039|apos);/g, (_m, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#039': "'", apos: "'" })[e]!);
/** Inside an attribute value a `"` would end it: use Velocity's other quote. */
const decodeAttr = (s: string) => s.replace(/&(amp|lt|gt);/g, (_m, e: string) => ({ amp: '&', lt: '<', gt: '>' })[e]!).replace(/&quot;/g, "'");

/** MJML prints `position="file-start"` raw code only from direct children of <mjml>. */
export function hoistFileStart(src: string): string {
  const re = /\s*<mj-raw\s+position="file-start"\s*>([\s\S]*?)<\/mj-raw>/g;
  const found: string[] = [];
  const rest = src.replace(re, (m) => {
    found.push(m.trim());
    return '';
  });
  if (!found.length) return src;
  const open = /<mjml\b[^>]*>/.exec(rest);
  if (!open) return src;
  const at = open.index + open[0].length;
  return `${rest.slice(0, at)}\n  ${found.join('\n  ')}${rest.slice(at)}`;
}

/** Undo HTML escaping inside template code (text and attribute values). */
export function restoreTemplates(src: string, lang: TemplateLanguage | null): string {
  if (!lang || !/&(amp|lt|gt|quot|#39|#039|apos);/.test(src)) return src;
  // Where tags are, to tell attribute values from text.
  const tags: [number, number][] = [];
  const tagRe = /<\/?[a-zA-Z][^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(src))) tags.push([m.index, m.index + m[0].length]);
  const inTag = (pos: number) => {
    let lo = 0;
    let hi = tags.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (tags[mid][1] <= pos) lo = mid + 1;
      else if (tags[mid][0] > pos) hi = mid - 1;
      else return true;
    }
    return false;
  };
  let out = '';
  let last = 0;
  lang.lex(src).forEach((t) => {
    if (t.kind === 'text' || t.kind === 'literal' || !/&[a-z#0-9]+;/.test(t.text)) return;
    out += src.slice(last, t.start) + (inTag(t.start) ? decodeAttr(t.text) : decodeText(t.text));
    last = t.end;
  });
  return last ? out + src.slice(last) : src;
}
