/**
 * Keeping template code intact through the editor.
 *
 * Import (`protectTemplates`): directives between elements (`#if(…)` around a
 * section, `#set` before `<mjml>`…) would be dropped by the HTML parser and by
 * MJML. Each becomes a marker element `<mj-raw data-tpl="…">` (the code is
 * URI-encoded so the parser can't touch `&&`, `<` or quotes). An `<mj-raw>`
 * that only holds template code becomes markers too.
 *
 * In files and the code view a marker is a VM comment, written like an MSO
 * conditional comment: `<!--[vm #if($lead.Tier == "Gold")]-->`. Older files
 * (`<mj-raw>#if(…)</mj-raw>`, bare `#if` between elements) still load.
 *
 * Export (`restoreTemplates`): markers print as VM comments (see the
 * component). Template code inside text and attributes comes back from the
 * editor HTML-escaped (`&amp;&amp;`, `&lt;`); this undoes that inside
 * template constructs only.
 *
 * Compile (`vmCommentsToMjml`): VM comments become `<mj-raw>#if(…)</mj-raw>`
 * again, so the HTML carries plain directives (Marketo runs them).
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

/** `<!--[vm CODE]-->` (CODE in group 1). */
const VM_COMMENT = /<!--\[vm\s([\s\S]*?)\]-->/g;
const VM_ONLY = /^<!--\[vm\s([\s\S]*?)\]-->$/;

/** A directive as a VM comment; null when the code can't sit in a comment (holds `-->`). */
export const vmComment = (code: string) => (code.includes('-->') ? null : `<!--[vm ${code}]-->`);
/** The code of a VM comment, or null for any other comment. */
export const vmCode = (comment: string) => VM_ONLY.exec(comment.trim())?.[1].trim() ?? null;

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
    const code = vmCode(m);
    code != null && (changed = true);
    out += piece(text.slice(last, idx)) + (code != null ? `\n${markerTag(code, position)}\n` : m);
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
    const gap = (start: number, end: number) => {
      let text = src.slice(start, end);
      let taken = false;
      // VM comments right under <mjml> are file-start code (printed there on export).
      if (node.tag === 'mjml')
        text = text.replace(VM_COMMENT, (_m, code: string) => {
          leadExtra += `\n${markerTag(code.trim(), 'file-start')}`;
          taken = true;
          return '';
        });
      const markers = gapMarkers(lang, text);
      if (markers != null || taken) edits.push({ start, end, text: markers ?? text });
    };
    let cursor = node.openEnd;
    node.children.forEach((child) => {
      gap(cursor, child.start);
      visit(child);
      cursor = child.end;
    });
    gap(cursor, node.closeStart);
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

/**
 * MJML prints `position="file-start"` raw code only from direct children of
 * <mjml>: move it there (a wrapped VM comment goes there on its own).
 */
