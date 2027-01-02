/**
 * The email as a browser builds it, before an inbox changes it: with the
 * `<tbody>` nobody writes, tags closed that were left open, and every row of a
 * loop. Which rules are for an element, and what it is in, is asked here.
 */
import { EL_PATH_ATTR } from '../htmlTools/devtools/sourceTag';
import type { INode, PageTree } from './types';

const tight = (css: string) => css.replace(/\/\*[\s\S]*?\*\/|\s+/g, '');

type Parsed = Omit<PageTree, 'nodeOf' | 'named'> & { html: string };
function parse(html: string): Parsed {
  let made: { doc: Document; els: Map<string, Element[]> } | null = null;
  const page = () => {
    if (made) return made;
    // A preview is never in the old way of an email without a doctype.
    const doc = new DOMParser().parseFromString(/^\s*<!doctype/i.test(html) ? html : `<!doctype html>${html}`, 'text/html');
    const els = new Map<string, Element[]>();
    doc.querySelectorAll(`[${EL_PATH_ATTR}]`).forEach((el) => {
      const id = el.getAttribute(EL_PATH_ATTR)!;
      const list = els.get(id);
      list ? list.push(el) : els.set(id, [el]);
    });
    return (made = { doc, els });
  };
  let sheets: string | undefined;
  const known = new Map<string, Set<Element> | undefined>();
  return {
    html,
    of: (n, nth = 0) => page().els.get(n.key)?.[nth] ?? page().els.get(n.key)?.[0] ?? null,
    has: (n) => page().els.has(n.key),
    all(selector) {
      if (!known.has(selector)) {
        let found: Set<Element> | undefined;
        try {
          found = new Set(page().doc.querySelectorAll(selector));
        } catch {
          // Not a selector of a browser.
        }
        known.set(selector, found);
      }
      return known.get(selector);
    },
    writes(selector, body) {
      sheets ??= [...page().doc.querySelectorAll('style')].map((s) => tight(s.textContent ?? '')).join('}');
      return sheets.includes(`${tight(selector)}{${/[$#]!?\{?[a-z]/i.test(body.replace(/#[0-9a-f]{3,8}\b/gi, '')) ? '' : tight(body)}`);
    },
  };
}

/** The one on screen: after a change it is asked again, before it is drawn anew. */
let last: Parsed | null = null;

/** `html`: filled in, its elements named by `data-el-path`. Only read when it is asked. */
export function pageTree(html: string, byKey: Map<string, INode>): PageTree {
  const page = last?.html === html ? last : (last = parse(html));
  const nodeOf = (el: Element) => byKey.get(el.getAttribute(EL_PATH_ATTR) ?? '');
  return {
    ...page,
    nodeOf,
    named(selector) {
      const all = page.all(selector);
      return all && new Set([...all].map(nodeOf));
    },
  };
}
