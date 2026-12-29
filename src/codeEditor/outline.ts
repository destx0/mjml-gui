/**
 * The email's sections as a tree, from its source: what the Outline lists,
 * what Monaco's sticky scroll pins and the extra folds (Velocity, Outlook
 * conditionals, comment regions).
 *
 * A section is an element named by a comment just before it
 * (`<!-- Hero -->`), an id, a class or its tag (header, footer…), or one of
 * several rows or blocks side by side (named by its text). `#if`/`#foreach`
 * (with their `#else` branches), whole `<!--[if mso]>` blocks,
 * section markers (markers.ts), `<!-- START x -->`…`<!-- END x -->` regions and `<style>` are always in it.
 * Wrappers with nothing to tell them apart are left out (what they hold
 * moves up). Half a ghost table (`<!--[if mso]><table><tr><td><![endif]-->`)
 * is skipped, not nested into.
 */
import { Tok, tokenize } from './beautify';
import { MARKER, readMarker } from './markers';

export type OutlineKind = 'section' | 'if' | 'loop' | 'velocity' | 'branch' | 'mso' | 'region' | 'style' | 'head' | 'component';

export interface OutlineNode {
  kind: OutlineKind;
  label: string;
  /** What it is: `table.hero`, `#foreach`, `Outlook only`… */
  detail: string;
  /** The whole block, its naming comment included. */
  start: number;
  end: number;
  /** Its own start tag or directive (where it folds). */
  headStart: number;
  headEnd: number;
  /** Closed where it should be (only these can be moved). */
  whole: boolean;
  children: OutlineNode[];
}

export interface FoldRange {
  /** 1-based lines, `end` included. */
  start: number;
  end: number;
  kind: 'region' | 'comment' | 'block';
}

interface Raw {
  type: 'el' | 'component' | 'vtl' | 'branch' | 'mso' | 'region' | 'style';
  name: string;
  head: string;
  start: number;
  headStart: number;
  headEnd: number;
  end: number;
  whole: boolean;
  comment: string;
  children: Raw[];
}

