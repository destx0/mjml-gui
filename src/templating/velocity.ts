/**
 * Apache Velocity (VTL), as used by Marketo email scripts, plus Marketo's
 * `{{lead.Field}}` / `{{my.Token}}` tokens.
 */
import Velocity from 'velocityjs';
import { MarkerInfo, TemplateLanguage, TemplateToken } from './types';

/** Directives that are always directives (others need `(…)` to count as a macro call). */
const BUILTIN = new Set(['if', 'elseif', 'else', 'end', 'foreach', 'set', 'macro', 'parse', 'include', 'stop', 'break', 'evaluate', 'define']);
/** Built-ins that take `(…)`. */
const WITH_ARGS = new Set(['if', 'elseif', 'foreach', 'set', 'macro', 'parse', 'include', 'evaluate', 'define']);

/**
 * Fast pre-check for real Velocity or Marketo syntax — skips hex colors
 * (`#fff`, `#f0f0f0`), anchor links (`#top`), HTML entities (`&#39;`), and
 * prices (`$5`).
 */
export const VELOCITY_SYNTAX_RE =
  /##|#\*|#\[\[|#(?:\{?(?:else|end|stop|break)\b\}?|\{?[a-zA-Z]\w*\}?[ \t]*\()|\$!?\{?[a-zA-Z_]|\{\{\s*[a-zA-Z]/;

/** Index of the `)` matching the `(` at `open`, honoring quotes; -1 if unbalanced. */
export function matchParen(src: string, open: number, closeChar = ')', openChar = '('): number {
  let depth = 0;
  let quote = '';
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === openChar) depth++;
    else if (c === closeChar && --depth === 0) return i;
  }
  return -1;
}

const IDENT = /[a-zA-Z_][\w]*/y;

/** End of the reference starting at `$` (`i`), or `i` when it isn't one. */
export function matchReference(src: string, i: number): number {
  let j = i + 1;
  if (src[j] === '!') j++;
  if (src[j] === '{') {
    const close = matchParen(src, j, '}', '{');
    if (close < 0) return i;
    IDENT.lastIndex = j + 1;
    return IDENT.test(src) ? close + 1 : i;
  }
  IDENT.lastIndex = j;
  if (!IDENT.test(src)) return i;
  j = IDENT.lastIndex;
  // .property, .method(…), [index]
  for (;;) {
    if (src[j] === '.' ) {
      IDENT.lastIndex = j + 1;
      if (!IDENT.test(src)) break;
      j = IDENT.lastIndex;
      if (src[j] === '(') {
        const close = matchParen(src, j);
        if (close < 0) break;
        j = close + 1;
      }
    } else if (src[j] === '[') {
      const close = matchParen(src, j, ']', '[');
      if (close < 0) break;
      j = close + 1;
    } else break;
  }
  return j;
}

export function lexVelocity(src: string): TemplateToken[] {
  const out: TemplateToken[] = [];
  let i = 0;
  let textStart = 0;
  const emit = (kind: TemplateToken['kind'], start: number, end: number, name?: string) => {
    if (start > textStart) out.push({ kind: 'text', text: src.slice(textStart, start), start: textStart, end: start });
    out.push({ kind, text: src.slice(start, end), start, end, ...(name ? { name } : {}) });
    textStart = i = end;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === '\\' && (src[i + 1] === '$' || src[i + 1] === '#')) {
      i += 2;
      continue;
    }
    if (c === '#') {
      if (src.startsWith('##', i)) {
        const nl = src.indexOf('\n', i);
        emit('comment', i, nl < 0 ? src.length : nl);
        continue;
      }
      if (src.startsWith('#*', i)) {
        const close = src.indexOf('*#', i + 2);
        emit('comment', i, close < 0 ? src.length : close + 2);
        continue;
      }
      if (src.startsWith('#[[', i)) {
        const close = src.indexOf(']]#', i + 3);
        emit('literal', i, close < 0 ? src.length : close + 3);
        continue;
      }
      const m = /^#(\{)?([a-zA-Z][\w]*)(\})?/.exec(src.slice(i, i + 80));
      if (m && !!m[1] === !!m[3]) {
        const name = m[2];
        const afterName = i + m[0].length;
        let j = afterName;
        while (src[j] === ' ' || src[j] === '\t') j++;
        if (src[j] === '(' && (WITH_ARGS.has(name) || !BUILTIN.has(name))) {
          const close = matchParen(src, j);
          if (close > 0) {
            emit('directive', i, close + 1, name);
            continue;
          }
        } else if (BUILTIN.has(name) && !WITH_ARGS.has(name)) {
          emit('directive', i, afterName, name);
          continue;
        }
      }
      i++;
      continue;
    }
    if (c === '$') {
      const end = matchReference(src, i);
      if (end > i) {
        emit('reference', i, end);
        continue;
      }
      i++;
      continue;
    }
    if (c === '{' && src[i + 1] === '{') {
      const close = src.indexOf('}}', i + 2);
      const inner = close > 0 ? src.slice(i + 2, close) : '';
      if (close > 0 && inner.length < 200 && !/[\n{}]/.test(inner) && /^\s*[a-zA-Z]/.test(inner)) {
        emit('token', i, close + 2);
        continue;
      }
    }
    i++;
  }
  if (src.length > textStart) out.push({ kind: 'text', text: src.slice(textStart), start: textStart, end: src.length });
  return out;
}

