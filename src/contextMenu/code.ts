/**
 * Right-click in a code editor (the sidebar, a stylesheet, Studio, a diff).
 * What is under the pointer comes first: a class goes to its rule, a variable
 * to the test data, a property to what inboxes make of it. Then Monaco's
 * commands and ours. Beside the lines: what a line can have.
 */
import { nameHere } from '../codeEditor/nameActions';
import { changeMarksOf } from '../codeEditor/changeMarks';
import { type MenuAt, type MenuItem, SEP, tidy, titled } from '../core/contextMenu';
import { openPalette } from '../core/palette';
import type { UiIconName } from '../icons';
import { codeEditorAt, problemAtCursor } from '../palette/sources/monaco';
import { chordText } from '../palette/keys';
import { type CodeThing, type ThingKind, thingAt } from './codeThing';
import { ALL_COMMANDS, commandItems } from './commands';
import { copyText, readClipboard } from './text';

interface Range {
  isEmpty: () => boolean;
  startLineNumber: number;
  endLineNumber: number;
}
interface Editor {
  focus: () => void;
  getAction: (id: string) => { run: () => unknown; isSupported?: () => boolean } | null;
  trigger: (from: string, id: string, payload?: unknown) => void;
  getSelection: () => Range | null;
  getModel: () => { getValueInRange: (range: unknown) => string; getLineContent?: (line: number) => string; getLanguageId?: () => string } | null;
  getPosition: () => { lineNumber: number; column?: number } | null;
  getRawOptions?: () => { readOnly?: boolean };
  getTargetAtClientPoint?: (x: number, y: number) => { type: number } | null;
}

/** Monaco's MouseTargetType: glyphs, line numbers, folding arrows. */
const MARGIN = [2, 3, 4];

const THING: Record<ThingKind, { icon: UiIconName; about: string }> = {
  tag: { icon: 'code', about: 'tag' },
  attribute: { icon: 'code', about: 'attribute' },
  class: { icon: 'style', about: 'class' },
  property: { icon: 'style', about: 'CSS' },
  color: { icon: 'palette', about: 'color' },
  variable: { icon: 'data', about: 'variable' },
  directive: { icon: 'logic', about: '' },
  url: { icon: 'link', about: 'address' },
};
const LANGUAGE: Record<string, string> = { mah: 'Email code', html: 'HTML', css: 'Stylesheet', scss: 'Stylesheet', json: 'JSON', xml: 'XML', velocity: 'Velocity' };

/** Tags of .mah itself: no inbox ever sees them. */
const OWN = /^(btn|row|col|box|section|grid|menu|social|slot|raw|video|list|use|email|mah[\w-]*)$/i;
const short = (s: string, n = 38) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export interface CodeMenuParts {
  /** Shows what inboxes make of an HTML or CSS feature. */
  lookUp?: (query: string) => unknown;
  /** Something is known about it (`name="…"` of a meta tag: nothing). */
  known?: (name: string, kind: ThingKind) => boolean;
}

