/**
 * The command palette: opens it (core/palette's `openPalette`), and hears the
 * app's shortcuts before the page does.
 *
 * One listener in the capture phase of the window, and of every same-origin
 * frame that takes the focus (the canvas, Studio's previews). A `native`
 * command's own shortcut is left to the page; once changed, the palette runs
 * the new one and keeps the old one from the page.
 */
import { PaletteItem, PaletteMode, availableCommands, setPaletteHost } from '../core/palette';
import { Mounted, mountComponent } from '../ui/kit/mount';
import Palette from './Palette.svelte';
import { CATALOG, commandInfo } from './catalog';
import { setPaletteKeys } from '../ui/paletteButton';
import { SPACE_TAB, chordKeys, chordOf, isTyping, keyOverrides, keysFor, onKeys, releaseSpace, spaceHeld, trackSpace } from './keys';
import { lastSearch } from './recents';
import { isRecording, recordKeys } from './recorder';

type Exports = { onKey: (e: KeyboardEvent) => boolean; next: () => void; setText: (text: string) => void; close: (restore?: boolean) => void };

/** The prefixes each opens with. */
const OPENS: Record<string, PaletteMode> = {
  'palette.files': '',
  'palette.commands': '>',
  'palette.symbols': '@',
  'palette.line': ':',
  'palette.classes': '#',
  'palette.text': '%',
  'palette.help': '?',
};

const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], .monaco-editor';
const inField = (e: KeyboardEvent) => {
  const t = (e.composedPath?.()[0] || e.target) as Element | null;
  return !!t && typeof t.closest === 'function' && !!t.closest(EDITABLE);
};
/** How long a page may glide after Space. */
const SPACE_GLIDE_MS = 500;
/** The text of a code editor: Space+Tab works there too (not in its find box). */
const inCode = (e: KeyboardEvent) => {
  const t = (e.composedPath?.()[0] || e.target) as Element | null;
  return !!t && typeof t.closest === 'function' && !!t.closest('.monaco-editor') && !t.closest('.find-widget, .rename-box');
};
/** A dialog has the keys: a confirm, the theme window. */
const dialogOpen = () => !!document.querySelector('.mjws-backdrop, .mjtp-backdrop');

