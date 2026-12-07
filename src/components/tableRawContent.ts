import type { Editor } from 'grapesjs';

// mj-table content is raw HTML (usually <tr>/<td>). Browser HTML parsing
// shreds table-sectioning tags outside a table context (they get dropped),
// both when the page loads markup and when the editor imports an MJML string.
// The official renderer treats the content as opaque raw HTML
// (mjml-table is an endingTag, see mjml-upstream/packages/mjml-table), so the
// editor parses it in a real table context and converts it to editable
// component definitions (row/cell/image/text) instead of letting the generic
// import shred it.
//
// An mj-table element can't be nested inside another one, so matching each
// opening tag with the first following closing tag is safe.

// Matches <mj-table ...>INNER</mj-table>, capturing attrs (1) and inner (2).
const TABLE_RE = /<mj-table(\s[^>]*)?>([\s\S]*?)<\/mj-table\s*>/gi;

export function stashRawTables(input: string): { html: string; raws: string[] } {
  const raws: string[] = [];
  const html = input.replace(TABLE_RE, (_match, attrs = '', inner) => {
    raws.push(inner);
    return `<mj-table${attrs}></mj-table>`;
  });
  return { html, raws };
}

function parseStyleAttr(style: string): Record<string, string> {
  const result: Record<string, string> = {};
  style.split(';').forEach((rule) => {
    const idx = rule.indexOf(':');
    if (idx > 0) {
      const key = rule.slice(0, idx).trim();
      const value = rule.slice(idx + 1).trim();
      if (key && value) result[key] = value;
    }
  });
  return result;
}

function attrsToDef(el: Element) {
  const attributes: Record<string, string> = {};
  const classes: string[] = [];
  let style: Record<string, string> | undefined;
  Array.from(el.attributes).forEach((attr) => {
    if (attr.name === 'style') {
      const parsed = parseStyleAttr(attr.value);
      if (Object.keys(parsed).length) style = parsed;
    } else if (attr.name === 'class') {
      classes.push(...attr.value.split(' ').map((c) => c.trim()).filter(Boolean));
    } else {
      attributes[attr.name] = attr.value;
    }
  });
  return { attributes, classes, style };
}