export function codeItems(at: MenuAt, parts: CodeMenuParts = {}): MenuItem[] | null {
  const ed = codeEditorAt(at.target) as unknown as Editor | null;
  if (!ed?.getAction) return null;
  const range = ed.getSelection();
  const model = ed.getModel();
  const text = range && !range.isEmpty() ? model?.getValueInRange(range) || '' : '';
  const locked = !!ed.getRawOptions?.().readOnly;
  const pos = ed.getPosition();
  const language = model?.getLanguageId?.() || '';
  const act = (label: string, id: string, icon?: UiIconName, keys?: string): MenuItem | null => {
    const action = ed.getAction(id);
    if (!action || action.isSupported?.() === false) return null;
    return { label, icon, hint: keys && chordText(keys), run: () => (ed.focus(), action.run()) };
  };
  const pin = act('Pin this line', 'mahmail.pin', 'pin', 'Mod+Alt+B');
  const section = !locked && act('Mark as a section', 'mahmail.section.wrap', 'outline', 'Mod+Alt+R');
  const steps = [act('Next pin', 'mahmail.pin.next'), act('Previous pin', 'mahmail.pin.prev'), SEP, act('Next section', 'mahmail.section.next'), act('Previous section', 'mahmail.section.prev')];
  const folding = [act('Fold', 'editor.fold', 'shrink'), act('Unfold', 'editor.unfold'), SEP, act('Fold everything', 'editor.foldAll'), act('Unfold everything', 'editor.unfoldAll')];

  const marks = changeMarksOf(ed);
  const change = (line: number): (MenuItem | false)[] => {
    const mark = marks?.at(line);
    if (!marks || !mark) return [];
    const what = mark.kind === 'added' ? 'Take these new lines out' : mark.kind === 'deleted' ? 'Put the lines back' : 'Put it back as it was';
    return [
      !locked && { label: what, icon: 'undo', run: () => (ed.focus(), marks.putBack(line)) },
      { label: 'Show the file’s changes', icon: 'compare', run: () => marks.show() },
      { label: 'Next change', hint: chordText('Alt+F3'), run: () => (ed.focus(), marks.step(1)) },
    ];
  };

  const over = at.keyboard ? null : ed.getTargetAtClientPoint?.(at.x, at.y);
  if (over && MARGIN.includes(over.type) && pos) {
    const line = model?.getLineContent?.(pos.lineNumber) || '';
    return tidy([
      titled(`Line ${pos.lineNumber}`, 'code', marks?.at(pos.lineNumber)?.kind === 'added' ? 'new' : marks?.at(pos.lineNumber) ? 'changed' : LANGUAGE[language]),
      ...change(pos.lineNumber),
      SEP,
      pin,
      section,
      SEP,
      ...folding,
      SEP,
      ...steps,
      SEP,
      { label: 'Copy the line', icon: 'copy', disabled: !line.trim(), run: () => copyText(line.trim()) },
      ...commandItems([['palette.line', 'Go to a line…']]),
    ]);
  }

  const paste = async () => {
    const got = await readClipboard();
    ed.focus();
    got?.text && ed.trigger('keyboard', 'paste', { text: got.text });
  };
  const lines = range && text ? range.endLineNumber - range.startLineNumber + 1 : 0;
  const thing = !text && pos ? thingAt(model?.getLineContent?.(pos.lineNumber) || '', (pos.column || 1) - 1, language) : null;
  const component = act('Open component', 'mah.openComponent', 'component', 'F12');
  const named = !text && !locked ? nameHere(ed) : null;
  const uses = named && act('See every use', 'editor.action.goToReferences', 'target', 'Shift+F12');
  const renamed = named && act('Rename it everywhere…', 'editor.action.rename', 'tText', 'F2');
  const more = tidy([section, SEP, ...steps]);
  const fold = tidy(folding);
  const title = thing
    ? titled(short(thing.kind === 'tag' ? `<${thing.name}>` : thing.kind === 'class' ? `.${thing.name}` : thing.name), component && thing.kind === 'tag' ? 'component' : THING[thing.kind].icon, component && thing.kind === 'tag' ? 'component' : THING[thing.kind].about)
    : text
      ? titled(lines > 1 ? `${lines} lines` : `“${short(text.trim(), 30)}”`, 'code', 'selected')
      : titled(LANGUAGE[language] || 'Code', 'code', locked ? 'read only' : pos ? `line ${pos.lineNumber}` : undefined);
  return tidy([
    title,
    {
      label: '',
      strip: [
        { label: 'Cut', icon: 'cut', hint: chordText('Mod+X'), disabled: locked || !text, run: () => (ed.focus(), ed.trigger('menu', 'editor.action.clipboardCutAction')) },
        { label: 'Copy', icon: 'copy', hint: chordText('Mod+C'), disabled: !text, run: () => (ed.focus(), copyText(text, '')) },
        { label: 'Paste', icon: 'paste', hint: chordText('Mod+V'), disabled: locked, run: paste },
      ],
    },
    SEP,
    !locked && problemAtCursor(ed) && act('Fix the problem here…', 'editor.action.quickFix', 'check', 'Mod+.'),
    component,
    // Its own actions, in .mah: a problem there has them under "Fix the problem here".
    !locked && !text && thing && (thing.kind === 'tag' || thing.kind === 'attribute') && act('Add an attribute…', 'mah.addAttribute', 'plus', 'Alt+Enter'),
    !locked && !text && thing?.kind === 'tag' && !problemAtCursor(ed) && !!act('', 'mah.addAttribute') && act('Change this tag…', 'editor.action.quickFix', 'code', 'Mod+.'),
    ...(thing ? ofThing(thing) : []),
    uses,
    renamed,
    !locked && !!text && act('Change every occurrence', 'editor.action.changeAll', 'swap', 'Mod+F2'),
    !!text && lines === 1 && { label: 'Search it everywhere', icon: 'search', run: () => openPalette('%', text.trim()) },
    SEP,
    !locked && act(lines > 1 ? 'Comment these lines' : 'Comment the line', 'editor.action.commentLine', 'code', 'Mod+/'),
    !locked && act('Format', 'mahmail.format', 'code', 'Shift+Alt+F'),
    pos && !text && !!marks?.at(pos.lineNumber) && { label: 'Since the last version', icon: 'history', items: tidy(change(pos.lineNumber)) },
    pin,
    more.length > 0 && { label: 'Pins and sections', icon: 'outline', items: more },
    fold.length > 0 && { label: 'Folding', icon: 'shrink', items: fold },
    SEP,
    act('Find…', 'actions.find', 'search', 'Mod+F'),
    !locked && act('Replace…', 'editor.action.startFindReplaceAction', 'swap'),
    { label: 'Select all', icon: 'target', hint: chordText('Mod+A'), run: () => (ed.focus(), ed.trigger('menu', 'editor.action.selectAll')) },
    SEP,
    ALL_COMMANDS(),
  ]);

  function ofThing({ kind, name, text: written }: CodeThing): (MenuItem | null | false | undefined)[] {
    const look = !!parts.lookUp && (!parts.known || parts.known(name, kind)) && { label: 'See which inboxes support it', icon: 'guide' as const, run: () => parts.lookUp!(kind === 'tag' ? `<${name}>` : name) };
    const everywhere = !uses && { label: 'Find it everywhere', icon: 'search' as const, run: () => openPalette('%', written) };
    switch (kind) {
      case 'class':
        return [act('Go to its CSS', 'mah.openClass', 'style') || act('Go to its CSS', 'editor.action.revealDefinition', 'style'), everywhere, { label: 'Copy its name', icon: 'copy', run: () => copyText(name) }];
      case 'variable':
        return [...commandItems([['view.tab.data', 'Its value in Data']]), everywhere, { label: 'Copy it', icon: 'copy', run: () => copyText(written) }];
      case 'property':
        return [look, everywhere];
      case 'tag':
        return [!component && !OWN.test(name) && look, component && everywhere ? { ...everywhere, run: () => openPalette('%', `<${name}`) } : null];
      case 'attribute':
        return [look];
      case 'color':
        return [!locked && act('Pick another color…', 'editor.action.showOrFocusStandaloneColorPicker', 'palette'), everywhere, { label: 'Copy the color', icon: 'copy', run: () => copyText(written) }];
      case 'url':
        return [{ label: 'Open it in a new tab', icon: 'link', run: () => void window.open(written, '_blank', 'noopener') }, { label: 'Copy the address', icon: 'copy', run: () => copyText(written) }];
      default:
        return [everywhere];
    }
  }
}
