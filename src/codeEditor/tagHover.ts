/**
 * The `.mah` code view's help, in Monaco: hover cards whose links add and
 * change attributes, `Ctrl+.` actions on the tag at the cursor, the list of
 * what a tag takes (Alt+Enter), and both names of a pair changing together.
 * What they say and do is in tagHelp.ts and tagActions.ts.
 */
import { editorActions } from './editorActions';
import { contextOf } from './projectContext';
import { type CodeChange, sourceTags, tagAround } from './sourceTags';
import { type LinkMaker, escapeHtml, helpAt, listAttrs } from './tagHelp';
import { tagActions } from './tagActions';

const COMMAND = 'mahmail.changeCode';
/** A hover's picture is at most this wide and tall. */
const THUMB = { width: 240, height: 140 };

interface Request extends CodeChange {
  uri: string;
  /** The code it was made for: it isn't done on another. */
  version: number;
}

/** Does `change` in `ed`: one step to undo. */
export function runChange(monaco: any, ed: any, change: CodeChange): void {
  const model = ed.getModel();
  const at = (offset: number) => model.getPositionAt(offset);
  ed.focus();
  ed.pushUndoStop();
  ed.executeEdits(
    'mah-help',
    change.changes.map((c) => {
      const a = at(c.start);
      const b = at(c.end);
      return { range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column), text: c.text, forceMoveMarkers: true };
    }),
  );
  ed.pushUndoStop();
  if (change.select) {
    const a = at(change.select[0]);
    const b = at(change.select[1]);
    ed.setSelection(new monaco.Selection(a.lineNumber, a.column, b.lineNumber, b.column));
    ed.revealPositionInCenterIfOutsideViewport(b);
  }
  if (change.suggest) setTimeout(() => ed.trigger('mah-help', 'editor.action.triggerSuggest', { auto: true }));
}

interface Thumb {
  src: string;
  width: number;
  height: number;
}
const thumbs = new Map<string, Promise<Thumb | null>>();

