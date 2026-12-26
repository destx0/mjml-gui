/**
 * Shift+F12 on a component, a prop or a class in .mah code: every use of it
 * in the project. F2: rename it everywhere.
 */
import { type Files, type NameUse, type ProjectName, isStyles, nameAt, usesOfName } from './nameUses';
import { MAH_LANGUAGE } from './mahLanguage';

export interface NameActionOptions {
  /** The open file. */
  path: () => string | undefined;
  /** The project's files, each once. */
  files: () => Files;
  open: (use: NameUse) => void;
  /** Resolves with why not; '' when the user said no; undefined when it is done. */
  rename: (from: ProjectName, to: string) => Promise<string | undefined>;
  /** Undo and redo of the email, which a rename is a step of. */
  undo: () => void;
  redo: () => void;
}

/** What F2 renames at the cursor of an editor. */
const namesHere = new WeakMap<object, () => ProjectName | null>();
export const nameHere = (ed: object): ProjectName | null => namesHere.get(ed)?.() ?? null;

const SCHEME = 'mahmail-project';

export function attachNameActions(monaco: any, ed: any, opts: NameActionOptions): () => void {
  /** Other files, for the list of uses to show. */
  const shown = new Map<string, any>();
  const uriOf = (path: string) => monaco.Uri.from({ scheme: SCHEME, path: `/${path}` });
  const here = (model: any): Files | null => {
    const path = opts.path();
    return path && model === ed.getModel?.() ? { ...opts.files(), [path]: model.getValue() } : null;
  };
  const range = (model: any, { start, end }: { start: number; end: number }) => {
    const a = model.getPositionAt(start);
    const b = model.getPositionAt(end);
    return new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column);
  };
  const modelOf = (path: string, text: string) => {
    let model = shown.get(path);
    if (!model) shown.set(path, (model = monaco.editor.createModel(text, isStyles(path) ? 'scss' : MAH_LANGUAGE, uriOf(path))));
    else if (model.getValue() !== text) model.setValue(text);
    return model;
  };

  /** After a rename here Ctrl+Z takes back all of it, until something else is typed. */
  let step: { done: boolean; version: number } | null = null;
  const replay = (done: boolean) => {
    const at = ed.getPosition();
    (done ? opts.redo : opts.undo)();
    at && ed.setPosition(at);
    step = { done, version: ed.getModel().getAlternativeVersionId() };
  };

  namesHere.set(ed, () => {
    const model = ed.getModel();
    const files = here(model);
    return files && nameAt(files, opts.path()!, model.getOffsetAt(ed.getPosition()));
  });
  const subs = [
    monaco.languages.registerReferenceProvider(MAH_LANGUAGE, {
      provideReferences(model: any, position: any) {
        const files = here(model);
        const hit = files && nameAt(files, opts.path()!, model.getOffsetAt(position));
        if (!files || !hit) return null;
        return usesOfName(files, hit).map((u) => {
          // The open file as a copy too: the list then has its name.
          const m = modelOf(u.path, files[u.path]);
          return { uri: m.uri, range: range(m, u) };
        });
      },
    }),
    monaco.languages.registerRenameProvider(MAH_LANGUAGE, {
      resolveRenameLocation(model: any, position: any) {
        const files = here(model);
        const hit = files && nameAt(files, opts.path()!, model.getOffsetAt(position));
        return hit ? { range: range(model, hit), text: hit.name } : { range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column), text: '', rejectReason: 'Rename works on a component, one of its props, or a class' };
      },
      async provideRenameEdits(model: any, position: any, name: string) {
        const files = here(model);
        const hit = files && nameAt(files, opts.path()!, model.getOffsetAt(position));
        if (!hit) return { edits: [] };
        const why = await opts.rename({ kind: hit.kind, name: hit.name, component: hit.component }, name.trim());
        if (why === undefined) {
          ed.setPosition(position);
          step = { done: true, version: model.getAlternativeVersionId() };
        }
        // The files are changed already, as one step of the email.
        return { edits: [], ...(why ? { rejectReason: why } : {}) };
      },
    }),
    monaco.editor.registerEditorOpener({
      openCodeEditor(_from: any, resource: any, at: any) {
        if (resource.scheme !== SCHEME) return false;
        const path = resource.path.slice(1);
        const model = shown.get(path);
        if (!model) return false;
        const start = at ? model.getOffsetAt({ lineNumber: at.startLineNumber ?? at.lineNumber, column: at.startColumn ?? at.column }) : 0;
        opts.open({ path, start, end: at?.endLineNumber ? model.getOffsetAt({ lineNumber: at.endLineNumber, column: at.endColumn }) : start });
        return true;
      },
    }),
    ed.onKeyDown((e: any) => {
      const k = e.browserEvent as KeyboardEvent;
      if (!step || !(k.ctrlKey || k.metaKey) || k.altKey || step.version !== ed.getModel()?.getAlternativeVersionId()) return;
      const key = k.key.toLowerCase();
      const redo = key === 'y' || (key === 'z' && k.shiftKey);
      if ((key !== 'z' && !redo) || redo === step.done) return;
      e.preventDefault();
      e.stopPropagation();
      replay(redo);
    }),
  ];
  return () => {
    subs.forEach((s) => s?.dispose?.());
    shown.forEach((m) => m.dispose());
    shown.clear();
  };
}