export function mountPalette(): () => void {
  let open: Mounted<Exports> | null = null;
  const known: Record<string, PaletteItem[]> = {};
  let focusBack: (() => void) | null = null;

  const rememberFocus = () => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return (focusBack = null);
    focusBack = () => {
      if (!el.isConnected) return;
      if (el.tagName === 'IFRAME') (el as HTMLIFrameElement).contentWindow?.focus();
      else el.focus({ preventScroll: true });
    };
  };

  function show(text: string, step?: PaletteItem) {
    if (open && !step) return open.exports.setText(text);
    open?.exports.close(false);
    rememberFocus();
    open = mountComponent(Palette as any, {
      text,
      step,
      known,
      onclose: (restore: boolean) => {
        const was = open;
        open = null;
        was?.destroy();
        restore && focusBack?.();
      },
      onshortcut: (item: PaletteItem) => {
        open?.exports.close();
        void recordKeys(item);
      },
    }, (document.fullscreenElement as HTMLElement | null) || document.body) as unknown as Mounted<Exports>;
  }

  /** The commands with this shortcut now: the app's own, and those people gave one. */
  function candidates(chord: string): { ids: string[]; muted: string[]; pages: string[] } {
    const own = keyOverrides();
    const ids: string[] = [];
    const muted: string[] = [];
    const pages: string[] = [];
    CATALOG.forEach((c) => {
      const changed = !!own[c.id];
      if (keysFor(c.id, c.keys).indexOf(chord) >= 0) (changed || !c.native ? ids : pages).push(c.id);
      else if (changed && c.native && (c.keys || []).indexOf(chord) >= 0) muted.push(c.id);
    });
    Object.keys(own).forEach((id) => !commandInfo(id) && own[id].keys.indexOf(chord) >= 0 && ids.push(id));
    return { ids, muted, pages };
  }

  const eat = (e: KeyboardEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  /** Space+Tab was used: the rest of that Space (its repeats, its release) does nothing. */
  let spaceSpent = false;
  /** Undoes what Space scrolls: the browser glides there, also after Tab came. */
  let unscroll: (() => void) | null = null;
  const holdScroll = (view: Window) => {
    const { scrollX: left, scrollY: top } = view;
    const back = () => (view.scrollX !== left || view.scrollY !== top) && view.scrollTo({ left, top, behavior: 'instant' });
    return () => {
      back();
      view.addEventListener('scroll', back);
      setTimeout(() => view.removeEventListener('scroll', back), SPACE_GLIDE_MS);
    };
  };

  function onKeyUp(e: KeyboardEvent) {
    if (e.key !== ' ') return;
    trackSpace(e);
    // On a focused button, letting go of Space would click it.
    if (spaceSpent) e.preventDefault();
    spaceSpent = false;
    unscroll = null;
  }

  function onKey(e: KeyboardEvent) {
    // The canvas's keys, sent on to its frame's element by GrapesJS: heard in the frame already.
    if ((e.target as Element | null)?.tagName === 'IFRAME') return;
    if (e.key === ' ') {
      if (spaceSpent && e.repeat) return eat(e);
      spaceSpent = false;
      trackSpace(e);
      if (e.view && !e.repeat) unscroll = holdScroll(e.view);
    }
    if (isRecording()) return;
    const chord = chordOf(e);

    if (open) {
      const again = candidates(chord).ids.filter((id) => id in OPENS)[0];
      if (again) {
        eat(e);
        if (again === 'palette.files') open.exports.next();
        else open.exports.setText(OPENS[again]);
        return;
      }
      if (open.exports.onKey(e)) return eat(e);
      // The page's own shortcuts rest; the field's (copy, undo, word by word) work.
      e.stopImmediatePropagation();
      if ((e.ctrlKey || e.metaKey) && !/^([acvxzy]|Arrow.*|Backspace|Delete|Home|End)$/i.test(e.key)) e.preventDefault();
      return;
    }
    if (!chord || e.isComposing) return;
    const { ids, muted, pages } = candidates(chord);
    if (!ids.length && !muted.length) return;
    const typing = inField(e);
    if (typing && isTyping(chord) && !(chord === SPACE_TAB && inCode(e))) return;
    if (dialogOpen()) return void (ids.some((id) => id in OPENS) && e.preventDefault());

    const now = availableCommands();
    // The page answers to it itself (Studio's own Ctrl+Shift+F): it comes first.
    if (pages.length && now.some((c) => pages.indexOf(c.id) >= 0 && !(c.canvas && typing) && !(typing && isTyping(chord)))) return;
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] in OPENS) {
        eat(e);
        return show(OPENS[ids[i]]);
      }
    }
    const works = (id: string) => {
      const c = now.filter((x) => x.id === id)[0];
      return c && !(c.canvas && typing) && (!c.keyWhen || c.keyWhen()) ? c : null;
    };
    for (let i = 0; i < ids.length; i++) {
      const c = works(ids[i]);
      if (!c) continue;
      eat(e);
      if (chord === SPACE_TAB) {
        if (e.repeat) return;
        spaceSpent = true;
        unscroll?.();
      }
      if (c.step) return show('', c);
      try {
        const done = c.run?.('');
        if (done && typeof (done as Promise<unknown>).then === 'function') (done as Promise<unknown>).then(undefined, (err) => console.error('[mahMail] command failed', err));
      } catch (err) {
        console.error('[mahMail] command failed', err);
      }
      return;
    }
    if (muted.some((id) => !!works(id))) eat(e);
  }

  /* ---------------- frames ---------------- */
  const heard = new WeakSet<Document>();
  const listenIn = (frame: Element | null) => {
    if (frame?.tagName !== 'IFRAME') return;
    try {
      const doc = (frame as HTMLIFrameElement).contentDocument;
      if (!doc || heard.has(doc) || !doc.defaultView) return;
      heard.add(doc);
      doc.defaultView.addEventListener('keydown', onKey, true);
      doc.defaultView.addEventListener('keyup', onKeyUp, true);
    } catch {
      // another origin: its keys stay there
    }
  };
  // Clicking into a frame blurs the window: by then it is the active element.
  const onBlur = () => {
    listenIn(document.activeElement);
    // … or the frame still holds an about:blank that is about to be replaced.
    setTimeout(() => listenIn(document.activeElement), 300);
    // Off to another window: Space is let go of there.
    setTimeout(() => spaceHeld() && !document.hasFocus() && releaseSpace());
  };

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', onBlur);
  const paintKeys = () => setPaletteKeys(chordKeys(keysFor('palette.files', commandInfo('palette.files')!.keys)[0] || ''));
  setPaletteHost({
    open: (mode = '', query = '') => show(mode + query),
    openStep: (item) => show('', item),
    isOpen: () => !!open,
    close: () => open?.exports.close(),
  });
  paintKeys();
  const offKeys = onKeys(paintKeys);

  return () => {
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('blur', onBlur);
    releaseSpace();
    open?.exports.close(false);
    offKeys();
    setPaletteHost(null);
    setPaletteKeys([]);
  };
}

/** What `palette.last` opens. */
export { lastSearch };
