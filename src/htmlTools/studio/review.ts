/** Studio's side of review pages: the file with its test cases goes out, a comment leads back to the line it is about. */
import type { Editor } from 'grapesjs';
import { lazy } from '../../core/lazy';
import { titleOf } from '../toolsInfo';
import type { Doc } from './types';

const loadShare = lazy(() => import('../../review/share'));
const loadWords = lazy(() => import('../../review/words'));

export interface StudioReviewDeps {
  editor: Editor;
  getDocs: () => Doc[];
  getCurrent: () => Doc | null;
  ensureRead: (list: Doc[]) => Promise<void>;
  casesOf: (d: Doc) => Promise<{ name: string; html: string }[]>;
  openDoc: (id: string, line?: number) => Promise<boolean>;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createStudioReview({ getDocs, getCurrent, ensureRead, casesOf, openDoc, say }: StudioReviewDeps) {
  return {
    async share(d: Doc | null = getCurrent()) {
      if (!d) return;
      try {
        const [cases, { shareForReview }] = await Promise.all([casesOf(d), loadShare()]);
        const stem = d.name.replace(/(\.vm)?\.html?$|\.vm$/i, '');
        await shareForReview({ title: stem, subject: titleOf(cases[0].html, stem), cases, source: { kind: 'studio', doc: d.id, name: d.name } });
      } catch (err) {
        say(`Couldn’t make the review page: ${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    },
    /** Goes to those words in the code. `gone`: the file isn't here. */
    async showWords(quote: string, id?: string): Promise<'yes' | 'no' | 'gone'> {
      if (id && !(await openDoc(id))) return 'gone';
      const d = id ? getDocs().find((x) => x.id === id) : getCurrent();
      if (!d) return 'gone';
      await ensureRead([d]);
      const { findInSource } = await loadWords();
      const hit = findInSource(d.text ?? '', quote);
      if (!hit) return 'no';
      await openDoc(d.id, (d.text ?? '').slice(0, hit.at).split('\n').length);
      return 'yes';
    },
  };
}
