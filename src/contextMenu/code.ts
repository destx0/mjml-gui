/** Right-click in a code editor (the sidebar, a stylesheet, Studio, a diff): Monaco's commands and ours. */
import { type MenuAt, type MenuItem, SEP, tidy } from '../core/contextMenu';
import type { UiIconName } from '../icons';
import { codeEditorAt, problemAtCursor } from '../palette/sources/monaco';
import { chordText } from '../palette/keys';
import { ALL_COMMANDS } from './commands';
import { copyText, readClipboard } from './text';

interface Editor {
  focus: () => void;
  getAction: (id: string) => { run: () => unknown; isSupported?: () => boolean } | null;
  trigger: (from: string, id: string, payload?: unknown) => void;
  getSelection: () => { isEmpty: () => boolean } | null;
  getModel: () => { getValueInRange: (range: unknown) => string } | null;
  getPosition: () => { lineNumber: number } | null;
  getRawOptions?: () => { readOnly?: boolean };
}

export function codeItems(at: MenuAt): MenuItem[] | null {
  const ed = codeEditorAt(at.target) as unknown as Editor | null;
  if (!ed?.getAction) return null;
  const range = ed.getSelection();
  const text = range && !range.isEmpty() ? ed.getModel()?.getValueInRange(range) || '' : '';
  const locked = !!ed.getRawOptions?.().readOnly;
  const act = (label: string, id: string, icon?: UiIconName, keys?: string): MenuItem | null => {
    const action = ed.getAction(id);
    if (!action || action.isSupported?.() === false) return null;
    return { label, icon, hint: keys && chordText(keys), run: () => (ed.focus(), action.run()) };
  };
  const clip = (label: string, id: string, keys: string, disabled = false): MenuItem => ({ label, hint: chordText(keys), disabled, run: () => (ed.focus(), ed.trigger('menu', id)) });
  const paste = async () => {
    const got = await readClipboard();
    ed.focus();
    got?.text && ed.trigger('keyboard', 'paste', { text: got.text });
  };
  const fold: MenuItem[] = tidy([act('Fold', 'editor.fold'), act('Unfold', 'editor.unfold'), act('Fold everything', 'editor.foldAll'), act('Unfold everything', 'editor.unfoldAll')]);
  const pins = tidy([act('Next pin', 'mahmail.pin.next'), act('Previous pin', 'mahmail.pin.prev'), SEP, act('Next section', 'mahmail.section.next'), act('Previous section', 'mahmail.section.prev')]);
  return tidy([
    act('Open component', 'mah.openComponent', 'component'),
    SEP,
    !locked && clip('Cut', 'editor.action.clipboardCutAction', 'Mod+X', !text),
    { label: 'Copy', icon: 'copy', hint: chordText('Mod+C'), disabled: !text, run: () => (ed.focus(), copyText(text, '')) },
    !locked && { label: 'Paste', hint: chordText('Mod+V'), run: paste },
    { label: 'Select all', hint: chordText('Mod+A'), run: () => (ed.focus(), ed.trigger('menu', 'editor.action.selectAll')) },
    SEP,
    !locked && problemAtCursor(ed) && act('Quick fix…', 'editor.action.quickFix', 'check', 'Mod+.'),
    !locked && act('Comment', 'editor.action.commentLine', 'code', 'Mod+/'),
    !locked && !!text && act('Change every occurrence', 'editor.action.changeAll', 'tText', 'Mod+F2'),
    !locked && act('Format', 'mahmail.format', 'code', 'Shift+Alt+F'),
    SEP,
    act('Pin this line', 'mahmail.pin', 'pin', 'Mod+Alt+B'),
    !locked && act('Mark as a section', 'mahmail.section.wrap', 'outline', 'Mod+Alt+R'),
    pins.length > 0 && { label: 'Pins and sections', icon: 'target', items: pins },
    fold.length > 0 && { label: 'Folding', icon: 'shrink', items: fold },
    SEP,
    act('Find…', 'actions.find', 'search', 'Mod+F'),
    !locked && act('Replace…', 'editor.action.startFindReplaceAction', 'search'),
    ALL_COMMANDS(),
  ]);
}
