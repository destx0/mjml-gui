/** Every class of the project: how it looks, where it is used and where its rules are. */
import type { Editor } from 'grapesjs';
import { type NameUse, classUses } from '../../codeEditor/nameUses';
import { maybeUsed, withoutClasses } from '../../codeEditor/removeClass';
import { getLibraryActions } from '../../library/context';
import { changeFiles, projectFiles } from '../../mah/editor/changeFiles';
import { projectStyleClasses } from '../../mah/editor/tokens';

export interface ClassRow {
  name: string;
  summary: string;
  decls: Record<string, string>;
  uses: NameUse[];
  rules: NameUse[];
  /** Nothing names it; `maybe`: but it could be put together with a variable. */
  unused: boolean;
  maybe: boolean;
  /** Used, but no stylesheet has it. */
  missing: boolean;
  /** One of its rules is in the library other projects use too. */
  shared: boolean;
}

const isShared = (editor: Editor, path: string) => path.startsWith('library/') || !!getLibraryActions(editor)?.isShared?.(path);

export function listClasses(editor: Editor): ClassRow[] {
  const files = projectFiles(editor);
  const found = classUses(files);
  const maybe = maybeUsed(files);
  const known = new Map(projectStyleClasses(editor).map((c) => [c.name, c]));
  const names = new Set([...known.keys(), ...found.keys()].filter((n) => !n.startsWith('mah-')));
  return Array.from(names, (name): ClassRow => {
    const { uses, rules } = found.get(name) || { uses: [], rules: [] };
    const c = known.get(name);
    return {
      name,
      summary: c?.summary || '',
      decls: c?.decls || {},
      uses,
      rules,
      unused: !uses.length,
      maybe: !uses.length && maybe(name),
      missing: !c && !rules.length,
      shared: rules.some((r) => isShared(editor, r.path)),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** One that can go: nothing uses it, and its rules are written out in this project. */
export const canDelete = (c: ClassRow): boolean => c.unused && !c.maybe && !c.shared && c.rules.length > 0;

/** Takes their rules out of every stylesheet, one undo step. Resolves with why it can't. */
export function deleteClasses(editor: Editor, names: string[]): Promise<string | undefined> {
  const files = projectFiles(editor);
  const mine = Object.fromEntries(Object.entries(files).filter(([path]) => !isShared(editor, path)));
  return changeFiles(editor, files, withoutClasses(mine, names));
}

const LOOK = ['color', 'background-color', 'background', 'font-weight', 'font-style', 'font-family', 'text-decoration', 'text-transform', 'letter-spacing', 'border', 'border-radius', 'border-top', 'border-bottom', 'border-left', 'border-right', 'box-shadow', 'opacity'];
/** A small sample's style. */
export function sampleStyle(decls: Record<string, string>): string {
  const out = LOOK.filter((p) => decls[p] && !/url\(/.test(decls[p])).map((p) => `${p}:${decls[p]}`);
  const size = parseFloat(decls['font-size'] || '');
  if (size) out.push(`font-size:${Math.max(9, Math.min(17, size * 0.72))}px`);
  return out.join(';');
}