/** A small copy of a picture as a data: address (a hover shows no blob:), and its real size. */
function thumbOf(url: string): Promise<Thumb | null> {
  let made = thumbs.get(url);
  if (made) return made;
  made = new Promise<Thumb | null>((done) => {
    const img = new Image();
    const slow = setTimeout(() => done(null), 3000);
    img.onerror = () => (clearTimeout(slow), done(null));
    img.onload = () => {
      clearTimeout(slow);
      const { naturalWidth: width, naturalHeight: height } = img;
      if (/^(https?|data):/i.test(url)) return done({ src: url, width, height });
      const scale = Math.min(1, (THUMB.width * 2) / (width || 1), (THUMB.height * 2) / (height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((width || THUMB.width) * scale));
      canvas.height = Math.max(1, Math.round((height || THUMB.height) * scale));
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      done({ src: canvas.toDataURL('image/png'), width, height });
    };
    img.src = url;
  });
  thumbs.size > 40 && thumbs.clear();
  thumbs.set(url, made);
  // One that failed is tried again.
  made.then((t) => t || thumbs.delete(url));
  return made;
}

async function pictureHtml(url: string): Promise<string> {
  const t = await thumbOf(url);
  if (!t) return '<p>This picture didn’t load.</p>';
  const scale = Math.min(1, THUMB.width / (t.width || 1), THUMB.height / (t.height || 1));
  const size = t.width && t.height ? ` width="${Math.max(1, Math.round(t.width * scale))}" height="${Math.max(1, Math.round(t.height * scale))}"` : '';
  return `<p><img src="${escapeHtml(t.src)}"${size} alt=""></p><p>${t.width} × ${t.height} px</p>`;
}

export function registerTagHelp(monaco: any, language: string): void {
  const L = monaco.languages;
  const change = (request: Request) => {
    const ed = monaco.editor.getEditors?.().find((e: any) => String(e.getModel?.()?.uri) === request.uri && (e.hasWidgetFocus?.() || e.getDomNode?.()?.isConnected));
    if (!ed || ed.getModel().getVersionId() !== request.version || ed.getRawOptions?.().readOnly) return;
    runChange(monaco, ed, request);
  };
  monaco.editor?.registerCommand?.(COMMAND, (_accessor: unknown, request: Request) => change(request));

  const requestOf = (model: any, c: CodeChange): Request => ({ ...c, uri: String(model.uri), version: model.getVersionId() });

  L.registerHoverProvider?.(language, {
    async provideHover(model: any, position: any) {
      const version = model.getVersionId();
      const ctx = await contextOf(model);
      if (model.isDisposed?.() || model.getVersionId() !== version) return null;
      const link: LinkMaker = (text, c, title) =>
        `<a href="command:${COMMAND}?${escapeHtml(encodeURIComponent(JSON.stringify([requestOf(model, c)])).replace(/'/g, '%27'))}" title="${escapeHtml(title)}">${text}</a>`;
      const card = helpAt(model.getValue(), model.getOffsetAt(position), ctx, link);
      if (!card) return null;
      const parts = card.image ? [...card.parts, await pictureHtml(card.image)] : card.parts;
      const a = model.getPositionAt(card.start);
      const b = model.getPositionAt(card.end);
      return {
        range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column),
        contents: parts.map((value) => ({ value, isTrusted: { enabledCommands: [COMMAND] }, supportHtml: true })),
      };
    },
  });

  L.registerCodeActionProvider?.(language, {
    async provideCodeActions(model: any, range: any, context: any) {
      // Asked for (Ctrl+.), not a bulb on every line.
      if (context.trigger === 2) return { actions: [], dispose() {} };
      const version = model.getVersionId();
      const ctx = await contextOf(model);
      if (model.isDisposed?.() || model.getVersionId() !== version) return { actions: [], dispose() {} };
      const actions = tagActions(model.getValue(), model.getOffsetAt({ lineNumber: range.startLineNumber, column: range.startColumn }), ctx).map(({ title, change: c }) => ({
        title,
        kind: 'refactor',
        command: { id: COMMAND, title, arguments: [requestOf(model, c)] },
      }));
      return { actions, dispose() {} };
    },
  });

  L.registerLinkedEditingRangeProvider?.(language, {
    provideLinkedEditingRanges(model: any, position: any) {
      const offset = model.getOffsetAt(position);
      const tag = sourceTags(model.getValue()).find((t) => t.mate && offset >= t.nameFrom && offset <= t.nameTo);
      if (!tag) return null;
      const range = (from: number, to: number) => {
        const a = model.getPositionAt(from);
        const b = model.getPositionAt(to);
        return new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column);
      };
      return { ranges: [range(tag.nameFrom, tag.nameTo), range(tag.mate!.nameFrom, tag.mate!.nameTo)], wordPattern: /[A-Za-z][\w-]*/ };
    },
  });
}

/** Per editor: Alt+Enter lists what the tag at the cursor takes; the notes beside the suggestions start open. */
export function attachTagHelp(monaco: any, ed: any): () => void {
  const { add, dispose } = editorActions(ed);
  add({
    id: 'mah.addAttribute',
    label: 'Add an attribute to this tag',
    keybindings: monaco.KeyMod && [monaco.KeyMod.Alt | monaco.KeyCode.Enter],
    run: () => {
      const model = ed.getModel?.();
      const position = ed.getPosition?.();
      const tag = model && position && tagAround(sourceTags(model.getValue()), model.getOffsetAt(position));
      tag && runChange(monaco, ed, listAttrs(tag));
    },
  });
  try {
    // Monaco has no option for it; closed by hand (Ctrl+Space), they stay closed.
    ed.getContribution?.('editor.contrib.suggestController')?.widget?.value?._setDetailsVisible?.(true);
  } catch {
    // a Monaco without it: Ctrl+Space opens them
  }
  return dispose;
}