const TABLE_TEXT_MARKER = /^__mjml_table_text_(\d+)__$/;
// Matches HTML comments or tags (not bare `<`/`>` operators like `#if($n < 3)`).
const HTML_TOKEN_RE = /<!--[\s\S]*?-->|<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+(?:[^>"']|"[^"]*"|'[^']*')*)?\s*\/?>/g;

/**
 * Stash non-whitespace text between table-structure tags (outside <td>/<th>/
 * <caption>, e.g. Velocity `#foreach` / `#if` / `#end` around `<tr>` rows) as
 * HTML comments so HTML5 table parsing keeps them in place instead of
 * foster-parenting them outside the table.
 */
function protectTableText(raw: string): { html: string; texts: string[] } {
  const texts: string[] = [];
  let out = '';
  let last = 0;
  let cellDepth = 0;

  const flush = (chunk: string) => {
    if (cellDepth === 0 && chunk.trim()) {
      const idx = texts.push(chunk.trim()) - 1;
      out += `<!--__mjml_table_text_${idx}__-->`;
    } else {
      out += chunk;
    }
  };

  let m: RegExpExecArray | null;
  HTML_TOKEN_RE.lastIndex = 0;
  while ((m = HTML_TOKEN_RE.exec(raw))) {
    flush(raw.slice(last, m.index));
    const token = m[0];
    if (!token.startsWith('<!--')) {
      const open = /^<(td|th|caption)(?=[\s/>])/i.exec(token);
      if (open && !/\/>$/.test(token)) cellDepth++;
      else if (/^<\/(td|th|caption)[\s>]/i.test(token)) cellDepth = Math.max(0, cellDepth - 1);
    }
    out += token;
    last = m.index + token.length;
  }
  flush(raw.slice(last));
  return { html: out, texts };
}

function nodesToDefs(container: Element, texts: string[] = []): any[] {
  const defs: any[] = [];
  container.childNodes.forEach((node) => {
    if (node.nodeType === 3) {
      const text = node.nodeValue || '';
      // Drop whitespace-only nodes between table elements, keep real text
      // (including templating placeholders like ${...}).
      if (text.trim()) defs.push({ type: 'textnode', content: text });
    } else if (node.nodeType === 8) {
      const val = node.nodeValue || '';
      const stashed = TABLE_TEXT_MARKER.exec(val);
      if (stashed) {
        defs.push({ type: 'textnode', content: texts[Number(stashed[1])] });
      } else {
        // Keep comments (eg. Outlook conditionals) in raw table content.
        defs.push({ type: 'comment', content: val });
      }
    } else if (node.nodeType === 1) {
      defs.push(elToDef(node as Element, texts));
    }
  });
  return defs;
}

function elToDef(el: Element, texts: string[] = []): any {
  const tag = el.tagName.toLowerCase();
  const { attributes, classes, style } = attrsToDef(el);
  const base: any = { tagName: tag };
  if (Object.keys(attributes).length) base.attributes = attributes;
  if (classes.length) base.classes = classes;
  if (style) base.style = style;

  const children = nodesToDefs(el, texts);
  const textOnly = children.length === 1 && children[0].type === 'textnode';

  switch (tag) {
    case 'tbody':
    case 'thead':
    case 'tfoot':
      return { ...base, type: tag, components: children };
    case 'tr':
      return { ...base, type: 'row', components: children };
    case 'td':
    case 'th':
      return { ...base, type: 'cell', components: children };
    case 'img':
      return { ...base, type: 'image' };
    default:
      // Text-only elements become editable text components, anything else
      // stays a generic wrapper so nested content keeps working.
      return textOnly
        ? { ...base, type: 'text', components: children }
        : { ...base, components: children };
  }
}

/**
 * Parse raw mj-table inner HTML in a real table context (so <tr>/<td>
 * survive) and convert it to editable component definitions with explicit
 * types (core row/cell/image/text). Bare <td> content without a <tr> is
 * wrapped so nothing gets dropped.
 */
export function parseTableDefs(raw: string): any[] {
  // Inert document: no image loads or handlers in the editor's window.
  const { html, texts } = protectTableText(raw);
  const holder = document.implementation.createHTMLDocument('').createElement('table');
  const hasRow = /<tr[\s>]/i.test(html);
  const hasSection = /<(?:tbody|thead|tfoot)[\s>]/i.test(html);
  holder.innerHTML = hasRow ? (hasSection ? html : `<tbody>${html}</tbody>`) : `<tr>${html}</tr>`;
  return nodesToDefs(holder, texts);
}

function collectTables(defs: any, out: any[] = []): any[] {
  const list = Array.isArray(defs) ? defs : [defs];
  for (const def of list) {
    if (!def || typeof def !== 'object') continue;
    if (typeof def.tagName === 'string' && def.tagName.toLowerCase() === 'mj-table') {
      out.push(def);
    }
    if (def.components) collectTables(def.components, out);
  }
  return out;
}

export function restoreTableDefs(defs: any, raws: string[]) {
  const tables = collectTables(defs);
  const count = Math.min(tables.length, raws.length);
  for (let i = 0; i < count; i++) {
    // Replace the shredded child definitions with editable components parsed
    // in a table context. Export serializes these back to equivalent raw HTML.
    tables[i].components = parseTableDefs(raws[i]);
  }
}

/**
 * Patch the single string entry point of the editor parser
 * (Components.parseString -> Parser.parseHtml) so every MJML string import
 * (paste, blocks, code view, API) keeps raw mj-table content as editable
 * components instead of shredded fragments.
 */
export function installRawTableParser(editor: Editor) {
  const parser: any = (editor as any).Parser;
  if (!parser || parser.__mjmlRawTablePatched) return;
  const origParseHtml = parser.parseHtml.bind(parser);
  parser.parseHtml = (input: string, options: any = {}) => {
    if (typeof input !== 'string') return origParseHtml(input, options);
    const { html, raws } = stashRawTables(input);
    const result = origParseHtml(html, options);
    if (raws.length && result && result.html) {
      restoreTableDefs(result.html, raws);
    }
    return result;
  };
  parser.__mjmlRawTablePatched = true;
}
