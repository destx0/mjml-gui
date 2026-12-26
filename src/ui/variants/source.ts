/** Every variant of a component on one canvas: small ones beside each other, large ones below each other. */
import { type MahNode, el, getAttr, hasAttr, isElement, text } from '../../mah/ast';
import { parseMah } from '../../mah/parse';
import { printMah } from '../../mah/format';
import { boardPath, familyOf, fileOfTag } from '../../mah/variants';
import { exampleOf } from '../elements/preview';

/** Room for the name above each. */
const ROOM = 44;
/** Needs the email's whole width: more than it, a title of the email, a large picture, or columns side by side (an icon's beside a text isn't one). */
function isLarge(src: string): boolean {
  const px = (v: string | null | undefined) => Number(/^\s*(\d+)(px)?\s*$/.exec(v || '')?.[1] ?? NaN);
  const large = (list: MahNode[]): boolean =>
    list.some((n) => {
      if (!isElement(n)) return false;
      if (n.name === 'h1' || hasAttr(n, 'full-bleed') || hasAttr(n, 'max-width')) return true;
      if (n.name === 'img' && px(getAttr(n, 'width')) > 320) return true;
      if (n.name === 'row' && n.children.filter((c) => isElement(c) && c.name === 'col' && !(px(getAttr(c, 'width')) <= 120)).length > 1) return true;
      return large(n.children);
    });
  return large(parseMah(src).doc.children);
}

export function boardSource(files: Record<string, string>, root: string): string {
  const all = familyOf(files, root).filter((t) => files[fileOfTag(t)] !== undefined);
  const use = (tag: string) => exampleOf({ path: boardPath(root) }, files, fileOfTag(tag), true);
  const out: MahNode[] = [];
  if (isLarge(files[fileOfTag(root)] || '')) {
    all.forEach((tag) => out.push(el('box', [], [el('p', [{ name: 'style', value: `margin: 0; line-height: ${ROOM}px` }], [text('&nbsp;')])]), use(tag)));
  } else {
    for (let i = 0; i < all.length; i += 2) {
      const cols = [all[i], all[i + 1]].map((tag) => el('col', [{ name: 'width', value: '50%' }], tag ? [use(tag)] : [el('p', [], [text('&nbsp;')])]));
      out.push(el('box', [{ name: 'style', value: `padding: ${ROOM}px 24px 12px` }], [el('row', [{ name: 'gap', value: '32px' }], cols)]));
    }
  }
  return printMah([el('body', [{ name: 'width', value: '720' }], out)]);
}