export function hoistFileStart(src: string): string {
  const re = /\s*<mj-raw\s+position="file-start"\s*>([\s\S]*?)<\/mj-raw>/g;
  const found: string[] = [];
  const rest = src.replace(re, (m, inner: string) => {
    found.push(vmCode(inner) != null ? inner.trim() : m.trim());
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

/** Where `<mj-raw>` (and so a directive marker) may stand. */
const RAW_PARENTS = new Set(['mjml', 'mj-body', 'mj-wrapper', 'mj-section', 'mj-group', 'mj-column', 'mj-hero', 'mj-icon-card', 'mah-row', 'mah-box']);

/**
 * Before compiling: VM comments back to plain directives — `<mj-raw>#if(…)</mj-raw>`
 * between elements, `position="file-start"` under (or before) <mjml>, the bare
 * code inside text. Elsewhere MJML would drop `<mj-raw>`: the comment stays
 * (Velocity still runs the directive inside it).
 */
export function vmCommentsToMjml(src: string): string {
  if (typeof src !== 'string' || !src.includes('<!--[vm')) return src;
  const roots = scanMjml(src);
  const mjml = roots.find((r) => r.tag === 'mjml');
  /** Innermost element whose content holds `pos`. */
  const holder = (pos: number) => {
    let found: MjmlNode | null = null;
    let level = roots;
    for (;;) {
      const next = level.find((n) => !n.selfClosing && pos >= n.openEnd && pos < n.closeStart);
      if (!next) return found;
      found = next;
      if (ENDING_TAGS.has(next.tag)) return found;
      level = next.children;
    }
  };
  const lead: string[] = [];
  const out = src.replace(VM_COMMENT, (m, raw: string, at: number) => {
    const code = raw.trim();
    const node = holder(at);
    if (!node) {
      if (!mjml || at > mjml.start) return m;
      lead.push(code); // before <mjml>: file-start
      return '';
    }
    if (ENDING_TAGS.has(node.tag)) return code;
    if (node.tag === 'mjml') return `<mj-raw position="file-start">${code}</mj-raw>`;
    return RAW_PARENTS.has(node.tag) ? `<mj-raw>${code}</mj-raw>` : m;
  });
  if (!lead.length) return out;
  const open = /<mjml\b[^>]*>/.exec(out);
  if (!open) return out;
  const at = open.index + open[0].length;
  return `${out.slice(0, at)}${lead.map((c) => `<mj-raw position="file-start">${c}</mj-raw>`).join('')}${out.slice(at)}`;
}

/** Editor containers for template blocks (see templating/logic.ts). */
export const LOGIC_TAGS = { if: 'mah-if', elseif: 'mah-elseif', else: 'mah-else', each: 'mah-each' } as const;
/** The closing directive of a container, when it isn't the language's usual one. */
export const END_ATTR = 'data-tpl-end';
/** Where a container may stand: parents that stack their children (and containers). */
export const LOGIC_HOST_TAGS = ['mj-body', 'mj-wrapper', 'mj-column', 'mj-hero', 'mah-box'];
const NEST_PARENTS = new Set<string>([...LOGIC_HOST_TAGS, ...Object.values(LOGIC_TAGS)]);

const decodeCode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * Markers to containers: among the children of one parent, an `#if` …
 * `#elseif` … `#else` … `#end` run becomes
 * `<mah-if><mah-elseif>…</mah-elseif><mah-else>…</mah-else></mah-if>`, and
 * `#foreach` … `#end` a `<mah-each>`, so the editor can only move, copy or
 * delete a block whole. Containers print the same directives back (see
 * templating/logic.ts): flat files load as trees, trees save as flat files.
 *
 * Only balanced runs between siblings nest; anything else (a block across
 * parents, a stray `#end`, `#macro`, columns side by side) stays markers.
 */
export function nestMarkers(src: string, lang: TemplateLanguage | null): string {
  if (!lang || typeof src !== 'string' || !src.includes(MARKER_ATTR)) return src;
  const closeCode = lang.wrap.condition[1];
  const edits: { start: number; end: number; text: string }[] = [];
  const enc = (code: string) => encodeURIComponent(code);
  type Frame = { kind: 'if' | 'each' | 'opaque'; open: MjmlNode; code: string; branches: { node: MjmlNode; code: string; isElse: boolean }[] };

  const group = (children: MjmlNode[]) => {
    const stack: Frame[] = [];
    children.forEach((child) => {
      if (child.tag !== 'mj-raw' || child.attrs.position || child.attrs[MARKER_ATTR] === undefined) return;
      const code = decodeCode(child.attrs[MARKER_ATTR]);
      const info = lang.describe(code);
      const top = stack[stack.length - 1];
      if (info.role === 'open') {
        stack.push({ kind: info.family === 'if' ? 'if' : info.family === 'loop' ? 'each' : 'opaque', open: child, code, branches: [] });
      } else if (info.role === 'branch') {
        if (!top) return;
        // Branches only in conditions, nothing after an #else.
        if (top.kind !== 'if' || top.branches.some((b) => b.isElse)) top.kind = 'opaque';
        else top.branches.push({ node: child, code, isElse: info.keyword === '#else' });
      } else if (info.role === 'close') {
        const frame = stack.pop();
        if (!frame || frame.kind === 'opaque') return;
        const tag = frame.kind === 'if' ? LOGIC_TAGS.if : LOGIC_TAGS.each;
        const end = code.trim() !== closeCode ? ` ${END_ATTR}="${enc(code)}"` : '';
        edits.push({ start: frame.open.start, end: frame.open.end, text: `<${tag} ${MARKER_ATTR}="${enc(frame.code)}"${end}>` });
        let prev = '';
        frame.branches.forEach((b) => {
          const btag = b.isElse ? LOGIC_TAGS.else : LOGIC_TAGS.elseif;
          edits.push({ start: b.node.start, end: b.node.end, text: `${prev ? `</${prev}>` : ''}<${btag} ${MARKER_ATTR}="${enc(b.code)}">` });
          prev = btag;
        });
        edits.push({ start: child.start, end: child.end, text: `${prev ? `</${prev}>` : ''}</${tag}>` });
      }
    });
  };

  const visit = (node: MjmlNode) => {
    if (node.selfClosing || ENDING_TAGS.has(node.tag)) return;
    if (NEST_PARENTS.has(node.tag)) group(node.children);
    node.children.forEach(visit);
  };
  scanMjml(src).forEach(visit);
  if (!edits.length) return src;
  edits.sort((a, b) => b.start - a.start);
  let out = src;
  edits.forEach((e) => {
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  });
  return out;
}
