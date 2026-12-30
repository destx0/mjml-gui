/**
 * Apache Velocity (VTL), as Java renders it. `{{name}}` (a component's prop,
 * or another tool's code in a pasted email) is kept as written, never filled in.
 */
import Velocity from 'velocityjs';
import { IncludeFiles, MarkerInfo, TemplateLanguage, TemplateToken } from './types';
import { velocityGrammar } from './velocityGrammar';
import { TOOL_CALL, toolsFor } from './velocityTools';

/** Directives that are always directives (others need `(…)` to count as a macro call). */
const BUILTIN = new Set(['if', 'elseif', 'else', 'end', 'foreach', 'set', 'macro', 'parse', 'include', 'stop', 'break', 'evaluate', 'define']);
/** Built-ins that take `(…)`. */
const WITH_ARGS = new Set(['if', 'elseif', 'foreach', 'set', 'macro', 'parse', 'include', 'evaluate', 'define']);

/**
 * Fast pre-check for template code (Velocity, `{{…}}`) — skips hex colors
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

/**
 * Flag words in the preview: true/false and yes/no in any case, and real
 * booleans, are one flag each (the user's choice, 2026-12-18), so `True`,
 * `TRUE`, `Yes` and a derived `true` all match `"true"`. Only in `==`, `!=`,
 * `.equals` and `.equalsIgnoreCase`: `#if($x)` keeps Java's rule (any text,
 * even "false", is true).
 */
const FLAG_WORDS: Record<string, boolean> = { true: true, false: false, yes: true, no: false };
export const flagOf = (v: unknown): boolean | undefined =>
  typeof v === 'boolean' ? v : typeof v === 'string' && Object.prototype.hasOwnProperty.call(FLAG_WORDS, v.trim().toLowerCase()) ? FLAG_WORDS[v.trim().toLowerCase()] : undefined;
/** Both flags: whether they're the same one; otherwise undefined (compare as usual). */
export const sameFlag = (a: unknown, b: unknown): boolean | undefined => {
  const x = flagOf(a);
  const y = flagOf(b);
  return x === undefined || y === undefined ? undefined : x === y;
};

/**
 * Java `String` methods Velocity templates call on values that are strings
 * in Java (`$flag.equalsIgnoreCase("true")`, `$name.trim()`):
 * JavaScript strings don't have most of them. Sample data often holds
 * booleans or numbers where Java has strings, so those count as strings too.
 */
const JAVA_STRING: Record<string, (s: string, ...args: any[]) => unknown> = {
  equalsIgnoreCase: (s, o) => o != null && (sameFlag(s, o) ?? s.toLowerCase() === String(o).toLowerCase()),
  equals: (s, o) => o != null && (sameFlag(s, o) ?? s === String(o)),
  isEmpty: (s) => s.length === 0,
  isBlank: (s) => !s.trim(),
  trim: (s) => s.trim(),
  contains: (s, o) => o != null && s.includes(String(o)),
  startsWith: (s, o) => o != null && s.startsWith(String(o)),
  endsWith: (s, o) => o != null && s.endsWith(String(o)),
  toLowerCase: (s) => s.toLowerCase(),
  toUpperCase: (s) => s.toUpperCase(),
  length: (s) => s.length,
  toString: (s: string) => s,
  compareTo: (s, o) => (s === String(o) ? 0 : s < String(o) ? -1 : 1),
  compareToIgnoreCase: (s, o) => JAVA_STRING.compareTo(s.toLowerCase(), String(o ?? '').toLowerCase()),
  indexOf: (s, o) => s.indexOf(String(o)),
  substring: (s, a, b) => s.substring(Number(a), b == null ? undefined : Number(b)),
  replace: (s, a, b) => s.split(String(a)).join(String(b ?? '')),
  charAt: (s, i) => s.charAt(Number(i)),
  concat: (s, o) => s + String(o ?? ''),
};

/** Collections: Java `List` / `Map` checks the sample data's arrays and objects answer too. */
const JAVA_COLLECTION: Record<string, (c: any, ...args: any[]) => unknown> = {
  isEmpty: (c) => (Array.isArray(c) ? c.length === 0 : Object.keys(c).length === 0),
  contains: (c, o) => (Array.isArray(c) ? c.some((v) => v === o || String(v) === String(o)) : false),
  containsKey: (c, k) => !Array.isArray(c) && Object.prototype.hasOwnProperty.call(c, String(k)),
};

const isScalar = (v: unknown) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

