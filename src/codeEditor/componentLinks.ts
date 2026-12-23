/**
 * Ctrl/⌘-click a component in the .mah code view to open its file:
 * the tag name of `<IconCard …>` / `</IconCard>`, or the `src` value of an
 * older `<include src="…">`. Holding Ctrl/⌘ underlines what can be followed;
 * F12 does the same at the cursor.
 */
import { COMPONENT_TAG_RE, MahElement } from '../mah/ast';
import { MAH_LANGUAGE } from './mahLanguage';

export interface ComponentRef {
  /** Source range to underline. */
  start: number;
  end: number;
  /** The use, enough to resolve it (`componentTarget`). */
  node: MahElement;
}

const WORD = /[A-Za-z0-9]/;

/** The component use named at `offset`: a `<Name>` tag name, or an include's `src` value. */
export function componentRefAt(src: string, offset: number): ComponentRef | null {
  // Tag name: `<IconCard` or `</IconCard`.
  let a = offset;
  let b = offset;
  while (a > 0 && WORD.test(src[a - 1])) a--;
  while (b < src.length && WORD.test(src[b])) b++;
  if (b > a) {
    const name = src.slice(a, b);
    const lt = src[a - 1] === '<' ? a - 1 : src[a - 1] === '/' && src[a - 2] === '<' ? a - 2 : -1;
    if (lt >= 0 && COMPONENT_TAG_RE.test(name)) return { start: a, end: b, node: { type: 'element', name, attrs: [], children: [] } };
  }
  // `src="…"` inside an `<include …>` open tag.
  const open = src.lastIndexOf('<', offset);
  if (open < 0 || !/^<include\b/.test(src.slice(open, open + 9))) return null;
  const close = src.indexOf('>', open);
  const tagEnd = close < 0 ? src.length : close;
  if (offset > tagEnd) return null;
  const re = /\bsrc\s*=\s*(["'])([^"']*)\1/g;
  re.lastIndex = open;
  const m = re.exec(src);
  if (!m || m.index > tagEnd) return null;
  const valueAt = m.index + m[0].length - 1 - m[2].length;
  if (offset < valueAt || offset > valueAt + m[2].length || !m[2]) return null;
  return {
    start: valueAt,
    end: valueAt + m[2].length,
    node: { type: 'element', name: 'include', attrs: [{ name: 'src', value: m[2] }], children: [] },
  };
}

export interface ComponentLinkOptions {
  /** The file `ref` opens, or undefined when it can't be followed (not .mah, not found). */
  resolve(ref: ComponentRef): string | undefined;
  open(path: string): void;
}

const STYLE_ID = 'mah-component-link-style';

/** Wire Ctrl/⌘-click, the Ctrl/⌘-hover underline, F12 and a hover hint into a Monaco editor. */
export function attachComponentLinks(monaco: any, ed: any, opts: ComponentLinkOptions): () => void {
  if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = '.monaco-editor .mah-component-link { text-decoration: underline; cursor: pointer !important; }';
    document.head.appendChild(style);
  }
  const isMod = (ev: any) => !!(ev && (ev.ctrlKey || ev.metaKey));
  const at = (position: any): { ref: ComponentRef; path: string } | null => {
    const model = ed.getModel?.();
    if (!model || !position) return null;
    const ref = componentRefAt(model.getValue(), model.getOffsetAt(position));
    const path = ref && opts.resolve(ref);
    return ref && path ? { ref, path } : null;
  };

  let decorations: string[] = [];
  const clear = () => {
    if (decorations.length) decorations = ed.deltaDecorations(decorations, []);
  };
  const underline = (hit: { ref: ComponentRef } | null) => {
    const model = ed.getModel?.();
    if (!hit || !model) return clear();
    const s = model.getPositionAt(hit.ref.start);
    const e = model.getPositionAt(hit.ref.end);
    decorations = ed.deltaDecorations(decorations, [
      { range: new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column), options: { inlineClassName: 'mah-component-link' } },
    ]);
  };

  const subs: any[] = [];
  subs.push(ed.onMouseMove((e: any) => underline(isMod(e.event) ? at(e.target?.position) : null)));
  subs.push(ed.onMouseLeave?.(() => clear()));
  subs.push(ed.onKeyUp((e: any) => !isMod(e) && clear()));
  subs.push(
    ed.onMouseDown((e: any) => {
      if (!isMod(e.event) || !e.event.leftButton) return;
      const hit = at(e.target?.position);
      if (!hit) return;
      e.event.preventDefault?.();
      e.event.stopPropagation?.();
      clear();
      opts.open(hit.path);
    }),
  );
  // In the right-click menu only on a component.
  const here = ed.createContextKey?.('mahOnComponent', false);
  const mark = ed.onDidChangeCursorPosition?.((e: any) => here?.set(!!at(e.position)));
  mark && subs.push(mark);
  const action = ed.addAction?.({
    id: 'mah.openComponent',
    label: 'Open component',
    precondition: 'mahOnComponent',
    keybindings: [monaco.KeyCode.F12],
    contextMenuGroupId: 'navigation',
    run: () => {
      const hit = at(ed.getPosition?.());
      hit && opts.open(hit.path);
    },
  });
  // Hover: say where Ctrl/⌘-click goes.
  const mac = typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform || '');
  const hover = monaco.languages.registerHoverProvider(MAH_LANGUAGE, {
    provideHover(model: any, position: any) {
      if (model !== ed.getModel?.()) return null;
      const hit = at(position);
      if (!hit) return null;
      const s = model.getPositionAt(hit.ref.start);
      const e = model.getPositionAt(hit.ref.end);
      return {
        range: new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column),
        contents: [{ value: `\`${hit.path}\` · ${mac ? '⌘' : 'Ctrl'}+click or F12 to open` }],
      };
    },
  });
  subs.push(hover, action);
  return () => {
    clear();
    subs.forEach((s) => s?.dispose?.());
  };
}