const argsOf = (text: string) => {
  const open = text.indexOf('(');
  return open >= 0 && text.endsWith(')') ? text.slice(open + 1, -1).trim() : '';
};

function describe(text: string): MarkerInfo {
  const src = text.trim();
  const [tok] = lexVelocity(src);
  if (!tok) return { role: 'output', keyword: '', detail: '', family: 'other' };
  const whole = tok.end === src.length;
  if (tok.kind === 'comment' && whole) return { role: 'comment', keyword: '##', detail: src.replace(/^##|^#\*|\*#$/g, '').trim(), family: 'comment' };
  if (tok.kind === 'directive' && whole) {
    const name = tok.name!;
    const detail = argsOf(src);
    switch (name) {
      case 'if':
        return { role: 'open', keyword: '#if', detail, family: 'if' };
      case 'elseif':
        return { role: 'branch', keyword: '#elseif', detail, family: 'if' };
      case 'else':
        return { role: 'branch', keyword: '#else', detail: '', family: 'if' };
      case 'end':
        return { role: 'close', keyword: '#end', detail: '', family: 'other' };
      case 'foreach':
        return { role: 'open', keyword: '#foreach', detail, family: 'loop' };
      case 'macro':
      case 'define':
        return { role: 'open', keyword: `#${name}`, detail, family: 'macro' };
      case 'set':
        return { role: 'statement', keyword: '#set', detail, family: 'set' };
      default:
        return { role: 'statement', keyword: `#${name}`, detail, family: BUILTIN.has(name) ? 'other' : 'macro' };
    }
  }
  return { role: 'output', keyword: tok.kind === 'token' ? '{{ }}' : '$', detail: src, family: 'output' };
}

/** Marketo tokens: `{{lead.First Name:default=friend}}`. */
const MKTO_TOKEN = /\{\{\s*([a-zA-Z]+)\.([^}:]+?)\s*(?::\s*default\s*=\s*([^}]*))?\}\}/g;

/** Marketo system tokens, for previews when the data doesn't set them. */
const SYSTEM_TOKENS: Record<string, string> = {
  unsubscribeLink: 'https://example.com/unsubscribe',
  viewAsWebpageLink: 'https://example.com/view',
  forwardToFriendLink: 'https://example.com/forward',
  date: new Date().toISOString().slice(0, 10),
};

function renderTokens(html: string, data: Record<string, any>) {
  return html.replace(MKTO_TOKEN, (m, ns: string, field: string, fallback?: string) => {
    const scope = ns === 'system' ? { ...SYSTEM_TOKENS, ...(data.system || {}) } : data[ns] ?? data[ns.toLowerCase()];
    const value = scope && typeof scope === 'object' ? scope[field] ?? scope[field.replace(/\s+/g, '')] : undefined;
    if (value != null && value !== '') return String(value);
    return fallback != null ? fallback.trim() : m;
  });
}