const STRUCT = new Set([
  'head', 'body', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'div', 'section', 'header', 'footer', 'nav', 'main',
  'article', 'aside', 'center', 'ul', 'ol', 'li', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'form', 'xml',
]);
/** `.mah` containers: always worth a row (`<col>` is a void tag to HTML; its row stands for it). */
const MAH_STRUCT = new Set(['box', 'row']);
/** A component use in `.mah`: `<IconStat …>`. */
const COMPONENT = /^<\/?([A-Z][A-Za-z0-9]*)/;
/** Velocity between `.mah` elements is written in comments: `<!--[vm #if($x)]-->`. */
const VM_COMMENT = /^<!--\[vm\s+(#[\s\S]*?|\$[\s\S]*?)\s*\]-->$/;
const VM_KIND: Record<string, 'open' | 'mid' | 'end'> = { if: 'open', foreach: 'open', macro: 'open', define: 'open', else: 'mid', elseif: 'mid', end: 'end' };
/** A VM comment read as the directive in it; any other token as it is. */
function asDirective(tok: Tok): Tok {
  const code = tok.t === 'comment' ? VM_COMMENT.exec(tok.raw)?.[1] : undefined;
  if (code === undefined) return tok;
  const word = (VTL_NAME.exec(code) || [])[1] || '';
  // `#if(…)…#end` in one comment is complete on its own.
  const whole = VM_KIND[word] === 'open' && /#\{?end\b/.test(code);
  return { t: 'vtl', kind: whole ? 'line' : (VM_KIND[word] ?? 'line'), raw: code, ws: tok.ws, start: tok.start, end: tok.end };
}
const SEMANTIC: Record<string, string> = { header: 'Header', footer: 'Footer', nav: 'Navigation', main: 'Main', section: 'Section', article: 'Article', aside: 'Aside' };
/** Wrappers that are never sections of their own. */
const LIFT = new Set(['html', 'body', 'tbody', 'thead', 'tfoot', 'xml']);

const attr = (head: string, name: string) => {
  const m = new RegExp(`[\\s"']${name}[ \\t\\n\\r\\f]*=[ \\t\\n\\r\\f]*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(head);
  return m ? (m[2] ?? m[3] ?? m[4] ?? '').trim() : '';
};
const squash = (s: string) => s.replace(/[ \t\n\r\f]+/g, ' ').trim();
const clip = (s: string, n = 48) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const commentText = (raw: string) => squash(raw.replace(/^<!--/, '').replace(/-->$/, ''));
const REGION_OPEN = /^(?:#?region\b|(?:start|begin)\b)[\s:–—-]*(.*)$/i;
const REGION_CLOSE = /^(?:#?endregion\b|end\b)[\s:–—-]*(.*)$/i;
const VTL_NAME = /^#\{?([a-z]+)/;

/** Parses `src` into a raw tree of every structural block. */
function parse(src: string): Raw[] {
  const toks = tokenize(src);
  const root: Raw = { type: 'el', name: '#root', head: '', start: 0, headStart: 0, headEnd: 0, end: src.length, whole: true, comment: '', children: [] };
  const stack: Raw[] = [root];
  const top = () => stack[stack.length - 1];
  /** A short comment right before (only whitespace between): the name of what comes next. */
  let pending: { text: string; start: number } | null = null;
  let claim: { text: string; start: number } | null = null;
  const open = (n: Raw) => {
    if (claim && claim.text) {
      n.comment = claim.text;
      n.start = claim.start;
    }
    top().children.push(n);
    stack.push(n);
  };
  /** Ends what is open above `i` (left unclosed: not whole) at `at`. */
  const cut = (i: number, at: number) => {
    while (stack.length - 1 > i) {
      const n = stack.pop()!;
      n.end = at;
      n.whole = false;
    }
  };
  const isBoundary = (n: Raw) => n.type !== 'el' && n.type !== 'component';

  for (let k = 0; k < toks.length; k++) {
    const tok: Tok = asDirective(toks[k]);
    claim = pending;
    pending = null;
    switch (tok.t) {
      case 'comment': {
        const text = commentText(tok.raw);
        const marker = readMarker(text);
        if (marker) {
          claim = null;
          const name = clip(marker.name);
          if (!marker.end) {
            open({ type: 'region', name, head: tok.raw, start: tok.start, headStart: tok.start, headEnd: tok.end, end: src.length, whole: false, comment: '', children: [] });
            break;
          }
          // Ends the open section of that name (one left open in it isn't whole).
          for (let i = stack.length - 1; i > 0; i--) {
            if (stack[i].type === 'region' && stack[i].name === name) {
              cut(i, tok.start);
              const r = stack.pop()!;
              r.end = tok.end;
              r.whole = true;
              break;
            }
            if (isBoundary(stack[i]) && stack[i].type !== 'region') break;
          }
          break;
        }
        const ro = REGION_OPEN.exec(text);
        const rc = REGION_CLOSE.exec(text);
        if (rc && !ro) {
          // Ends the nearest open region (and what is left open in it).
          for (let i = stack.length - 1; i > 0; i--) {
            if (stack[i].type === 'region') {
              cut(i, tok.start);
              const r = stack.pop()!;
              r.end = tok.end;
              // Whole once its END comment comes (unless something in it wasn't).
              r.whole = true;
              break;
            }
            if (isBoundary(stack[i])) break;
          }
        } else if (ro && ro[1]) {
          claim = null;
          open({ type: 'region', name: clip(ro[1]), head: tok.raw, start: tok.start, headStart: tok.start, headEnd: tok.end, end: src.length, whole: false, comment: '', children: [] });
        } else if (text && !text.includes('\n') && text.length <= 60 && !/^[-=*#_ ]*$/.test(text)) {
          pending = { text: clip(text.replace(/^[-=*#_ ]+|[-=*#_ ]+$/g, ''), 60), start: tok.start };
        }
        break;
      }
      case 'open': {
        const use = COMPONENT.exec(tok.raw)?.[1];
        if (use && tok.void) {
          top().children.push({ type: 'component', name: use, head: tok.raw, start: claim?.start ?? tok.start, headStart: tok.start, headEnd: tok.end, end: tok.end, whole: true, comment: claim?.text ?? '', children: [] });
          break;
        }
        if (tok.void || !(use || STRUCT.has(tok.name) || MAH_STRUCT.has(tok.name))) break;
        if (use) {
          open({ type: 'component', name: use, head: tok.raw, start: tok.start, headStart: tok.start, headEnd: tok.end, end: src.length, whole: false, comment: '', children: [] });
          break;
        }
        open({ type: 'el', name: tok.name, head: tok.raw, start: tok.start, headStart: tok.start, headEnd: tok.end, end: src.length, whole: false, comment: '', children: [] });
        break;
      }
      case 'close': {
        const use = COMPONENT.exec(tok.raw)?.[1];
        if (!use && !STRUCT.has(tok.name) && !MAH_STRUCT.has(tok.name)) break;
        for (let i = stack.length - 1; i > 0; i--) {
          const n = stack[i];
          if (use ? n.type === 'component' && n.name === use : n.type === 'el' && n.name === tok.name) {
            cut(i, tok.start);
            const done = stack.pop()!;
            done.end = tok.end;
            done.whole = true;
            break;
          }
          // Closes something opened outside this #if / conditional: that block isn't whole.
          if (isBoundary(n)) {
            n.whole = false;
            break;
          }
        }
        break;
      }
      case 'raw': {
        if (tok.name === 'style') {
          const n: Raw = { type: 'style', name: 'style', head: tok.raw.slice(0, tok.raw.indexOf('>') + 1), start: tok.start, headStart: tok.start, headEnd: tok.start + tok.raw.indexOf('>') + 1, end: tok.end, whole: true, comment: '', children: [] };
          if (claim) {
            n.comment = claim.text;
            n.start = claim.start;
          }
          top().children.push(n);
        }
        break;
      }
      case 'condOpen': {
        // Whole (its tags balance): a block; else half a ghost table, skipped.
        let j = k + 1;
        const tags: string[] = [];
        let balanced = true;
        let blocks = false;
        for (; j < toks.length && toks[j].t !== 'condClose' && toks[j].t !== 'condOpen'; j++) {
          const t = toks[j];
          if (t.t === 'open' && !t.void) {
            tags.push(t.name);
            if (STRUCT.has(t.name) || t.name.includes(':')) blocks = true;
          } else if (t.t === 'close') {
            if (tags[tags.length - 1] === t.name) tags.pop();
            else balanced = false;
          }
        }
        if (j >= toks.length || toks[j].t !== 'condClose') break;
        if (!balanced || tags.length || !blocks) {
          k = j;
          break;
        }
        open({ type: 'mso', name: squash(tok.raw), head: tok.raw, start: tok.start, headStart: tok.start, headEnd: tok.end, end: src.length, whole: true, comment: '', children: [] });
        break;
      }
      case 'condClose': {
        for (let i = stack.length - 1; i > 0; i--) {
          if (stack[i].type === 'mso') {
            cut(i, tok.start);
            stack.pop()!.end = tok.end;
            break;
          }
          if (isBoundary(stack[i])) break;
        }
        break;
      }
      case 'vtl': {
        const name = (VTL_NAME.exec(tok.raw) || [])[1] || '';
        if (tok.kind === 'open') {
          open({ type: 'vtl', name, head: tok.raw, start: tok.start, headStart: tok.start, headEnd: tok.end, end: src.length, whole: true, comment: '', children: [] });
        } else if (tok.kind === 'mid' || tok.kind === 'end') {
          let i = stack.length - 1;
          while (i > 0 && !isBoundary(stack[i])) i--;
          let n = stack[i];
          if (n.type === 'branch') {
            cut(i, tok.start);
            stack.pop()!.end = tok.start;
            i--;
            n = stack[i];
          } else if (n.type === 'vtl') {
            cut(i, tok.start);
          }
          if (n.type !== 'vtl') break;
          // Tags left open in a branch: the #if isn't whole either.
          const leftOpen = (b: Raw): boolean => b.children.some((c) => (!isBoundary(c) && !c.whole) || leftOpen(c));
          if (leftOpen(n)) n.whole = false;
          if (tok.kind === 'mid') {
            const b: Raw = { type: 'branch', name, head: tok.raw, start: tok.start, headStart: tok.start, headEnd: tok.end, end: src.length, whole: true, comment: '', children: [] };
            n.children.push(b);
            stack.push(b);
          } else {
            stack.pop();
            n.end = tok.end;
          }
        }
        break;
      }
      default:
        break;
    }
  }
  cut(0, src.length);
  return root.children;
}

const hasBlockChild = (n: Raw) => n.children.some((c) => c.type === 'el' || c.type === 'component' || c.type === 'vtl' || c.type === 'mso');

/** Text the block shows (tags, comments and directives taken out): its name when it has no other. */
function snippet(src: string, n: Raw): string {
  const body = src
    .slice(n.headEnd, n.end)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(style|script)[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/##[^\n]*/g, ' ')
    .replace(/#\{?(if|elseif|foreach|set|macro|define|parse|include|evaluate)\}?\s*\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, ' ')
    .replace(/#\{?(else|end|break|stop)\}?/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&[a-z]+;|&#\d+;/gi, ' ');
  const text = squash(body);
  if (text && !/^#\{?(if|foreach|set)\b/.test(text)) return clip(text, 40);
  const alt = /<img\b[^>]*\balt\s*=\s*("([^"]+)"|'([^']+)')/i.exec(src.slice(n.headEnd, n.end));
  if (alt) return clip(squash(alt[2] ?? alt[3]), 40);
  if (/<img\b/i.test(src.slice(n.headEnd, n.end))) return 'Image';
  return '';
}

function toNode(src: string, n: Raw, kind: OutlineKind, label: string, detail: string, children: OutlineNode[]): OutlineNode {
  return { kind, label, detail, start: n.start, end: n.end, headStart: n.headStart, headEnd: n.headEnd, whole: n.whole, children };
}

/** How many blocks use each class: a class on three or more is a layout utility, not a name. */
function classUse(list: Raw[], counts = new Map<string, number>()) {
  for (const n of list) {
    if (n.type === 'el') for (const c of Array.from(new Set(attr(n.head, "class").split(/\s+/).filter(Boolean)))) counts.set(c, (counts.get(c) || 0) + 1);
    classUse(n.children, counts);
  }
  return counts;
}

function select(src: string, list: Raw[], uses: Map<string, number>): OutlineNode[] {
  const out: OutlineNode[] = [];
  const named = new Map<OutlineNode, Raw>();
  const sameTag = (n: Raw) => list.filter((s) => s.type === 'el' && s.name === n.name).length;
  for (const n of list) {
    const kids = () => select(src, n.children, uses);
    if (n.type === 'style') {
      const media = (src.slice(n.headEnd, n.end).match(/@media/gi) || []).length;
      out.push(toNode(src, n, 'style', n.comment || 'Styles', media ? `<style> · ${media} @media` : '<style>', []));
      continue;
    }
    if (n.type === 'region') {
      out.push(toNode(src, n, 'region', n.name, 'region', kids()));
      continue;
    }
    if (n.type === 'mso') {
      const not = /!\s*mso/i.test(n.name);
      out.push(toNode(src, n, 'mso', n.comment || n.name, not ? 'Not Outlook' : 'Outlook only', kids()));
      continue;
    }
    if (n.type === 'vtl' || n.type === 'branch') {
      const kind: OutlineKind = n.type === 'branch' ? 'branch' : n.name === 'foreach' ? 'loop' : n.name === 'if' ? 'if' : 'velocity';
      const label = clip(squash(n.head), 60);
      out.push(toNode(src, n, kind, n.comment ? `${n.comment} · ${label}` : label, `#${n.name}`, kids()));
      continue;
    }
    if (n.type === 'component') {
      const says = ['title', 'heading', 'label', 'name', 'text'].map((a) => attr(n.head, a)).find(Boolean) || snippet(src, n);
      out.push(toNode(src, n, 'component', n.comment || n.name, n.comment ? n.name : says ? `“${clip(says, 40)}”` : 'component', kids()));
      continue;
    }
    // Elements.
    if (n.name === 'head') {
      out.push(toNode(src, n, 'head', n.comment || 'Head', '<head>', kids()));
      continue;
    }
    const id = attr(n.head, 'id');
    const cls = attr(n.head, 'class');
    const classes = cls.split(/\s+/).filter((c) => c && !/[$#{]/.test(c));
    const firstClass = classes.find((c) => (uses.get(c) || 0) < 3) || '';
    const aria = attr(n.head, 'aria-label');
    // A class names a block of blocks; a leaf (a paragraph, a cell of text) needs a comment, id or label.
    const container = hasBlockChild(n);
    const name = n.comment || aria || id || (container ? firstClass : '') || SEMANTIC[n.name] || '';
    const detail = `${n.name}${id && !/[$#{]/.test(id) ? `#${id}` : ''}${classes[0] ? `.${firstClass || classes[0]}` : ''}`;
    const keep = !LIFT.has(n.name) && (!!name || MAH_STRUCT.has(n.name) || (sameTag(n) >= 2 && container));
    if (!keep) {
      out.push(...kids());
      continue;
    }
    let children = kids();
    let label = name;
    let det = detail;
    // A block around just one section: one entry (moving the outer block), named by the inner one when it has no name.
    if (children.length === 1 && children[0].kind === 'section') {
      const only = children[0];
      if (!name) {
        label = only.label;
        det = `${detail} › ${only.detail}`;
        children = only.children;
      } else if (only.label.startsWith('“') || only.label === name) {
        children = only.children;
      }
    }
    if (!label) {
      const s = snippet(src, n);
      label = s ? `“${s}”` : detail;
    }
    const node = toNode(src, n, 'section', label, det, children);
    if (!n.comment && !id && !aria && name) named.set(node, n);
    out.push(node);
  }
  // Siblings named alike by their class: told apart by their text.
  out.forEach((node) => {
    const raw = named.get(node);
    if (!raw || out.filter((o) => o.label === node.label).length < 2) return;
    const s = snippet(src, raw);
    if (s) node.label = `${node.label} · “${s}”`;
  });
  return out;
}

/** The email's outline (empty when there's nothing to tell apart). */
export function buildOutline(src: string): OutlineNode[] {
  if (!src.trim()) return [];
  const raw = parse(src);
  return select(src, raw, classUse(raw));
}

/** 1-based line of each offset, by binary search over the line starts. */
export function lineIndex(src: string): (offset: number) => number {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === 10) starts.push(i + 1);
  return (offset: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

/**
 * Folds Monaco's HTML folding doesn't know: each `#if`/`#elseif`/`#else`
 * branch and `#foreach` (up to the line before the next directive),
 * Outlook conditionals, comment regions and long comments.
 */
export function velocityFolds(src: string): FoldRange[] {
  const lineOf = lineIndex(src);
  const out: FoldRange[] = [];
  const add = (a: number, b: number, kind: FoldRange['kind']) => b > a && out.push({ start: a, end: b, kind });
  const walk = (list: Raw[]) => {
    for (const n of list) {
      if (n.type === 'vtl') {
        const marks = [n.headStart, ...n.children.filter((c) => c.type === 'branch').map((b) => b.headStart)];
        const endLine = lineOf(Math.max(n.headStart, n.end - 1));
        marks.forEach((m, i) => {
          const next = i + 1 < marks.length ? lineOf(marks[i + 1]) : endLine;
          add(lineOf(m), next - 1, 'block');
        });
      } else if (n.type === 'mso' || n.type === 'region') {
        add(lineOf(n.headStart), lineOf(Math.max(n.headStart, n.end - 1)) - 1, n.type === 'region' ? 'region' : 'block');
      }
      walk(n.children);
    }
  };
  walk(parse(src));
  // Every multi-line conditional comment, whole or half (one fold each).
  for (const tok of tokenize(src)) {
    if (tok.t === 'comment' && tok.raw.includes('\n')) add(lineOf(tok.start), lineOf(tok.end - 1), 'comment');
  }
  return out;
}

/** The outline's nodes from the top down to the deepest one holding `offset`. */
export function pathAt(nodes: OutlineNode[], offset: number): OutlineNode[] {
  const path: OutlineNode[] = [];
  let list = nodes;
  for (;;) {
    const hit = list.find((n) => offset >= n.start && offset < n.end);
    if (!hit) return path;
    path.push(hit);
    list = hit.children;
  }
}

/** Every node, depth first. */
export function flatten(nodes: OutlineNode[]): OutlineNode[] {
  const out: OutlineNode[] = [];
  const walk = (l: OutlineNode[]): void => l.forEach((n) => {
    out.push(n);
    walk(n.children);
  });
  walk(nodes);
  return out;
}

/**
 * Where "next / previous section" stops: your own sections (markers.ts)
 * when the email has any, otherwise the top two levels of the outline.
 */
export function sectionStops(nodes: OutlineNode[]): OutlineNode[] {
  const all = flatten(nodes);
  const own = all.filter((n) => n.kind === 'region');
  if (own.length) return own;
  const out: OutlineNode[] = [];
  for (const n of nodes) {
    out.push(n);
    out.push(...n.children);
  }
  return out.sort((a, b) => a.headStart - b.headStart);
}

/** The stop after (dir 1) or before (dir -1) `offset`, wrapping around. */
export function stepSection(nodes: OutlineNode[], offset: number, dir: 1 | -1): OutlineNode | null {
  const stops = sectionStops(nodes);
  if (!stops.length) return null;
  if (dir === 1) return stops.find((n) => n.headStart > offset) ?? stops[0];
  for (let i = stops.length - 1; i >= 0; i--) if (stops[i].headStart < offset) return stops[i];
  return stops[stops.length - 1];
}

/**
 * Widens lines `startLine`…`endLine` until neither end cuts through a tag,
 * a comment, a Velocity directive or a `<style>` (a comment there would break
 * it): where a section's start and end comments can go.
 */
export function sectionLines(src: string, startLine: number, endLine: number): { start: number; end: number } {
  const toks = tokenize(src).filter((t) => t.t !== 'text');
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
  const lineAt = (off: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= off) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const lineEnd = (line: number) => (line < starts.length ? starts[line] - 1 : src.length);
  let a = Math.max(1, Math.min(starts.length, startLine));
  let b = Math.max(a, Math.min(starts.length, endLine));
  for (let k = 0; k < 8; k++) {
    const from = starts[a - 1];
    const to = lineEnd(b);
    let na = a;
    let nb = b;
    for (const t of toks) {
      if (t.start < from && from < t.end) na = Math.min(na, lineAt(t.start));
      if (t.start < to && to < t.end) nb = Math.max(nb, lineAt(t.end - 1));
    }
    if (na === a && nb === b) break;
    a = na;
    b = nb;
  }
  return { start: a, end: b };
}

/**
 * Wraps lines `startLine`…`endLine` (1-based, whole lines) of `src` in a
 * section of your own: its START marker above, its END marker
 * below (markers.ts), indented like the first line. Returns the new text and where the
 * name sits in it (to select it).
 */
export function wrapSection(src: string, startLine: number, endLine: number, name: string): { text: string; nameStart: number; nameEnd: number } {
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
  const a = starts[Math.max(0, Math.min(starts.length - 1, startLine - 1))];
  const lastStart = starts[Math.max(0, Math.min(starts.length - 1, endLine - 1))];
  let b = src.indexOf('\n', lastStart);
  if (b < 0) b = src.length;
  else if (src[b - 1] === '\r') b--;
  const indent = /^[ \t]*/.exec(src.slice(a))![0];
  const open = `${indent}${MARKER.before}`;
  const head = `${open}${name}${MARKER.start}${eol}`;
  const tail = `${eol}${indent}${MARKER.before}${name}${MARKER.end}`;
  const text = src.slice(0, a) + head + src.slice(a, b) + tail + src.slice(b);
  return { text, nameStart: a + open.length, nameEnd: a + open.length + name.length };
}

/**
 * Moves the whole block `node` before or after `target` (whole lines when
 * they stand on their own), indented like `target`. Null when it can't:
 * either isn't whole, or the target is inside the block.
 */
export function moveBlock(src: string, node: OutlineNode, target: OutlineNode, where: 'before' | 'after'): { text: string; start: number; end: number } | null {
  if (!node.whole || !target.whole || node === target) return null;
  if (target.start >= node.start && target.end <= node.end) return null;
  if (node.start >= target.start && node.end <= target.end) return null;
  const lineStart = (i: number) => src.lastIndexOf('\n', i - 1) + 1;
  const lineEnd = (i: number) => {
    const e = src.indexOf('\n', i);
    return e < 0 ? src.length : e + 1;
  };
  const blank = (a: number, b: number) => /^[ \t]*$/.test(src.slice(a, b));
  const wholeLines = (n: OutlineNode) => {
    const ls = lineStart(n.start);
    const le = lineEnd(n.end);
    const own = blank(ls, n.start) && /^[ \t]*\r?\n?$/.test(src.slice(n.end, le));
    return own ? { a: ls, b: le, own } : { a: n.start, b: n.end, own };
  };
  const from = wholeLines(node);
  const to = wholeLines(target);
  let block = src.slice(from.a, from.b);
  let at = where === 'before' ? to.a : to.b;
  if (from.own && to.own) {
    // Indent like the target.
    const indentOf = (s: string) => (/^[ \t]*/.exec(s) || [''])[0];
    const have = indentOf(block);
    const want = indentOf(src.slice(to.a));
    if (have !== want) block = block.replace(/^[ \t]*/gm, (m) => (m.startsWith(have) ? want + m.slice(have.length) : m));
    if (!/\n$/.test(block)) block += '\n';
  } else {
    // Mid-line (minified): next to the target as it is.
    block = src.slice(node.start, node.end);
    from.a = node.start;
    from.b = node.end;
    at = where === 'before' ? target.start : target.end;
  }
  const removed = src.slice(0, from.a) + src.slice(from.b);
  const pos = at > from.a ? at - (from.b - from.a) : at;
  const text = removed.slice(0, pos) + block + removed.slice(pos);
  return { text, start: pos, end: pos + block.length };
}
