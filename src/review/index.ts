/**
 * Review pages: the email as one HTML file that anyone opens in a browser,
 * comments on and approves (Studio, or Export); the small file they send back
 * is dropped anywhere in the app and its comments lead to their places.
 */
import type { Editor } from 'grapesjs';
import { cmdGetHtml, cmdReviews, cmdShareReview } from '../core/contracts';
import { lazy } from '../core/lazy';
import { decodeEntities } from '../core/htmlText';
import { getExportName } from '../exportFiles';
import { resolveAssets, standInImages } from '../library/context';
import { getActiveViewController } from '../ui/views/bridge';
import { mountComponent } from '../ui/kit/mount';
import { toast, undoToast } from '../workspace/ui/kit';
import { type DeckSource, type Received, addReview, removeReview, restoreReview } from './inbox';
import { type ReviewComment, isReviewFile, parseReview } from './types';

const loadShare = lazy(() => import('./share'));
/** With the email editor, which is there by then. */
const loadCases = lazy(() => import('../templating/renderExport'));
const loadPanel = lazy(async () => {
  const [panel, show] = await Promise.all([import('./view/ReviewPanel.svelte'), import('./show')]);
  return { Panel: panel.default, showComment: show.showComment };
});

export const titleOf = (html: string) => decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1].trim() || '');

/** The open project's email. */
async function shareEmail(editor: Editor) {
  const raw = String(((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '');
  if (!raw.trim()) return toast('This email doesn’t compile yet: mend its code first.', { kind: 'error' });
  const cases = await (await loadCases()).renderedScenarios(editor, raw);
  const list = (cases.length ? cases : [{ name: '', html: raw }]).map((c) => ({ name: c.name, html: standInImages(resolveAssets(c.html, editor)) }));
  const t = getActiveViewController()?.getActiveView()?.target;
  const source: DeckSource | null = t?.kind === 'email' ? { kind: 'mah', ...(t.root ? { root: t.root } : {}), project: t.project, file: t.file ?? null } : null;
  const subject = titleOf(list[0].html);
  const { shareForReview } = await loadShare();
  return shareForReview({ title: getExportName(editor) || subject || 'Email', subject, cases: list, source });
}

/** Reads review files; how many there were. */
export async function takeReviews(editor: Editor, files: File[]): Promise<number> {
  let n = 0;
  const bad: string[] = [];
  let full = false;
  for (const f of files) {
    const r = f.size < 4 * 1024 * 1024 ? parseReview(await f.text().catch(() => '')) : null;
    if (r) (n++, addReview(r) || (full = true));
    else bad.push(f.name);
  }
  if (bad.length) toast(`${bad[0]} isn’t a review file`, { kind: 'error' });
  if (full) toast('The browser has no room to keep this review. Remove an older one.', { kind: 'error' });
  if (n) editor.runCommand(cmdReviews, { force: true });
  return n;
}

export default function loadReview(editor: Editor) {
  editor.Commands.add(cmdShareReview, { run: () => shareEmail(editor).catch((err) => toast(`Couldn’t make the review page: ${err?.message || err}`, { kind: 'error' })) });

  let panel: { destroy: () => void } | null = null;
  let wanted = false;
  const pick = () => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json', multiple: true });
    input.addEventListener('change', () => void takeReviews(editor, Array.from(input.files || [])));
    input.click();
  };
  const close = () => {
    wanted = false;
    panel?.destroy();
    panel = null;
  };
  editor.Commands.add(cmdReviews, {
    async run(_ed: Editor, _s: unknown, o: { pick?: boolean } = {}) {
      wanted = true;
      if (o.pick) pick();
      const { Panel, showComment } = await loadPanel();
      if (panel || !wanted) return;
      panel = mountComponent(Panel, {
        onClose: () => editor.stopCommand(cmdReviews),
        onPick: pick,
        onShow: (r: Received, c: ReviewComment) => showComment(editor, r, c),
        onRemove: (r: Received) => {
          removeReview(r);
          undoToast(`Removed ${r.by}’s review`, () => void restoreReview(r));
        },
      });
      document.querySelector<HTMLElement>('[data-reviews]')?.focus({ preventScroll: true });
    },
    stop: close,
  });

  const onDrop = (ev: DragEvent) => {
    const files = Array.from(ev.dataTransfer?.files || []);
    if (!files.length || !files.every(isReviewFile)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    void takeReviews(editor, files);
  };
  window.addEventListener('drop', onDrop, true);
  editor.on('destroy', () => {
    window.removeEventListener('drop', onDrop, true);
    close();
  });
}