/** velocityjs `customMethodHandlers`: Java methods on sample data values. */
export const JAVA_METHOD_HANDLERS = [
  {
    uid: 'mahmail: java string',
    match: ({ property, context }: { property: string; context: unknown }) => isScalar(context) && Object.prototype.hasOwnProperty.call(JAVA_STRING, property),
    resolve: ({ property, context, params }: { property: string; context: unknown; params: unknown[] }) => JAVA_STRING[property](String(context), ...params),
  },
  {
    uid: 'mahmail: java collection',
    match: ({ property, context }: { property: string; context: unknown }) =>
      !!context && typeof context === 'object' && Object.prototype.hasOwnProperty.call(JAVA_COLLECTION, property) && typeof (context as any)[property] !== 'function',
    resolve: ({ property, context, params }: { property: string; context: unknown; params: unknown[] }) => JAVA_COLLECTION[property](context, ...params),
  },
];

/** Every `$reference` (with its `.method(…)` calls) in a piece of code. */
function referencesIn(code: string): string[] {
  const out: string[] = [];
  for (let i = code.indexOf('$'); i >= 0; i = code.indexOf('$', i + 1)) {
    const end = matchReference(code, i);
    if (end > i) {
      out.push(code.slice(i, end));
      i = end - 1;
    }
  }
  return out;
}

/** Data paths a template reads (for scaffolding sample data). */
function variables(src: string): string[] {
  const tokens = lexVelocity(src);
  const locals = new Set<string>(); // #set / #foreach / #macro variables
  const loops = new Map<string, string>(); // loop var → collection path
  const paths = new Set<string>();
  const pathOf = (ref: string) => {
    if (TOOL_CALL.test(ref)) return [];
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
        // `in $items`, or a range / list (`in [1..100]`): the loop variable is local either way.
        const m = /^\s*\$!?\{?([a-zA-Z_]\w*)\}?\s+in\s+([\s\S]+)$/.exec(args);
        if (m) {
          locals.add(m[1]);
          const coll = m[2].trim().startsWith('$') ? pathOf(m[2].trim()) : [];
          coll.length && loops.set(m[1], coll.join('.'));
        }
      } else if (t.name === 'macro') {
        Array.from(args.matchAll(/\$([a-zA-Z_]\w*)/g)).forEach((m) => locals.add(m[1]));
      }
      referencesIn(args).forEach((ref) => {
        const parts = pathOf(ref);
        parts.length && paths.add(parts.join('.'));
      });
    } else if (t.kind === 'reference') {
      const parts = pathOf(t.text);
      parts.length && paths.add(parts.join('.'));
    }
  });
  const out = new Set<string>();
  paths.forEach((p) => {
    const [head, ...rest] = p.split('.');
    if (head === 'velocityCount' || head === 'foreach') return;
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

const V = Velocity as any;
const RENDER_CONFIG = { escape: false, customMethodHandlers: JAVA_METHOD_HANDLERS };

/**
 * velocityjs reads `&&` and `||` from left to right; Java Velocity reads `&&`
 * first (`$a || $b && $c` is `$a || ($b && $c)`). Put such conditions
 * together again, as Java does; what is in parentheses stays.
 */
function javaOrder(node: any): any {
  if (Array.isArray(node)) return node.map(javaOrder);
  if (!node || typeof node !== 'object') return node;
  const isJoin = (n: any) => n?.type === 'math' && (n.operator === '&&' || n.operator === '||');
  if (!isJoin(node)) return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, v && typeof v === 'object' ? javaOrder(v) : v]));
  // Left to right: groups of `&&`, joined by `||`.
  const groups: any[][] = [[]];
  const walk = (n: any) => {
    if (!isJoin(n)) return void groups[groups.length - 1].push(javaOrder(n));
    walk(n.expression[0]);
    n.operator === '||' && groups.push([]);
    walk(n.expression[1]);
  };
  walk(node);
  const join = (list: any[], operator: string) => list.reduce((a, b) => ({ type: 'math', expression: [a, b], operator }));
  return join(groups.map((g) => join(g, '&&')), '||');
}

/**
 * velocityjs with flag words compared as flags in `==` and `!=` (see
 * `sameFlag`). An override on the instance: this build is ES5, which can't
 * extend velocityjs's class.
 */
