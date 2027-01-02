/**
 * Addresses for the app's places, kept in sync with what's open (History API):
 *
 *   /                                   Projects
 *   /projects/<id>                      a project (its first file)
 *   /projects/<id>/emails/<name>        an email
 *   /projects/<id>/components/<name>    a component
 *   /library[/components/<name>]        the shared library
 *   /compatibility[/<feature>]            Compatibility (?q= search)
 *   /compatibility/this-email[/<feature>] …what the open email uses
 *   /send                               Send test, over the last project
 *   /studio                             Studio: any email HTML, code + previews + tools
 *                                       (/check, /tools, and /minify in Split: old addresses)
 *   /png                                PNG fixer: resize PNGs onto a transparent canvas
 *   /forensics                          Email forensics: what a received .eml or .msg is made of
 *   /final-touch                        Final Touch: one email's input and output side by side, with the tools
 *   /review[/<id>]                      Review: emails gone through with an agent (the page keeps the rest of its address)
 *   /releases[#v1.60.0]                 Release log (/changelog: the same)
 *   /can-i-email/…                        old name, still opens it
 *
 * Opening a project or another file adds a history entry; Back/Forward and
 * reloads land on the same place. The guide and Send test sit over the editor:
 * closing them goes back to the email they were opened from.
 */
import type { Editor } from 'grapesjs';
import { GuidePlace, closeCompatGuide } from '../compat/guideState';
import {
  cmdCompatGuide,
  cmdFinalTouch,
  cmdForensics,
  cmdPngFixer,
  cmdReleases,
  cmdReviewPage,
  cmdSendPanel,
  cmdSettings,
  cmdStudio,
  evCompatGuide,
  evFinalTouch,
  evForensics,
  evPngFixer,
  evReleases,
  evReviewPage,
  evSendPanel,
  evSettings,
  evStudio,
} from '../core/contracts';
import { appPreferences } from '../settings/preferences';
import { SettingsSectionId, isSettingsSection } from '../settings/sectionMeta';
import { Session, evRenamed, evState, OpenFile } from './session';
import { setCovered } from '../ui/cover';
import { coverPage } from '../ui/pageCover';
import { getActiveViewController } from '../ui/views/bridge';
import type { Home } from './ui/home';
import { toast } from './ui/kit';
import { LIBRARY_ID } from './workspace';

export type Route =
  | { view: 'home' }
  /** `edit`: the library in the editor, without a file (its address shows its components). */
  | { view: 'project'; project: string; file?: OpenFile; edit?: boolean }
  | ({ view: 'guide' } & GuidePlace)
  | { view: 'send' }
  /** `split`: the old /minify address (Studio with input and output side by side); `viewId`: specific Studio view tab. */
  | { view: 'studio'; mode?: 'split'; viewId?: string }
  | { view: 'png' }
  | { view: 'forensics' }
  | { view: 'final' }
  | { view: 'review'; id?: string }
  | { view: 'releases' }
  | { view: 'settings'; section?: SettingsSectionId };

const GUIDE = 'compatibility';
/** The page's old address: links to it still open it. */
const OLD_GUIDE = 'can-i-email';
const THIS_EMAIL = 'this-email';
const SEND = 'send';
const STUDIO = 'studio';
const PNG = 'png';
const FORENSICS = 'forensics';
const FINAL = 'final-touch';
const REVIEW = 'review';
const SETTINGS = 'settings';
const RELEASES = 'releases';
/** What people type for it. */
const CHANGELOG = 'changelog';
/** Studio's old addresses (the Email checker and Minify pages it replaced). */
const OLD_STUDIO = ['check', 'tools'];
const OLD_MINIFY = 'minify';
const FOLDER: Record<OpenFile['kind'], string> = { email: 'emails', component: 'components' };
const APP = 'mahMail';

const decode = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};
const enc = encodeURIComponent;

