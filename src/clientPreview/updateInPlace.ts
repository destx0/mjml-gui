/**
 * Brings the page of a preview on screen to what a newer draw shows, changing
 * only what differs: the frame stays, and with it the place it is scrolled to,
 * its images, and what DevTools has open and selected in it. Without it every
 * edit puts a new frame in, even one the email doesn't show.
 */

/** On what the Inspector draws in the page (its frame around an element, its cursor). */
export const INSPECT_MARK = 'data-mah-inspect';

/** Nodes of the Inspector's in-page half, not the email's. */
const isGuest = (n: Node) => n.nodeType === 1 && ((n as Element).classList.contains('__chobitsu-hide__') || (n as Element).hasAttribute(INSPECT_MARK));
const childrenOf = (n: Node) => Array.from(n.childNodes).filter((c) => !isGuest(c));

/** What a node is recognized by among its siblings (never its text, style or place in the code: those are what changes). */
const keyOf = (n: Node) => (n.nodeType === 1 ? `${n.nodeName}|${(n as Element).getAttribute('class') || ''}|${(n as Element).id}|${n.childNodes.length}` : n.nodeName);

/** Above this many pairs, siblings are only matched by name, in order. */
const PAIRS_MAX = 250_000;

/** For each of `next`, the node of `prev` it goes on as (null: a new one). In order: none crosses another. */
function match(prev: Node[], next: Node[]): (Node | null)[] {
  const out: (Node | null)[] = new Array(next.length).fill(null);
  const a = prev.map(keyOf);
  const b = next.map(keyOf);
  let from = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) out[from] = prev[from++];
  let endA = a.length;
  let endB = b.length;
  while (endA > from && endB > from && a[endA - 1] === b[endB - 1]) out[--endB] = prev[--endA];
  /** What is left between two matches: by name, in order. */
  const byName = (a0: number, a1: number, b0: number, b1: number) => {
    let i = a0;
    for (let j = b0; j < b1; j++) {
      let k = i;
      while (k < a1 && prev[k].nodeName !== next[j].nodeName) k++;
      if (k === a1) continue;
      out[j] = prev[k];
      i = k + 1;
    }
  };
  const n = endA - from;
  const m = endB - from;
  if (!n || !m) return out;
  if (n * m > PAIRS_MAX) {
    byName(from, endA, from, endB);
    return out;
  }
  // The longest run of siblings both have.
  const w = m + 1;
  const len = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) len[i * w + j] = a[from + i] === b[from + j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
  let i = 0;
  let j = 0;
  let gapA = 0;
  let gapB = 0;
  while (i < n && j < m) {
    if (a[from + i] === b[from + j]) {
      byName(from + gapA, from + i, from + gapB, from + j);
      out[from + j++] = prev[from + i++];
      gapA = i;
      gapB = j;
    } else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) i++;
    else j++;
  }
  byName(from + gapA, endA, from + gapB, endB);
  return out;
}

function updateAttributes(el: Element, to: Element): void {
  for (const attr of Array.from(el.attributes)) if (!to.hasAttribute(attr.name)) el.removeAttribute(attr.name);
  for (const attr of Array.from(to.attributes)) {
    if (el.getAttribute(attr.name) === attr.value) continue;
    // A copy of the attribute, not setAttribute: broken HTML has names that one refuses.
    if (el.hasAttribute(attr.name)) el.getAttributeNode(attr.name)!.value = attr.value;
    else el.setAttributeNode(el.ownerDocument.importNode(attr, true) as Attr);
  }
}

const rulesOf = (style: HTMLStyleElement) => Array.from(style.sheet?.cssRules || [], (r) => r.cssText).join('\n');

/** True: `shown` has become `drawn` (which is taken apart by it). False: it can't, put the newer frame in its place. */
export function updateInPlace(shown: HTMLIFrameElement | null, drawn: HTMLIFrameElement | null): boolean {
  const doc = shown?.contentDocument;
  const to = drawn?.contentDocument;
  if (!doc?.documentElement || !to?.documentElement || shown!.getAttribute('sandbox') !== drawn!.getAttribute('sandbox')) return false;
  // Another doctype can be another layout mode, which a page keeps for good.
  if (doc.compatMode !== to.compatMode) return false;
  const styles: Array<[HTMLStyleElement, HTMLStyleElement]> = [];
  const update = (node: Node, next: Node) => {
    if (node.nodeType !== 1) {
      if (node.nodeValue !== next.nodeValue) node.nodeValue = next.nodeValue;
      return;
    }
    updateAttributes(node as Element, next as Element);
    if (node.nodeName.toLowerCase() === 'style') styles.push([node as HTMLStyleElement, next as HTMLStyleElement]);
    const prev = childrenOf(node);
    const nexts = childrenOf(next);
    const goesOn = match(prev, nexts);
    const kept = new Set(goesOn);
    prev.forEach((c) => !kept.has(c) && node.removeChild(c));
    /** Where the next one goes in: before what follows the last. */
    let after: Node | null = null;
    nexts.forEach((c, i) => {
      const old = goesOn[i];
      if (old) update(old, c);
      else node.insertBefore(doc.adoptNode(c), after ? after.nextSibling : node.firstChild);
      after = old || c;
    });
  };
  try {
    update(doc.documentElement, to.documentElement);
    // A rule changed through DevTools isn't in the text of its <style>: read that again.
    return styles.every(([style, next]) => {
      const rules = rulesOf(next);
      if (rulesOf(style) === rules) return true;
      style.textContent = next.textContent;
      if (rulesOf(style) === rules) return true;
      // The client's own step changed them after they were read: as they are in the newer page.
      const sheet = style.sheet;
      if (!sheet) return false;
      while (sheet.cssRules.length) sheet.deleteRule(0);
      Array.from(next.sheet?.cssRules || []).forEach((r, i) => sheet.insertRule(r.cssText, i));
      return rulesOf(style) === rules;
    });
  } catch {
    return false;
  }
}
