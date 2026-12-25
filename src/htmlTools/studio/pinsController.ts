/**
 * Studio pins (bookmarks) controller: Ctrl+Alt+B to toggle, Ctrl+Alt+L / J to step,
 * persisted in localStorage (uploads) or studio.json (opened folder).
 */
import { CodePaneHandle } from '../../codeEditor/codePane';
import { createBookmarks } from '../../codeEditor/bookmarks';
import type { Pin } from '../../codeEditor/pins';
import { Doc } from './types';

export interface PinsControllerDeps {
  code: CodePaneHandle;
  outlineEl: HTMLElement;
  getDocs: () => Doc[];
  getCurrent: () => Doc | null;
  getPane: () => 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
  hasFolder: () => boolean;
  scheduleFolderConfig: () => void;
  selectDoc: (d: Doc) => void;
  openDocPane: (d: Doc) => void;
  /** Another file, or the same one read again, is in the editor. */
  shown: () => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

const PINS_KEY = 'mahmail.studio.pins';

export function createPinsController(deps: PinsControllerDeps) {
  const { code, outlineEl, getDocs, getCurrent, getPane, hasFolder, scheduleFolderConfig, selectDoc, openDocPane, shown, say } = deps;

  /** By email: `f:<path>` in a folder (kept in studio.json), `u:<id>` for an added file (kept in this browser). */
  const pinKey = (d: Doc) => (d.kind === 'folder' ? `f:${d.path}` : `u:${d.id}`);

  let pinsSaveTimer = 0;
  const savePins = () => {
    if (hasFolder()) scheduleFolderConfig();
    clearTimeout(pinsSaveTimer);
    pinsSaveTimer = window.setTimeout(() => {
      const up: Record<string, Pin[]> = {};
      pinsBy.forEach((v, k) => k.startsWith('u:') && v.length && (up[k.slice(2)] = v));
      try {
        globalThis.localStorage?.setItem(PINS_KEY, JSON.stringify(up));
      } catch {
        // private mode
      }
    }, 300);
  };

  const marks = createBookmarks({
    code: () => code,
    outlineEl,
    current: () => {
      const d = getCurrent();
      return d && getPane() === 'doc' && d.text !== null ? { key: pinKey(d), text: d.text } : null;
    },
    files: () => getDocs().map((d) => ({ key: pinKey(d), name: d.kind === 'folder' ? d.path : d.name })),
    changed: savePins,
    open: (key, line) => {
      const d = getDocs().find((x) => pinKey(x) === key);
      if (!d) return;
      if (d !== getCurrent()) selectDoc(d);
      if (getPane() !== 'doc') openDocPane(d);
      const go = (tries = 40) =>
        getCurrent() === d && d.text !== null ? marks.goToLine(line) : tries > 0 && window.setTimeout(() => go(tries - 1), 50);
      go();
    },
    say,
  });
  const pinsBy = marks.byKey;

  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(PINS_KEY) || '{}');
    for (const [k, v] of Object.entries(raw || {})) if (Array.isArray(v) && v.length) pinsBy.set(`u:${k}`, v as Pin[]);
  } catch {
    // none kept
  }

  for (const k of ['setFile', 'setInputValue'] as const) {
    const raw = code[k] as (...a: any[]) => void;
    (code as any)[k] = (...a: any[]) => {
      raw(...a);
      queueMicrotask(() => {
        marks.apply();
        marks.paint();
        shown();
      });
    };
  }

  return {
    pinsBy,
    pinKey,
    pinsOf: (d: Doc | null) => (d ? marks.of(pinKey(d)) : []),
    applyPins: marks.apply,
    togglePinAt: marks.toggle,
    stepPins: marks.step,
    followPins: marks.follow,
    paintPins: marks.paint,
    dispose: () => clearTimeout(pinsSaveTimer),
  };
}