export function parseRoute(pathname: string, search = ''): Route {
  const [a, b, c, d] = pathname.split('/').filter(Boolean).map(decode);
  if (a === GUIDE || a === OLD_GUIDE) {
    const email = b === THIS_EMAIL;
    return { view: 'guide', tab: email ? 'email' : 'features', slug: (email ? c : b) || '', query: new URLSearchParams(search).get('q') || '' };
  }
  const project = (id: string, folder?: string, name?: string): Route => {
    const kind = (Object.keys(FOLDER) as OpenFile['kind'][]).find((k) => FOLDER[k] === folder);
    return { view: 'project', project: id, file: kind && name ? { kind, name } : undefined };
  };
  if (a === SEND && !b) return { view: 'send' };
  if ((a === STUDIO || OLD_STUDIO.includes(a)) && !b) {
    const viewId = new URLSearchParams(search).get('view') || '';
    return viewId ? { view: 'studio', viewId } : { view: 'studio' };
  }
  if (a === OLD_MINIFY && !b) return { view: 'studio', mode: 'split' };
  if (a === PNG && !b) return { view: 'png' };
  if (a === FORENSICS && !b) return { view: 'forensics' };
  if (a === FINAL && !b) return { view: 'final' };
  if (a === REVIEW && !c) return { view: 'review', ...(b ? { id: b } : {}) };
  if ((a === RELEASES || a === CHANGELOG) && !b) return { view: 'releases' };
  if (a === SETTINGS && !c) {
    if (!b) return { view: 'settings' };
    if (isSettingsSection(b)) return { view: 'settings', section: b === 'general' ? undefined : b };
  }
  if (a === 'library') return project(LIBRARY_ID, b, c);
  if (a === 'projects' && b) return project(b, c, d);
  return { view: 'home' };
}

export function routePath(route: Route): string {
  if (route.view === 'send') return `/${SEND}`;
  if (route.view === 'studio') return route.viewId ? `/${STUDIO}?view=${enc(route.viewId)}` : `/${STUDIO}`;
  if (route.view === 'png') return `/${PNG}`;
  if (route.view === 'forensics') return `/${FORENSICS}`;
  if (route.view === 'final') return `/${FINAL}`;
  if (route.view === 'review') return route.id ? `/${REVIEW}/${enc(route.id)}` : `/${REVIEW}`;
  if (route.view === 'releases') return `/${RELEASES}`;
  if (route.view === 'settings') return route.section && route.section !== 'general' ? `/${SETTINGS}/${enc(route.section)}` : `/${SETTINGS}`;
  if (route.view === 'guide') {
    const parts = [GUIDE, route.tab === 'email' ? THIS_EMAIL : '', route.slug].filter(Boolean).map(enc);
    return `/${parts.join('/')}${route.query ? `?q=${enc(route.query)}` : ''}`;
  }
  if (route.view === 'project') {
    const base = route.project === LIBRARY_ID ? '/library' : `/projects/${enc(route.project)}`;
    return route.file ? `${base}/${FOLDER[route.file.kind]}/${enc(route.file.name)}` : base;
  }
  // The projects list has its own address: a bare `/` opens Studio.
  return '/projects';
}

const here = () => routePath(parseRoute(location.pathname, location.search));