function flagCompile(code: string): any {
  const c = new V.Compile(javaOrder(V.parse(code)), RENDER_CONFIG);
  const base = c.getExpression.bind(c) as (ast: any) => unknown;
  c.getExpression = (ast: any): unknown => {
    if (ast && ast.type === 'math' && (ast.operator === '==' || ast.operator === '!=')) {
      const a = c.getExpression(ast.expression[0]);
      const b = c.getExpression(ast.expression[1]);
      // eslint-disable-next-line eqeqeq -- velocityjs's own comparison
      const eq = sameFlag(a, b) ?? a == b;
      return ast.operator === '==' ? eq : !eq;
    }
    return base(ast);
  };
  return c;
}

/** Files that bring in each other end here (Java stops at 10 too: `directive.parse.max_depth`). */
const MAX_DEPTH = 10;

/** `#parse` and `#include`: the file's text, or the directive as code when there is no such file. */
function includeMacros(c: any, files?: IncludeFiles) {
  let depth = 0;
  const asCode = (name: string, args: unknown[]) => `#${name}(${args.map((a) => (a === undefined || a === null ? '?' : `"${a}"`)).join(', ')})`;
  return {
    parse: (path: unknown) => {
      const text = depth < MAX_DEPTH && typeof path === 'string' ? files?.(path) : undefined;
      if (text === undefined) return asCode('parse', [path]);
      depth++;
      try {
        // In the same context: what the file sets, the template can read.
        return c.renderAstList(javaOrder(V.parse(text)), c.contextId);
      } finally {
        depth--;
      }
    },
    include: (...paths: unknown[]) => paths.map((p) => (typeof p === 'string' ? files?.(p) : undefined) ?? asCode('include', [p])).join(''),
  };
}

/** The code with that of the files it brings in, to tell which tools it calls. */
function withIncluded(code: string, files: IncludeFiles, seen = new Set<string>()): string {
  const more = Array.from(code.matchAll(/#\{?parse\}?\s*\(\s*["']([^"'$]+)["']/g), ([, path]) => {
    if (seen.has(path)) return '';
    seen.add(path);
    const text = files(path);
    return text ? withIncluded(text, files, seen) : '';
  });
  return [code, ...more].join('\n');
}

function run(code: string, ctx: Record<string, unknown>, files?: IncludeFiles): string {
  const c = flagCompile(code);
  return c.render(ctx, includeMacros(c, files));
}

/** The values after running `#set` lines on `data` (a copy): what they set, by name. */
export function runSets(code: string, data: Record<string, unknown>): Record<string, unknown> {
  const ctx: Record<string, unknown> = { ...toolsFor(code), ...data };
  run(code, ctx);
  return ctx;
}

export const velocity: TemplateLanguage = {
  id: 'velocity',
  label: 'Velocity',
  hasSyntax: (src: string) => VELOCITY_SYNTAX_RE.test(src),
  lex: lexVelocity,
  describe,
  render(html, data, files) {
    return run(html, { ...toolsFor(files && /#\{?parse\b/.test(html) ? withIncluded(html, files) : html), ...data }, files);
  },
  variables,
  snippets: [
    { id: 'if', label: '#if', markers: ['#if($condition)', '#end'] },
    { id: 'if-else', label: '#if / #else', markers: ['#if($condition)', '#else', '#end'] },
    { id: 'foreach', label: '#foreach', markers: ['#foreach($item in $items)', '#end'] },
    { id: 'set', label: '#set', markers: ['#set($name = "value")'] },
    { id: 'comment', label: 'Comment', markers: ['## Note'] },
    { id: 'output', label: 'Output', markers: ['$variable'] },
  ],
  wrap: {
    condition: ['#if($condition)', '#end'],
    loop: ['#foreach($item in $items)', '#end'],
  },
  branches: { elseif: '#elseif($condition)', else: '#else' },
  grammar: velocityGrammar,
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
    // Flags (`isVip`, `ifMemRegistered`, `hasOrders`): `true`. Templates that
    // compare them as Java strings (`.equalsIgnoreCase("true")`) still match.
    if (['is', 'if', 'has', 'show', 'enabled', 'can', 'should', 'was', 'did'].includes(words[0])) return true;
    return words.map((w, i) => (i ? w : w[0].toUpperCase() + w.slice(1))).join(' ');
  };
  /** `items` → "Item", "Item 2". */
  const plainItems = (key: string) => {
    const one = sample(key.replace(/ies$/, 'y').replace(/([^s])s$/, '$1'));
    return typeof one === 'string' && !/[@/]/.test(one) ? [one, `${one} 2`] : [one, one];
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
        // Nothing of an item is read by name: the items are plain values (`$item`).
        if (!Array.isArray(node[key])) node[key] = last ? plainItems(key) : [{}, {}];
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
