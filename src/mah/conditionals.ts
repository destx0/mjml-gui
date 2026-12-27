/**
 * Conditional comments don't nest. Outlook skips what is between
 * `<!--[if !mso]><!-->` and the first `<![endif]-->`, whichever that is, so a
 * rounded button, a background picture or another hidden block inside
 * something kept from Outlook (`hide-on="desktop"`) would end the hiding
 * halfway, and leave its closing tags behind.
 *
 * Inside such a range nothing needs saying to Outlook: its own blocks go, and
 * inner "not Outlook" pairs are unwrapped.
 */
import { MahNode, isElement } from './ast';

/** Opened and shown to other clients · an Outlook-only block · the end of an opened one. */
const TOKEN =
  /(<!--\[if\b[^\]]*\]>\s*(?:<!--\s*)?-->|<!--\[if\b[^\]]*\]>\s*<!-->|<!\[if\b[^\]]*\]>)|(<!--\[if\b[\s\S]*?<!\[endif\]\s*-->)|(<!--+\s*<!\[endif\]\s*-->|<!\[endif\]>)/gi;

/** Its condition is false in classic Outlook: `!mso`, `!(gte mso 9)`, `!vml`. */
const skipsOutlook = (token: string) => /^<!(?:--)?\[if\s+\(?\s*!\s*\(?[^\]]*\b(?:mso|vml)\b/i.test(token);

type Holder = Extract<MahNode, { type: 'comment' | 'declaration' }>;

interface Token {
  node: Holder;
  start: number;
  end: number;
  kind: 'open' | 'block' | 'close';
  hides: boolean;
}

function tokensOf(nodes: MahNode[], out: Token[] = []): Token[] {
  for (const n of nodes) {
    if (isElement(n)) tokensOf(n.children, out);
    // (A `<raw>` is a comment node with any HTML in it: several of them.)
    else if (n.type === 'comment' || n.type === 'declaration') {
      for (const m of n.value.matchAll(TOKEN)) {
        out.push({ node: n, start: m.index, end: m.index + m[0].length, kind: m[1] ? 'open' : m[2] ? 'block' : 'close', hides: !!m[1] && skipsOutlook(m[1]) });
      }
    }
  }
  return out;
}

/** Leaves one conditional comment around each thing kept from Outlook, and none in it. */
export function flattenHidden(roots: MahNode[]): void {
  const tokens = tokensOf(roots);
  const drop = new Set<Token>();
  const open: number[] = [];
  tokens.forEach((t, i) => {
    if (t.kind === 'open') open.push(i);
    if (t.kind !== 'close') return;
    const from = open.pop();
    if (from !== undefined && tokens[from].hides) tokens.slice(from + 1, i).forEach((inner) => drop.add(inner));
  });
  if (!drop.size) return;
  const cut = new Map<MahNode, Token[]>();
  drop.forEach((t) => cut.set(t.node, [...(cut.get(t.node) || []), t]));
  const clean = (nodes: MahNode[]): void => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (isElement(n)) clean(n.children);
      const gone = cut.get(n);
      if (!gone) continue;
      const holder = n as Holder;
      [...gone].sort((a, b) => b.start - a.start).forEach((t) => (holder.value = holder.value.slice(0, t.start) + holder.value.slice(t.end)));
      if (!holder.value.trim()) nodes.splice(i, 1);
    }
  };
  clean(roots);
}
