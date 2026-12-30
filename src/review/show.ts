/** From a comment to the place in the email it is about: the element on the canvas, or the line in Studio. */
import type { Component, Editor } from 'grapesjs';
import { cmdStudio } from '../core/contracts';
import type { Studio } from '../htmlTools/studio';
import { getActiveViewController } from '../ui/views/bridge';
import { type DeckSource, sourceOf } from './inbox';
import type { Review, ReviewComment } from './types';
import { bestOf } from './words';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function all(root: Component): Component[] {
  const out: Component[] = [];
  const walk = (c: Component) => c.components().models.forEach((child: Component) => (out.push(child), walk(child)));
  walk(root);
  return out;
}

async function onCanvas(editor: Editor, c: ReviewComment): Promise<boolean> {
  const image = c.tag === 'IMG';
  const pick = () => {
    const root = editor.getWrapper();
    if (!root) return null;
    const items = all(root).flatMap((item) => {
      const el = item.getEl();
      if (el?.nodeType !== 1 || (image && el.tagName !== 'IMG' && !el.querySelector('img'))) return [];
      return [{ item, text: image ? (el.tagName === 'IMG' ? el : el.querySelector('img')!).getAttribute('alt') || '' : el.textContent || '' }];
    });
    return bestOf(c.quote, items);
  };
  // The email may still be loading.
  for (let i = 0; i < 12; i++) {
    let hit = pick();
    // Inside a component the whole of it is what can be picked.
    while (hit && hit.get('selectable') === false && hit.parent()) hit = hit.parent()!;
    if (hit) {
      editor.select(hit);
      hit.getEl()?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return true;
    }
    await wait(150);
  }
  return false;
}

const isOpen = (s: Extract<DeckSource, { kind: 'mah' }>) => {
  const t = getActiveViewController()?.getActiveView()?.target;
  return t?.kind === 'email' && t.project === s.project && t.file?.name === s.file?.name;
};

/** Why it couldn't be shown; '' when it was. */
export async function showComment(editor: Editor, review: Review, c: ReviewComment): Promise<string> {
  const source = sourceOf(review.deck);
  const inStudio = source ? source.kind === 'studio' : editor.Commands.isActive(cmdStudio);
  if (inStudio) {
    const studio = await (editor.runCommand(cmdStudio, { force: true }) as { ready?: Promise<Studio | null> } | undefined)?.ready;
    const found = await studio?.showWords?.(c.quote, source?.kind === 'studio' ? source.doc : undefined);
    if (found === 'gone') return `${source?.kind === 'studio' ? source.name : 'That email'} isn’t open in Studio`;
    return found === 'yes' ? '' : 'Those words aren’t in the code any more';
  }
  if (source?.kind === 'mah' && !isOpen(source)) {
    const views = getActiveViewController();
    if (views) await views.openTarget({ kind: 'email', project: source.project, ...(source.root ? { root: source.root } : {}), ...(source.file ? { file: source.file } : {}) });
    else if (editor.Commands.isActive(cmdStudio)) editor.stopCommand(cmdStudio);
  }
  if (!c.quote) return 'This comment is on a part without words';
  return (await onCanvas(editor, c)) ? '' : 'Those words aren’t in the email any more';
}