export function createRouter(editor: Editor, session: Session, home: Home) {
  /** >0 while following the address or switching view tabs: changes replace the entry instead of pushing or calling history.back(). */
  let applying = 0;
  const isApplying = () => applying > 0 || !!(editor as any).__viewSwitching;
  /** The editor/projects place last put in the address. */
  let base: Route | null = null;
  /** The guide's place while it's open. */
  let guide: GuidePlace | null = null;
  /** Whether Send test is open (it owns the address meanwhile). */
  let sending = false;
  /** Whether Studio is open (it owns the address meanwhile). */
  let studio = false;
  /** Whether the PNG fixer is open (it owns the address meanwhile). */
  let png = false;
  /** Whether Email forensics is open (it owns the address meanwhile). */
  let forensics = false;
  /** Whether Final Touch is open (it owns the address meanwhile). */
  let finalTouch = false;
  /** Whether Review is open (it owns the address meanwhile). */
  let review = false;
  /** Whether the Release log is open (it owns the address meanwhile). */
  let releases = false;
  /** Active Settings section while Settings is open (null when closed). */
  let settingsSection: SettingsSectionId | null = null;
  /** Our own `history.back()` (closing the guide or Send test): nothing to follow. */
  let ownBack = false;

  const go = (path: string, replace: boolean, state: Record<string, unknown> = {}) => {
    if (path === here()) return replace && history.replaceState({ ...history.state, ...state }, '');
    replace ? history.replaceState({ ...history.state, ...state }, '', path) : history.pushState(state, '', path);
  };

  /** Uncovered, the open email has to be there: the editor may not have loaded yet. */
  const showEmail = () => {
    if (isApplying() || !session.isWaiting() || home.isShown()) return;
    const cover = coverPage('editor', { label: session.state.file?.name.replace(/\.mah$/, '') || 'your email' });
    session
      .showCanvas()
      .finally(cover.remove)
      .catch((err: unknown) => toast(`The email editor didn’t load: ${err instanceof Error ? err.message : err}. Reload the page and try again.`, { kind: 'error' }));
  };

  const title = () => {
    const covered = !!(guide || sending || studio || png || forensics || finalTouch || review || releases || settingsSection);
    setCovered(editor, 'page', covered);
    covered || showEmail();
    const { project, projectName, file } = session.state;
    if (guide) document.title = `Compatibility · ${APP}`;
    else if (sending) document.title = `Send test · ${APP}`;
    else if (studio) document.title = `Studio · ${APP}`;
    else if (png) document.title = `PNG fixer · ${APP}`;
    else if (forensics) document.title = `Email forensics · ${APP}`;
    else if (finalTouch) document.title = `Final Touch · ${APP}`;
    // It says itself which review, and how much is open.
    else if (review) document.title.endsWith(`Review · ${APP}`) || (document.title = `Review · ${APP}`);
    else if (releases) document.title = `Release log · ${APP}`;
    else if (settingsSection) document.title = `Settings · ${APP}`;
    else if (home.isLibrary()) document.title = `Library · ${APP}`;
    else if (!session.state.workspace || !project) document.title = APP;
    else document.title = [file?.name, project.id === LIBRARY_ID ? 'Library' : projectName, APP].filter(Boolean).join(' · ');
  };

  /** What's open in the editor / projects screen (null on the welcome screen: keep the address asked for). */
  const current = (): Route | null => {
    const { workspace, project, file } = session.state;
    if (!workspace) return null;
    if (home.isLibrary()) return { view: 'project', project: LIBRARY_ID };
    if (!project || home.isShown()) return { view: 'home' };
    return { view: 'project', project: project.id, file: file || undefined };
  };

  const sync = () => {
    title();
    const next = current();
    if (!next) return;
    const prev = base;
    base = next;
    if (guide || sending || studio || png || forensics || finalTouch || review || releases || settingsSection) return; // an overlay owns the address until it closes
    // Opening a project shows `/projects/x` for a moment, then its first file: one entry.
    const fillIn = prev?.view === 'project' && next.view === 'project' && prev.project === next.project && !prev.file && next.project !== LIBRARY_ID;
    go(routePath(next), isApplying() || !prev || fillIn);
  };

  /** One full-screen page at a time: opening one (the app menu) closes the others. */
  const closeOthers = (opening: string) => {
    const open: [boolean, string][] = [[studio, cmdStudio], [png, cmdPngFixer], [forensics, cmdForensics], [finalTouch, cmdFinalTouch], [review, cmdReviewPage], [!!settingsSection, cmdSettings], [releases, cmdReleases]];
    applying++;
    open.forEach(([on, cmd]) => on && cmd !== opening && editor.stopCommand(cmd));
    applying--;
  };

  editor.on(evState, sync);
  // A renamed file keeps its history entry (the old name would lead nowhere).
  editor.on(evRenamed, () => {
    applying++;
    sync();
    applying--;
  });

  editor.on(evCompatGuide, (place: GuidePlace | null) => {
    if (place) {
      const opening = !guide;
      guide = place;
      title();
      go(routePath({ view: 'guide', ...place }), isApplying() || !opening, opening && !isApplying() ? { guide: true } : {});
      return;
    }
    // Closed by the user: back to where it was opened from.
    guide = null;
    title();
    if (isApplying()) return;
    if (history.state?.guide) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evSendPanel, (open: boolean) => {
    if (open) {
      if (sending) return;
      sending = true;
      title();
      go(routePath({ view: 'send' }), isApplying(), isApplying() ? {} : { send: true });
      return;
    }
    if (!sending) return;
    sending = false;
    title();
    if (isApplying()) return; // closed because the address moved on: it's already right
    // Closed by the user: back to where it was opened from.
    if (history.state?.send) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evStudio, (open: boolean) => {
    if (open) {
      if (studio) return;
      closeOthers(cmdStudio);
      studio = true;
      title();
      go(routePath({ view: 'studio' }), isApplying(), isApplying() ? {} : { studio: true });
      // An old address (/check, /tools, /minify) becomes /studio in place (keeping ?view=<id> if present).
      const targetStudio = routePath({ view: 'studio', ...(new URLSearchParams(location.search).get('view') ? { viewId: new URLSearchParams(location.search).get('view')! } : {}) });
      if (location.pathname !== `/${STUDIO}`) history.replaceState(history.state, '', targetStudio);
      return;
    }
    if (!studio) return;
    studio = false;
    title();
    if (isApplying()) return;
    if (history.state?.studio) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evPngFixer, (open: boolean) => {
    if (open) {
      if (png) return;
      closeOthers(cmdPngFixer);
      png = true;
      title();
      go(routePath({ view: 'png' }), isApplying(), isApplying() ? {} : { png: true });
      return;
    }
    if (!png) return;
    png = false;
    title();
    if (isApplying()) return;
    if (history.state?.png) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evForensics, (open: boolean) => {
    if (open) {
      if (forensics) return;
      closeOthers(cmdForensics);
      forensics = true;
      title();
      go(routePath({ view: 'forensics' }), isApplying(), isApplying() ? {} : { forensics: true });
      return;
    }
    if (!forensics) return;
    forensics = false;
    title();
    if (isApplying()) return;
    if (history.state?.forensics) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evFinalTouch, (open: boolean) => {
    if (open) {
      if (finalTouch) return;
      closeOthers(cmdFinalTouch);
      finalTouch = true;
      title();
      go(routePath({ view: 'final' }), isApplying(), isApplying() ? {} : { final: true });
      return;
    }
    if (!finalTouch) return;
    finalTouch = false;
    title();
    if (isApplying()) return;
    if (history.state?.final) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evReviewPage, (open: boolean) => {
    if (open) {
      if (review) return;
      closeOthers(cmdReviewPage);
      review = true;
      title();
      // An address that names a review is kept: the page reads it.
      if (parseRoute(location.pathname).view !== 'review') go(routePath({ view: 'review' }), isApplying(), isApplying() ? {} : { review: true });
      return;
    }
    if (!review) return;
    review = false;
    title();
    if (isApplying()) return;
    if (history.state?.review) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evReleases, (open: boolean) => {
    if (open) {
      if (releases) return;
      closeOthers(cmdReleases);
      applying++;
      guide && (closeCompatGuide(), (guide = null));
      sending && editor.stopCommand(cmdSendPanel);
      applying--;
      releases = true;
      title();
      const path = routePath({ view: 'releases' });
      go(path, isApplying(), isApplying() ? {} : { releases: true });
      // /changelog becomes /releases in place, still at the version it names.
      if (location.pathname !== path) history.replaceState(history.state, '', path + location.hash);
      return;
    }
    if (!releases) return;
    releases = false;
    title();
    if (isApplying()) return;
    if (history.state?.releases) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  editor.on(evSettings, (section: SettingsSectionId | null) => {
    if (section) {
      const opening = !settingsSection;
      if (opening) closeOthers(cmdSettings);
      settingsSection = section;
      title();
      go(routePath({ view: 'settings', section }), isApplying() || !opening, opening && !isApplying() ? { settings: true } : {});
      return;
    }
    if (!settingsSection) return;
    settingsSection = null;
    title();
    if (isApplying()) return;
    if (history.state?.settings) {
      ownBack = true;
      history.back();
    } else go(routePath(base || { view: 'home' }), true);
  });

  async function follow(route: Route) {
    applying++;
    try {
      if (route.view === 'send') {
        guide && (closeCompatGuide(), (guide = null));
        studio && editor.stopCommand(cmdStudio);
        png && editor.stopCommand(cmdPngFixer);
        forensics && editor.stopCommand(cmdForensics);
        finalTouch && editor.stopCommand(cmdFinalTouch);
        review && editor.stopCommand(cmdReviewPage);
        settingsSection && editor.stopCommand(cmdSettings);
        releases && editor.stopCommand(cmdReleases);
        editor.runCommand(cmdSendPanel);
        return;
      }
      sending && editor.stopCommand(cmdSendPanel);
      if (route.view === 'releases') {
        guide && (closeCompatGuide(), (guide = null));
        editor.runCommand(cmdReleases);
        return;
      }
      releases && editor.stopCommand(cmdReleases);
      if (route.view === 'studio') {
        guide && (closeCompatGuide(), (guide = null));
        png && editor.stopCommand(cmdPngFixer);
        forensics && editor.stopCommand(cmdForensics);
        finalTouch && editor.stopCommand(cmdFinalTouch);
        settingsSection && editor.stopCommand(cmdSettings);
        editor.runCommand(cmdStudio, { mode: route.mode, viewId: route.viewId, force: true });
        return;
      }
      studio && editor.stopCommand(cmdStudio);
      if (route.view === 'png') {
        guide && (closeCompatGuide(), (guide = null));
        settingsSection && editor.stopCommand(cmdSettings);
        forensics && editor.stopCommand(cmdForensics);
        finalTouch && editor.stopCommand(cmdFinalTouch);
        editor.runCommand(cmdPngFixer);
        return;
      }
      png && editor.stopCommand(cmdPngFixer);
      if (route.view === 'forensics') {
        guide && (closeCompatGuide(), (guide = null));
        settingsSection && editor.stopCommand(cmdSettings);
        editor.runCommand(cmdForensics);
        return;
      }
      forensics && editor.stopCommand(cmdForensics);
      if (route.view === 'final') {
        guide && (closeCompatGuide(), (guide = null));
        settingsSection && editor.stopCommand(cmdSettings);
        editor.runCommand(cmdFinalTouch);
        return;
      }
      finalTouch && editor.stopCommand(cmdFinalTouch);
      if (route.view === 'review') {
        guide && (closeCompatGuide(), (guide = null));
        settingsSection && editor.stopCommand(cmdSettings);
        editor.runCommand(cmdReviewPage);
        return;
      }
      review && editor.stopCommand(cmdReviewPage);
      if (route.view === 'settings') {
        guide && (closeCompatGuide(), (guide = null));
        editor.runCommand(cmdSettings, { section: route.section || 'general', force: true });
        return;
      }
      settingsSection && editor.stopCommand(cmdSettings);
      if (route.view === 'guide') {
        editor.runCommand(cmdCompatGuide, { slug: route.slug || undefined, tab: route.tab, query: route.query });
        return;
      }
      if (guide) {
        guide = null;
        closeCompatGuide();
      }
      if (route.view === 'home') {
        if (session.state.workspace && (session.state.project || !home.isShown())) await home.show();
      } else await home.open(route.project, route.file, route.edit);
    } finally {
      applying--;
      sync();
    }
  }

  addEventListener('popstate', () => {
    if (ownBack) {
      ownBack = false;
      // A page opened over another one (Settings from Studio): that one again.
      const under = parseRoute(location.pathname, location.search);
      if (under.view !== 'home' && under.view !== 'project') {
        void follow(under);
        return;
      }
      // Settle on what's open (it may have changed while the guide showed).
      applying++;
      sync();
      applying--;
      return;
    }
    follow(parseRoute(location.pathname, location.search));
  });

  /** First load: open what the address names (Studio on a bare `/`). */
  async function start() {
    const route = parseRoute(location.pathname, location.search);
    applying++;
    try {
      if (route.view === 'project') await home.start({ kind: 'project', id: route.project, file: route.file });
      else if (route.view === 'send') {
        await home.start({ kind: 'resume' });
        // Needs an open email to sit over; on the projects screen, stay there.
        if (!home.isShown()) {
          // The tab it was reloaded in names the email it sends.
          const tabs = getActiveViewController();
          const tab = tabs?.getActiveView();
          if (tabs && tab?.target.kind === 'send' && tab.target.file) await tabs.activate(tab.id);
          else editor.runCommand(cmdSendPanel);
        }
      } else if (route.view === 'studio') {
        await home.start({ kind: 'resume', later: true });
        editor.runCommand(cmdStudio, { mode: route.mode, viewId: route.viewId });
      } else if (route.view === 'png') {
        await home.start({ kind: 'resume', later: true });
        editor.runCommand(cmdPngFixer);
      } else if (route.view === 'forensics') {
        await home.start({ kind: 'resume', later: true });
        editor.runCommand(cmdForensics);
      } else if (route.view === 'final') {
        await home.start({ kind: 'resume', later: true });
        editor.runCommand(cmdFinalTouch);
      } else if (route.view === 'review') {
        await home.start({ kind: 'resume', later: true });
        editor.runCommand(cmdReviewPage);
      } else if (route.view === 'releases') {
        await home.start({ kind: 'resume', later: true });
        editor.runCommand(cmdReleases);
      } else if (route.view === 'settings') {
        await home.start({ kind: 'resume', later: true });
        editor.runCommand(cmdSettings, { section: route.section });
      } else if (route.view === 'home') {
        // Opening the app at `/` lands on Studio by default (Settings → General).
        const first = location.pathname === '/' ? appPreferences.get().startupPage : 'projects';
        if (first === 'projects') await home.start({ kind: 'home' });
        else {
          await home.start({ kind: 'resume', later: first !== 'last' });
          if (first === 'studio') editor.runCommand(cmdStudio);
          else if (first === 'png') editor.runCommand(cmdPngFixer);
          else if (first === 'compatibility') await editor.runCommand(cmdCompatGuide, { tab: 'features' });
        }
      }
      else {
        await home.start({ kind: 'resume', later: true });
        // Here before the address settles: without it, nothing would cover the email.
        await editor.runCommand(cmdCompatGuide, { slug: route.slug || undefined, tab: route.tab, query: route.query });
      }
    } finally {
      applying--;
      sync();
    }
  }

  /** Goes to a place and puts it in the address (the palette). */
  function open(route: Route) {
    const path = routePath(route);
    if (path !== here()) history.pushState({}, '', path);
    return follow(route);
  }

  return { start, go: follow, open };
}

export type Router = ReturnType<typeof createRouter>;
