/**
 * The keys and menu entries added to a Monaco editor, to be taken away with
 * it. Monaco keeps them for good (`addAction` in one list of the whole page,
 * `addCommand` with no way back at all), and each holds on to what made it.
 */
export interface EditorActions {
  add: (action: { id: string; label: string; keybindings?: number[]; run: () => void } & Record<string, unknown>) => void;
  /** Something else that goes with them. */
  own: (off: (() => void) | { dispose?: () => void } | undefined) => void;
  dispose: () => void;
}

export function editorActions(ed: any): EditorActions {
  const offs: (() => void)[] = [];
  const own: EditorActions['own'] = (off) => {
    if (off) offs.push(typeof off === 'function' ? off : () => off.dispose?.());
  };
  const dispose = () => offs.splice(0).forEach((off) => off());
  // An editor that goes takes them along, whoever made them.
  own(ed.onDidDispose?.(dispose));
  return { add: (action) => own(ed.addAction?.(action)), own, dispose };
}

/**
 * The keys of an editor in the code view: Ctrl/⌘+S, Shift+Alt+F, and Ctrl/⌘+`
 * that closes it (as it opens it). As actions, each works in its own editor;
 * a command's key is whoever took it last, in every editor of the page.
 */
export function addDockKeys(monaco: any, ed: any, on: { close: () => void; save?: () => void; format?: () => void }): EditorActions {
  const keys = editorActions(ed);
  const { KeyMod: M, KeyCode: K } = monaco;
  if (on.save) keys.add({ id: 'mahmail.save', label: 'Save', keybindings: [M.CtrlCmd | K.KeyS], run: on.save });
  if (on.format) keys.add({ id: 'mahmail.format', label: 'Format', keybindings: [M.Shift | M.Alt | K.KeyF], run: on.format });
  keys.add({ id: 'mahmail.closeCode', label: 'Close the Code View', keybindings: [M.CtrlCmd | K.Backquote], run: on.close });
  return keys;
}
