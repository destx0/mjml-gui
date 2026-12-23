/**
 * Compatibility (`/compatibility`): search every HTML / CSS feature caniemail
 * tracks, filter by what fails in Outlook, Gmail, Yahoo…, and read the verdict
 * for your inboxes. "This email" lists what the current email uses that may
 * break. The page itself is Svelte (view/CompatPage.svelte).
 */
import type { Editor } from 'grapesjs';
import { evCompatGuide } from '../core/contracts';
import { groupIssues } from './diagnose';
import { emailIssues } from './emailIssues';
import { mountComponent } from '../ui/kit/mount';
import { appHeaderLinks } from '../workspace/ui/appMenu';
import { openGuide, setOpenGuide } from './guideState';
import CompatPage from './view/CompatPage.svelte';
import type { GuideState } from './view/order';

export interface GuideOptions {
  slug?: string;
  tab?: 'features' | 'email';
  query?: string;
}

export interface GuidePlace {
  /** Feature the user picked or opened ('' while showing the first result). */
  slug: string;
  tab: 'features' | 'email';
  query: string;
}

export { evCompatGuide };

/** Filters, remembered while the app runs. */
const memory: GuideState = { query: '', category: 'all', tier: '', breaks: '', tab: 'features' };

export { closeCompatGuide, isCompatGuideOpen, leaveCompatGuide } from './guideState';

export function openCompatGuide(editor: Editor, opts: GuideOptions = {}) {
  // Already open (back / forward within the page): move, don't remount.
  const current = openGuide();
  if (current) {
    current.go(opts);
    return current.close;
  }
  let announced = '';
  let closed = false;
  const close = (silent = false) => {
    if (closed) return;
    closed = true;
    page.destroy();
    setOpenGuide(null);
    silent || editor.trigger(evCompatGuide, null);
  };
  const links = appHeaderLinks(editor, () => close(false));
  // With nothing asked for: what matters is the open email, when something in it breaks.
  const asked = opts.slug || opts.query;
  const inEmail = !asked && !memory.query && emailIssues(editor).some((i) => i.severity !== 'hint');
  const start = { ...memory, query: opts.query ?? memory.query, tab: opts.tab ?? (opts.slug ? 'features' : inEmail ? 'email' : memory.tab), slug: opts.slug || '' };
  const page = mountComponent(CompatPage, {
    start,
    issues: () => groupIssues(emailIssues(editor)),
    onPlace: (place: GuidePlace) => {
      const key = JSON.stringify(place);
      if (key === announced || closed) return;
      announced = key;
      editor.trigger(evCompatGuide, place);
    },
    onRemember: (state: GuideState) => Object.assign(memory, state),
    onClose: () => close(false),
    onMenu: links.onMenu,
    onHome: links.onHome,
  });
  setOpenGuide({ close, go: (o) => page.exports.go(o) });
  return close;
}
