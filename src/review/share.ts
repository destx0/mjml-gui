/** Makes the review page: asks what goes in it, takes the pictures, and downloads one file. */
import { plural } from '../core/dom';
import { downloadFile, safeFileName } from '../exportFiles';
import { mountComponent } from '../ui/kit/mount';
import { dialog, toast } from '../workspace/ui/kit';
import { buildDeck } from './build';
import { type DeckSource, rememberDeck } from './inbox';
import { type Case, USUAL_CLIENTS, shoot } from './snapshot';
import ShareDialog from './view/ShareDialog.svelte';

export interface ShareOptions {
  title: string;
  subject: string;
  cases: Case[];
  source: DeckSource | null;
}

export interface ShareChoice {
  title: string;
  note: string;
  cases: number[];
  clients: string[];
}

const CLIENTS = 'mah-review-clients';
const usual = (): string[] => {
  try {
    const was = JSON.parse(localStorage.getItem(CLIENTS) || 'null');
    if (Array.isArray(was)) return was;
  } catch {
    // not remembered
  }
  return [...USUAL_CLIENTS];
};

const sizeOf = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Resolves with the file's name; '' when nothing was made. */
export async function shareForReview(o: ShareOptions): Promise<string> {
  const host = document.createElement('div');
  host.className = 'ui';
  const form = mountComponent(ShareDialog, { title: o.title, cases: o.cases.map((c) => c.name), clients: usual() }, host);
  let stopped = false;
  let made = '';
  const make = async () => {
    const choice = form.exports.choice() as ShareChoice | null;
    if (!choice) return false;
    try {
      localStorage.setItem(CLIENTS, JSON.stringify(choice.clients));
    } catch {
      // private mode
    }
    form.exports.busy('Reading images…');
    try {
      const shot = await shoot({ title: choice.title, subject: o.subject, note: choice.note, cases: choice.cases.map((i) => o.cases[i]), clients: choice.clients, onStep: (n, all) => form.exports.busy(all ? `Drawing ${n} of ${all}…` : 'Packing…'), isStopped: () => stopped });
      if (!shot || stopped) return true;
      const html = await buildDeck(shot.deck, { online: shot.missing.length > 0 });
      made = `${safeFileName(choice.title) || 'email'}-review.html`;
      if (o.source) rememberDeck(shot.deck.id, o.source);
      downloadFile(html, made, 'text/html');
      const notes = [
        shot.missing.length && `${plural(shot.missing.length, 'image')} couldn’t be put in it and ${shot.missing.length === 1 ? 'loads' : 'load'} from the web`,
        shot.failed.length && `not drawn: ${shot.failed.join(', ')}`,
      ].filter(Boolean);
      toast([`${made}, ${sizeOf(html.length)}. Send it; drop the file they send back anywhere here.`, notes.length && `But ${notes.join('; ')}.`].filter(Boolean).join(' '), { kind: notes.length ? 'error' : 'done', ms: 12000 });
      return true;
    } catch (err) {
      form.exports.busy('');
      form.exports.fail(err instanceof Error ? err.message : 'Couldn’t make it');
      return false;
    }
  };
  await dialog({
    title: 'Make a review page',
    wide: true,
    body: host,
    buttons: [
      { label: 'Cancel', value: '' },
      { label: 'Make the page', value: 'make', primary: true },
    ],
    canClose: make,
  });
  stopped = true;
  form.destroy();
  return made;
}
