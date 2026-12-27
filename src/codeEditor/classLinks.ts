/**
 * From a class in the .mah code to where it is written: Ctrl/⌘-click opens
 * its stylesheet at the rule, hovering shows the rule. (In a plain HTML
 * email the rules are in the file itself: htmlLanguage.ts.)
 */
import { ClassName, cssIndex } from './cssClasses';
import { MAH_LANGUAGE } from './mahLanguage';

export interface RuleAt {
  path: string;
  /** 1-based. */
  line: number;
}

/** Where a class is written: its stylesheet and line. */
export function findRule(files: Record<string, string>, name: string): RuleAt | null {
  const re = new RegExp(`\\.${name.replace(/[-]/g, '\\-')}(?![\\w-])`);
  const paths = Object.keys(files).filter((p) => /\.(s[ac]ss|css)$/i.test(p));
  for (let i = 0; i < paths.length; i++) {
    const lines = files[paths[i]].split('\n');
    // Its own rule, before a mention in another one's selector.
    const own = lines.findIndex((l) => re.test(l) && /^\s*\.[\w-]+\s*[,{]/.test(l));
    const at = own >= 0 ? own : lines.findIndex((l) => re.test(l) && !/^\s*(\/\/|\*)/.test(l));
    if (at >= 0) return { path: paths[i], line: at + 1 };
  }
  return null;
}

/** The rule that starts at `line`, as written (up to its closing brace, 14 lines at most). */
export function ruleText(css: string, line: number): string {
  const lines = css.split('\n').slice(line - 1, line + 13);
  let depth = 0;
  for (let i = 0; i < lines.length; i++) {
    depth += (lines[i].match(/\{/g) || []).length - (lines[i].match(/\}/g) || []).length;
    if (depth <= 0 && lines[i].includes('}')) return lines.slice(0, i + 1).join('\n');
  }
  return `${lines.join('\n')}\n…`;
}

export interface ClassLinkOptions {
  /** The project's files, by path (stylesheets among them). */
  files: () => Record<string, string>;
  open: (at: RuleAt) => void;
}

/** Attaches the links to a .mah editor. */
export function attachClassLinks(monaco: any, ed: any, { files, open }: ClassLinkOptions): () => void {
  let read: { model: object; version: number; uses: ClassName[] } | undefined;
  /** The classes of the file, read once until it changes: every cursor and mouse move asks. */
  const usesOf = (model: any): ClassName[] => {
    const version = model.getVersionId();
    if (!read || read.model !== model || read.version !== version) read = { model, version, uses: cssIndex(model.getValue()).uses };
    return read.uses;
  };
  const at = (position: any): { use: ClassName; rule: RuleAt } | null => {
    const model = ed.getModel?.();
    if (!model || !position) return null;
    const offset = model.getOffsetAt(position);
    const use = usesOf(model).find((u) => offset >= u.start && offset <= u.end);
    const rule = use && findRule(files(), use.name);
    return use && rule ? { use, rule } : null;
  };
  const isMod = (e: any) => !!(e && (e.ctrlKey || e.metaKey));
  const range = (u: ClassName) => {
    const model = ed.getModel();
    const a = model.getPositionAt(u.start);
    const b = model.getPositionAt(u.end);
    return new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column);
  };
  let decorations: string[] = [];
  const underline = (hit: ReturnType<typeof at>) => {
    if (!hit && !decorations.length) return;
    decorations = ed.deltaDecorations(decorations, hit ? [{ range: range(hit.use), options: { inlineClassName: 'mah-component-link' } }] : []);
  };
  // In the right-click menu only on a class that has a rule.
  const here = ed.createContextKey?.('mahOnClass', false);
  const subs = [
    ed.onDidChangeCursorPosition?.((e: any) => here?.set(!!at(e.position))),
    ed.addAction?.({
      id: 'mah.openClass',
      label: 'Go to its CSS',
      precondition: 'mahOnClass',
      run: () => {
        const hit = at(ed.getPosition?.());
        hit && open(hit.rule);
      },
    }),
    ed.onMouseMove((e: any) => underline(isMod(e.event) ? at(e.target?.position) : null)),
    ed.onMouseLeave?.(() => underline(null)),
    ed.onKeyUp((e: any) => !isMod(e) && underline(null)),
    ed.onMouseDown((e: any) => {
      if (!isMod(e.event) || !e.event.leftButton) return;
      const hit = at(e.target?.position);
      if (!hit) return;
      e.event.preventDefault?.();
      e.event.stopPropagation?.();
      underline(null);
      open(hit.rule);
    }),
    monaco.languages.registerHoverProvider(MAH_LANGUAGE, {
      provideHover(model: any, position: any) {
        if (model !== ed.getModel?.()) return null;
        const hit = at(position);
        if (!hit) return null;
        const mac = /Mac|iP(hone|ad)/.test(globalThis.navigator?.platform || '');
        return {
          range: range(hit.use),
          contents: [
            { value: `\`${hit.rule.path}:${hit.rule.line}\` · ${mac ? '⌘' : 'Ctrl'}+click to open` },
            { value: `\`\`\`scss\n${ruleText(files()[hit.rule.path], hit.rule.line)}\n\`\`\`` },
          ],
        };
      },
    }),
  ];
  return () => {
    underline(null);
    subs.forEach((s) => s?.dispose?.());
  };
}