/** Data paths a template reads (for scaffolding sample data). */
function variables(src: string): string[] {
  const tokens = lexVelocity(src);
  const locals = new Set<string>(); // #set / #foreach / #macro variables
  const loops = new Map<string, string>(); // loop var → collection path
  const paths = new Set<string>();
  const pathOf = (ref: string) => {
    const body = ref.replace(/^\$!?\{?/, '').replace(/\}$/, '');
    const parts: string[] = [];
    for (const part of body.split('.')) {
      const name = /^[a-zA-Z_]\w*/.exec(part)?.[0];
      if (!name) break;
      if (part.length > name.length) {
        // method call / index: stop here (size(), get(0)…)
        if (/^\(/.test(part.slice(name.length))) break;
        parts.push(name);
        break;
      }
      parts.push(name);
    }
    return parts;
  };
  tokens.forEach((t) => {
    if (t.kind === 'directive') {
      const args = argsOf(t.text);
      if (t.name === 'set') {
        const lhs = /^\s*\$!?\{?([a-zA-Z_]\w*)/.exec(args);
        lhs && locals.add(lhs[1]);
      } else if (t.name === 'foreach') {
        const m = /^\s*\$!?\{?([a-zA-Z_]\w*)\}?\s+in\s+(\$[\s\S]+)$/.exec(args);
        if (m) {
          locals.add(m[1]);
          const coll = pathOf(m[2].trim());
          coll.length && loops.set(m[1], coll.join('.'));
        }
      } else if (t.name === 'macro') {
        Array.from(args.matchAll(/\$([a-zA-Z_]\w*)/g)).forEach((m) => locals.add(m[1]));
      }
      Array.from(args.matchAll(/\$!?\{?[a-zA-Z_][\w.]*/g)).forEach((m) => {
        const parts = pathOf(m[0]);
        parts.length && paths.add(parts.join('.'));
      });
    } else if (t.kind === 'reference') {
      const parts = pathOf(t.text);
      parts.length && paths.add(parts.join('.'));
    } else if (t.kind === 'token') {
      const m = /\{\{\s*([a-zA-Z]+)\.([^}:]+?)\s*(?::|\}\})/.exec(t.text);
      m && paths.add(`${m[1]}.${m[2]}`);
    }
  });
  const out = new Set<string>();
  paths.forEach((p) => {
    const [head, ...rest] = p.split('.');
    if (head === 'velocityCount' || head === 'foreach' || head === 'system') return;
    if (loops.has(head)) rest.length && out.add(`${loops.get(head)}[].${rest.join('.')}`.replace(/\.$/, ''));
    else if (!locals.has(head)) out.add(p);
  });
  // A collection used as a loop source is an array, not a scalar.
  loops.forEach((coll) => {
    if (!Array.from(out).some((p) => p.startsWith(`${coll}[]`))) out.add(`${coll}[]`);
    out.delete(coll);
  });
  return Array.from(out).sort();
}

export const velocity: TemplateLanguage = {
  id: 'velocity',
  label: 'Velocity',
  hasSyntax: (src: string) => VELOCITY_SYNTAX_RE.test(src),
  lex: lexVelocity,
  describe,
  render(html, data) {
    const out = (Velocity as any).render(html, { ...data }, {}, { escape: false });
    return renderTokens(out, data);
  },
  variables,
  snippets: [
    { id: 'if', label: 'If', markers: ['#if($condition)', '#end'] },
    { id: 'if-else', label: 'If / else', markers: ['#if($condition)', '#else', '#end'] },
    { id: 'foreach', label: 'For each', markers: ['#foreach($item in $items)', '#end'] },
    { id: 'set', label: 'Set variable', markers: ['#set($name = "value")'] },
    { id: 'comment', label: 'Comment', markers: ['## Note'] },
    { id: 'output', label: 'Output', markers: ['$variable'] },
  ],
  wrap: {
    condition: ['#if($condition)', '#end'],
    loop: ['#foreach($item in $items)', '#end'],
  },
};

/** Build sample data from variable paths (`lead.FirstName`, `items[].name`). */
export function scaffoldData(paths: string[], existing: Record<string, any> = {}) {
  const data: Record<string, any> = JSON.parse(JSON.stringify(existing || {}));
  const sample = (key: string) => {
    // Words of the key: "firstName", "First Name", "first_name" → first, name
    const words = key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[\s_.-]+/).filter(Boolean);
    const has = (...w: string[]) => w.some((x) => words.includes(x));
    const k = words.join(' ');
    if (k === 'first name' || k === 'firstname') return 'Ana';
    if (k === 'last name' || k === 'lastname') return 'Silva';
    if (has('email')) return 'ana@example.com';
    if (has('url', 'link', 'href', 'website')) return 'https://example.com';
    if (has('country')) return 'US';
    if (has('city')) return 'Lisbon';
    if (has('company')) return 'Acme';
    if (has('count', 'total', 'qty', 'quantity', 'amount', 'price', 'number', 'points')) return 3;
    if (['is', 'has', 'show', 'enabled'].includes(words[0])) return true;
    return words.map((w, i) => (i ? w : w[0].toUpperCase() + w.slice(1))).join(' ');
  };
  paths.forEach((path) => {
    let node: any = data;
    const parts = path.split('.');
    // Template paths come from imported files: never walk into prototypes.
    if (parts.some((p) => /^(__proto__|constructor|prototype)(\[\])?$/.test(p))) return;
    parts.forEach((raw, idx) => {
      if (node == null) return;
      const isArr = raw.endsWith('[]');
      const key = isArr ? raw.slice(0, -2) : raw;
      const last = idx === parts.length - 1;
      if (isArr) {
        if (!Array.isArray(node[key])) node[key] = [{}, {}];
        if (last) return;
        node = node[key];
        // Fill every sample item.
        const rest = parts.slice(idx + 1).join('.');
        (node as any[]).forEach((item, n) => {
          if (typeof item !== 'object' || !item) return;
          const had = new Set(Object.keys(item));
          const sub = scaffoldData([rest], item);
          if (/[a-z]/i.test(rest) && typeof sub === 'object') Object.assign(item, sub);
          // Number the samples just added ("Item 2"); the user's values stay.
          if (n > 0) Object.keys(item).forEach((k) => !had.has(k) && typeof item[k] === 'string' && !/\d$/.test(item[k]) && (item[k] = `${item[k]} ${n + 1}`));
        });
        node = null;
        return;
      }
      if (last) {
        // Respect existing values (including camelCase/spaced equivalents like FirstName vs First Name).
        if (node[key] === undefined && node[key.replace(/\s+/g, '')] === undefined) node[key] = sample(key);
      } else {
        if (typeof node[key] !== 'object' || node[key] === null) node[key] = {};
        node = node[key];
      }
    });
  });
  return data;
}
