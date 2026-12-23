/**
 * The code editor with the focus, wherever it is (the code sidebar, a
 * stylesheet, Studio): its line, and Monaco's own commands beside ours.
 */
import { whenMonaco } from '../../codeEditor/monacoLoader';
import { PaletteItem, providePlace } from '../../core/palette';
import { pref } from '../../settings/preferences';
import { normalChord } from '../keys';

/** Monaco's editors, by what we use of them. */
interface CodeEditor {
  focus: () => void;
  hasTextFocus: () => boolean;
  getModel: () => { getLineCount: () => number } | null;
  getPosition: () => { lineNumber: number } | null;
  setPosition: (p: { lineNumber: number; column: number }) => void;
  revealLineInCenter: (line: number) => void;
  getDomNode: () => HTMLElement | null;
  getSupportedActions?: () => { id: string; label: string; run: () => unknown }[];
  updateOptions?: (o: { contextmenu: boolean }) => void;
  onDidFocusEditorText: (fn: () => void) => unknown;
  onDidDispose: (fn: () => void) => unknown;
  _standaloneKeybindingService?: { lookupKeybinding?: (id: string) => { getUserSettingsLabel?: () => string | null; getLabel?: () => string | null } | undefined };
}

let editors: CodeEditor[] = [];
let last: CodeEditor | null = null;

const seen = (ed: CodeEditor) => {
  const el = ed.getDomNode();
  if (!el?.isConnected || !el.getClientRects().length) return false;
  // A page over it (Projects, the PNG fixer) hides it as well; the palette itself doesn't count.
  const r = el.getBoundingClientRect();
  const top = document.elementsFromPoint?.(r.left + r.width / 2, r.top + r.height / 2).filter((x) => !x.closest('[data-palette]'))[0];
  return !top || el.contains(top) || top.contains(el);
};
/** The one typed in last, while it is on screen; else the first that is. */
const currentEditor = (): CodeEditor | null => (last && seen(last) ? last : editors.filter(seen)[0] || null);

const put = (ed: CodeEditor, line: number) => {
  ed.setPosition({ lineNumber: line, column: 1 });
  ed.revealLineInCenter(line);
  ed.focus();
};

/** Shows a line in the editor inside `host`, once it is there and holds that many lines. */
export async function goToLine(line: number, host: () => HTMLElement | null | undefined): Promise<boolean> {
  const until = Date.now() + 6000;
  for (;;) {
    const el = host();
    const ed = el && editors.filter((e) => seen(e) && el.contains(e.getDomNode()))[0];
    const count = (ed && ed.getModel()?.getLineCount()) || 0;
    if (ed && (count >= line || Date.now() > until - 4500) && count) {
      put(ed, Math.min(line, count));
      return true;
    }
    if (Date.now() > until) return false;
    await new Promise((r) => setTimeout(r, 60));
  }
}

/** Ours do the same, better (one we added is `vs.editor.ICodeEditor:1:mahmail.pin`). */
const NOT = /^(.*:)?(mahmail\.|editor\.action\.(quickCommand|quickOutline|gotoLine|openLink|inspectTokens|toggleHighContrast)$)/;
const NAMES: Record<string, string> = { ctrl: 'Ctrl', cmd: 'Mod', shift: 'Shift', alt: 'Alt', up: 'Up', down: 'Down', left: 'Left', right: 'Right', escape: 'Esc', enter: 'Enter', delete: 'Delete', backspace: 'Backspace', space: 'Space', tab: 'Tab', home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown', insert: 'Insert' };
/** "ctrl+shift+k" → "Mod+Shift+K". */
const chord = (label: string) =>
  normalChord(
    label
      .split('+')
      .map((k) => NAMES[k] || (k.length > 1 ? k.toUpperCase() : k))
      .join('+'),
  );

function monacoCommands(): PaletteItem[] {
  if (!pref('paletteMonaco')) return [];
  const ed = currentEditor();
  const actions = ed?.getSupportedActions?.() || [];
  return actions
    .filter((a) => a.label && !NOT.test(a.id))
    .map((a): PaletteItem => {
      const key = ed!._standaloneKeybindingService?.lookupKeybinding?.(a.id);
      const text = key?.getUserSettingsLabel?.() || '';
      const two = text.indexOf(' ') > 0;
      return {
        id: `monaco:${a.id}`,
        title: a.label,
        category: 'Code editor',
        icon: 'code',
        keywords: 'monaco editor',
        native: true,
        keys: text && !two ? [chord(text)] : undefined,
        value: two ? key?.getLabel?.() || undefined : undefined,
        keyWhen: () => ed!.hasTextFocus(),
        run: () => {
          ed!.focus();
          return a.run();
        },
      };
    });
}

export function provideCodeEditors(): () => void {
  whenMonaco((monaco) => {
    problemsOn = (uri, line) => (monaco.editor?.getModelMarkers?.({ resource: uri }) || []).some((m: { startLineNumber: number; endLineNumber: number }) => m.startLineNumber <= line && m.endLineNumber >= line);
    const add = (ed: CodeEditor) => {
      // Diff and embedded editors have fewer members.
      if (!ed.onDidFocusEditorText || editors.indexOf(ed) >= 0) return;
      editors.push(ed);
      // Its right-click is ours (src/contextMenu/code.ts).
      ed.updateOptions?.({ contextmenu: false });
      ed.onDidFocusEditorText(() => (last = ed));
      ed.onDidDispose(() => {
        editors = editors.filter((e) => e !== ed);
        if (last === ed) last = null;
      });
    };
    monaco.editor?.getEditors?.().forEach(add);
    monaco.editor?.onDidCreateEditor?.(add);
  });
  // Its commands come after the page's own.
  const offCommands = providePlace({ id: 'code-commands', priority: -10, active: () => !!currentEditor(), commands: monacoCommands });
  const offLine = providePlace({
    id: 'code',
    priority: 40,
    active: () => !!currentEditor(),
    line: {
      count: () => currentEditor()?.getModel()?.getLineCount() || 1,
      now: () => currentEditor()?.getPosition()?.lineNumber || 1,
      go: (line) => {
        const ed = currentEditor();
        ed && put(ed, line);
      },
    },
  });
  return () => {
    offCommands();
    offLine();
  };
}

let problemsOn: (uri: unknown, line: number) => boolean = () => false;
/** Something is wrong with the line the cursor is on. */
export const problemAtCursor = (ed: { getModel: () => unknown; getPosition: () => { lineNumber: number } | null }) => problemsOn((ed.getModel() as { uri?: unknown } | null)?.uri, ed.getPosition()?.lineNumber || 0);

/** The code editor drawn around `el`. */
export const codeEditorAt = (el: Element) => editors.find((e) => e.getDomNode()?.contains(el)) || null;

/** Writes at the caret of the code editor that has the focus now; null when none does, or it is read-only. */
export function codeCaret(): ((text: string) => void) | null {
  const ed = currentEditor() as (CodeEditor & { getRawOptions?: () => { readOnly?: boolean }; getSelection: () => unknown; executeEdits: (from: string, edits: unknown[]) => void }) | null;
  if (!ed || !ed.hasTextFocus() || ed.getRawOptions?.().readOnly) return null;
  return (text) => {
    ed.focus();
    ed.executeEdits('palette', [{ range: ed.getSelection(), text, forceMoveMarkers: true }]);
  };
}
