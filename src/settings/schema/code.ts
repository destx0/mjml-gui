/** Code editor: Studio, the .mah code view, stylesheets (all Monaco). */
import { DEFAULT_CODE_FONT } from '../preferences';
import { Setting, fromPref as p, section } from './types';

const K = 'code editor monaco ';

export const code: Setting[] = section('editor', {
  Text: [
    p('editorFontFamily', { label: 'Font', hint: 'Any font installed here.', keywords: `${K}font family typeface jetbrains fira cascadia`, placeholder: DEFAULT_CODE_FONT.split(',')[1].trim(), mono: true }),
    p('editorFontSize', { label: 'Font size', aria: 'Editor font size', keywords: `${K}text zoom`, unit: 'px' }),
    p('editorFontWeight', { label: 'Weight', keywords: `${K}font bold light`, options: { 300: 'Light', normal: 'Regular', 500: 'Medium', 600: 'Semibold', bold: 'Bold' }, list: true }),
    p('editorLineHeight', { label: 'Line height', hint: 'Times the font size.', keywords: `${K}leading spacing`, step: 0.05, unit: '×' }),
    p('editorLetterSpacing', { label: 'Letter spacing', keywords: `${K}tracking`, step: 0.1, unit: 'px' }),
    p('editorLigatures', { label: 'Font ligatures', hint: 'When the font has them.', keywords: `${K}ligatures font mono` }),
  ],
  'Tabs and wrapping': [
    p('editorTabSize', { label: 'Tab size', keywords: `${K}indent tab spaces formatting`, unit: 'spaces' }),
    p('editorInsertSpaces', { label: 'Tab key types spaces', keywords: `${K}insert spaces tabs indent` }),
    p('editorDetectIndent', { label: 'Go by the file’s own indentation', hint: 'Over the two above, when it has some.', keywords: `${K}detect indentation` }),
    p('editorWordWrap', { label: 'Word wrap', hint: 'In the .mah code view. Studio has its own, under Studio.', keywords: `${K}word wrap line wrap horizontal scroll` }),
    p('editorWrapIndent', { label: 'Wrapped lines start', keywords: `${K}wrapping indent`, options: { none: 'At the edge', same: 'Under the line', indent: 'One in', deepIndent: 'Two in' }, list: true }),
    p('editorRuler', { label: 'Ruler', hint: 'A line down the page at this column.', keywords: `${K}ruler column line length 80 120`, zero: 'Off', step: 10 }),
  ],
  'Gutter and overview': [
    p('editorLineNumbers', { label: 'Line numbers', keywords: `${K}gutter relative`, options: { on: 'On', relative: 'Relative', off: 'Off' } }),
    p('editorFolding', { label: 'Fold arrows', keywords: `${K}folding collapse gutter`, options: { always: 'Always', mouseover: 'On hover', never: 'Off' } }),
    p('editorMinimap', { label: 'Minimap', hint: 'The code overview at the edge.', keywords: 'overview scrollbar' }),
    p('editorMinimapSide', { label: 'Overview side', keywords: `${K}map left right`, options: { left: 'Left', right: 'Right' } }),
    p('editorScrollbar', { label: 'Scrollbar width', keywords: `${K}scroll bar size`, unit: 'px' }),
  ],
  Marks: [
    p('codeChanges', { label: 'Changes since the last version', hint: 'Colours the line numbers.', keywords: `${K}git gutter diff modified added deleted lines versions` }),
    p('editorProblemsInline', { label: 'Problems beside the code', hint: 'The markers and the list stay.', keywords: `${K}error lens inline messages warnings diagnostics`, options: { all: 'All', errors: 'Errors only', off: 'Off' } }),
    p('editorCurrentLine', { label: 'Current line', keywords: `${K}highlight line`, options: { none: 'Off', gutter: 'Number', line: 'Line', all: 'Both' } }),
    p('editorWhitespace', { label: 'Show whitespace', keywords: `${K}render spaces tabs invisible characters`, options: { none: 'None', boundary: 'Boundary', selection: 'Selection', all: 'All' } }),
    p('editorIndentGuides', { label: 'Indentation guides', keywords: `${K}indent lines` }),
    p('editorBracketColors', { label: 'Coloured bracket pairs', keywords: `${K}bracket pair colorization rainbow` }),
    p('editorBracketGuides', { label: 'Bracket guides', keywords: `${K}bracket lines`, options: { none: 'Off', active: 'Current pair', all: 'All' } }),
    p('editorColorSwatches', { label: 'Colour swatches', hint: 'A square before each CSS colour: click it to pick.', keywords: `${K}color decorators picker` }),
    p('editorUnicodeWarnings', { label: 'Look-alike and invisible characters', hint: 'Marked, so a pasted zero-width space can’t hide.', keywords: `${K}unicode ambiguous zero width` }),
    p('editorOccurrences', { label: 'Mark the same word', hint: 'Everywhere the word at the cursor appears.', keywords: `${K}occurrences highlight` }),
    p('editorSelectionMatches', { label: 'Mark the same selection', keywords: `${K}selection highlight matches` }),
  ],
  'Cursor and scrolling': [
    p('editorCursorStyle', { label: 'Cursor', keywords: `${K}caret block line underline`, options: { line: 'Line', 'line-thin': 'Thin line', block: 'Block', 'block-outline': 'Block outline', underline: 'Underline', 'underline-thin': 'Thin underline' }, list: true }),
    p('editorCursorBlink', { label: 'Blinking', keywords: `${K}cursor caret blink animation`, options: { blink: 'Blink', smooth: 'Smooth', phase: 'Phase', expand: 'Expand', solid: 'Solid' }, list: true }),
    p('editorCursorSmooth', { label: 'Glide when it moves', keywords: `${K}cursor caret smooth animation` }),
    p('editorCursorMargin', { label: 'Lines kept around the cursor', keywords: `${K}scroll off surrounding lines` }),
    p('editorSmoothScroll', { label: 'Smooth scrolling', keywords: `${K}scroll animation` }),
    p('editorScrollPastEnd', { label: 'Scroll past the end', keywords: `${K}scroll beyond last line` }),
    p('editorScrollSpeed', { label: 'Wheel speed', keywords: `${K}mouse scroll sensitivity`, step: 0.1, unit: '×' }),
    p('editorWheelZoom', { label: 'Ctrl + wheel changes the text size', keywords: `${K}mouse zoom font` }),
  ],
  Typing: [
    p('editorAutoClose', { label: 'Close brackets and quotes', keywords: `${K}auto closing pairs`, options: { always: 'Always', languageDefined: 'Where it fits', beforeWhitespace: 'Before a space', never: 'Never' }, list: true }),
    p('editorAutoIndent', { label: 'Indent new lines', keywords: `${K}auto indent enter`, options: { none: 'Off', keep: 'Like the line above', brackets: 'By brackets', advanced: 'By language', full: 'Fully' }, list: true }),
    p('editorSurround', { label: 'Typing a bracket wraps the selection', keywords: `${K}auto surround quotes` }),
    p('editorLinkedTags', { label: 'Rename both tags at once', hint: 'Editing <td> edits its </td>.', keywords: `${K}linked editing auto rename tag` }),
    p('editorDragDrop', { label: 'Drag selected text', keywords: `${K}drag and drop move` }),
    p('editorCopyLine', { label: 'Copy the whole line with nothing selected', keywords: `${K}clipboard cut empty selection` }),
    p('editorMultiCursor', { label: 'More cursors with', keywords: `${K}multi cursor modifier alt ctrl click`, options: { alt: 'Alt + click', ctrlCmd: 'Ctrl + click' } }),
    p('editorFormatOnPaste', { label: 'Format what is pasted', keywords: `${K}paste beautify` }),
    p('editorFindFromSelection', { label: 'Find starts with the selection', keywords: `${K}search ctrl f seed` }),
  ],
  Suggestions: [
    p('editorSuggest', { label: 'Suggest while typing', hint: 'Ctrl+Space asks either way.', keywords: `${K}autocomplete intellisense completion` }),
    p('editorSuggestDelay', { label: 'After', aria: 'Suggestion delay', keywords: `${K}autocomplete suggest delay`, unit: 'ms', step: 10 }),
    p('editorSuggestEnter', { label: 'Enter accepts', keywords: `${K}autocomplete suggestion accept`, options: { on: 'Always', smart: 'When it changes text', off: 'Never' }, list: true }),
    p('editorSuggestTab', { label: 'Tab completes', keywords: `${K}autocomplete tab completion snippet` }),
    p('editorSuggestWords', { label: 'Words from the file', keywords: `${K}autocomplete word based` }),
    p('editorSnippets', { label: 'Snippets', keywords: `${K}autocomplete snippet order`, options: { top: 'First', inline: 'Mixed in', bottom: 'Last', none: 'Off' } }),
  ],
  'On hover': [
    p('editorHover', { label: 'Explain on hover', hint: 'Tags, properties, support in each inbox.', keywords: `${K}tooltip documentation compatibility` }),
    p('editorHoverDelay', { label: 'After', aria: 'Hover delay', keywords: `${K}hover tooltip delay`, unit: 'ms', step: 50 }),
    p('editorLinks', { label: 'Ctrl + click opens links', keywords: `${K}url detect links` }),
  ],
});
