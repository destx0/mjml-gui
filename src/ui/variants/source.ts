/** Every variant of a component on one canvas: small ones beside each other, sections below each other. */
import { type MahNode, el, text } from '../../mah/ast';
import { printMah } from '../../mah/format';
import { boardPath, familyOf, fileOfTag } from '../../mah/variants';
import { exampleOf } from '../elements/preview';

/** Room for the name above each. */
const ROOM = 44;
const isSection = (src: string) => /^\s*(?:<!--[\s\S]*?-->\s*|#\w[^\n]*\n\s*)*<section\b/.test(src);

export function boardSource(files: Record<string, string>, root: string): string {
  const all = familyOf(files, root).filter((t) => files[fileOfTag(t)] !== undefined);
  const use = (tag: string) => exampleOf({ path: boardPath(root) }, files, fileOfTag(tag), true);
  const out: MahNode[] = [];
  if (isSection(files[fileOfTag(root)] || '')) {
    all.forEach((tag) => out.push(el('section', [], [el('p', [{ name: 'style', value: `margin: 0; line-height: ${ROOM}px` }], [text('&nbsp;')])]), use(tag)));
  } else {
    for (let i = 0; i < all.length; i += 2) {
      const cols = [all[i], all[i + 1]].map((tag) => el('col', [{ name: 'width', value: '50%' }], tag ? [use(tag)] : [el('p', [], [text('&nbsp;')])]));
      out.push(el('section', [{ name: 'style', value: `padding: ${ROOM}px 24px 12px` }], [el('row', [{ name: 'gap', value: '32px' }], cols)]));
    }
  }
  return printMah([el('body', [{ name: 'width', value: '720' }], out)]);
}
