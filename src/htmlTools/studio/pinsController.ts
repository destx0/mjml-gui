/**
 * Studio pins (bookmarks) controller: Ctrl+Alt+B to toggle, Ctrl+Alt+L / J to step,
 * persisted in localStorage (uploads) or studio.json (opened folder).
 */
import { CodePaneHandle } from '../codePane';
import { Pin, createPinsList, pinText, reanchor, stepPin, togglePin } from '../pins';
import { CLS, Doc } from './types';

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
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

const PINS_KEY = 'mahmail.studio.pins';

export function createPinsController(deps: PinsControllerDeps) {
  const { code, outlineEl, getDocs, getCurrent, getPane, hasFolder, scheduleFolderConfig, selectDoc, openDocPane, say } = deps;

  /** By email: `f:<path>` in a folder (kept in studio.json), `u:<id>` for an added file (kept in this browser). */
  const pinsBy = new Map<string, Pin[]>();
  const pinKey = (d: Doc) => (d.kind === 'folder' ? `f:${d.path}` : `u:${d.id}`);

  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(PINS_KEY) || '{}');
    for (const [k, v] of Object.entries(raw || {})) if (Array.isArray(v) && v.length) pinsBy.set(`u:${k}`, v as Pin[]);
  } catch {
    // none kept
  }

  const pinsOf = (d: Doc | null) => (d ? pinsBy.get(pinKey(d)) ?? [] : []);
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

  const paintPins = () => {
    const current = getCurrent();
    pinsList.paint(
      getDocs()
        .filter((d) => pinsBy.has(pinKey(d)))
        .sort((a, b) => (a === current ? -1 : b === current ? 1 : 0))
        .map((d) => ({
          key: pinKey(d),
          name: d.kind === 'folder' ? d.path : d.name,
          current: d === current,
          pins: pinsOf(d),
        })),
    );
  };

  const setPinsOf = (d: Doc, pins: Pin[]) => {
    if (pins.length) pinsBy.set(pinKey(d), pins);
    else pinsBy.delete(pinKey(d));
    savePins();
    paintPins();
  };

  const applyPins = () => {
    const current = getCurrent();
    if (getPane() !== 'doc' || !current || current.text === null) return;
    const pins = pinsOf(current);
    if (!pins.length) return code.setPins([]);
    const fixed = reanchor(pins, current.text.split(/\r?\n/));
    if (JSON.stringify(fixed) !== JSON.stringify(pins)) setPinsOf(current, fixed);
    code.setPins(fixed.map((p) => p.line));
  };

  const goToLine = (line: number) => {
    const at = code.offsetOfLine(line);
    if (at !== null && at !== undefined) code.revealOffset(at, at);
  };

  const togglePinAt = (line: number) => {
    const current = getCurrent();
    if (getPane() !== 'doc' || !current) return;
    const pins = togglePin(pinsOf(current), line, code.lineText(line));
    setPinsOf(current, pins);
    code.setPins(pins.map((p) => p.line));
    say(pins.some((p) => p.line === line) ? `Pinned line ${line} (Ctrl+Alt+L / J: next / previous)` : `Unpinned line ${line}`);
  };

  const stepPins = (dir: 1 | -1) => {
    const current = getCurrent();
    if (getPane() !== 'doc' || !current) return;
    const p = stepPin(pinsOf(current), code.getCursorLine(), dir);
    if (!p) return say('No pins in this file: Ctrl+Alt+B pins the cursor’s line');
    goToLine(p.line);
  };

  const followPins = () => {
    const current = getCurrent();
    if (!current || getPane() !== 'doc' || !pinsBy.has(pinKey(current))) return;
    const pins = code.getPins().map((line) => ({ line, text: pinText(code.lineText(line)) }));
    const was = pinsOf(current);
    if (JSON.stringify(pins) !== JSON.stringify(was)) setPinsOf(current, pins);
  };

  const pinsList = createPinsList({
    cls: CLS,
    open: (key, pin) => {
      const d = getDocs().find((x) => pinKey(x) === key);
      if (!d) return;
      if (d !== getCurrent()) selectDoc(d);
      if (getPane() !== 'doc') openDocPane(d);
      const go = (tries = 40) =>
        getCurrent() === d && d.text !== null ? goToLine(pin.line) : tries > 0 && window.setTimeout(() => go(tries - 1), 50);
      go();
    },
    remove: (key, pin) => {
      const d = getDocs().find((x) => pinKey(x) === key);
      if (!d) return;
      setPinsOf(d, pinsOf(d).filter((p) => p.line !== pin.line));
      if (d === getCurrent()) applyPins();
    },
  });
  outlineEl.insertBefore(pinsList.el, outlineEl.querySelector(`.${CLS}-outline-list`));

  for (const k of ['setFile', 'setInputValue'] as const) {
    const raw = code[k] as (...a: any[]) => void;
    (code as any)[k] = (...a: any[]) => {
      raw(...a);
      queueMicrotask(() => {
        applyPins();
        paintPins();
      });
    };
  }

  return {
    pinsBy,
    pinKey,
    pinsOf,
    setPinsOf,
    applyPins,
    togglePinAt,
    stepPins,
    followPins,
    paintPins,
    dispose: () => clearTimeout(pinsSaveTimer),
  };
}
