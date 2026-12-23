/**
 * Create component (⌥⌘K) for .mah: the selection becomes
 * `components/<Name>.mah` and a `<Name />` tag takes its place, so editing
 * the component file updates every email that uses it.
 */
import type { Component, Editor } from 'grapesjs';
import { getLibraryActions } from '../../library/context';
import { MahAttr, componentTagFor, el } from '../ast';
import { printMah } from '../format';
import { ComponentTarget, componentTarget, resolvePath } from '../include';
import { T, astOf } from './convert';
import { MahDocState, getMahState, hostOf } from './state';

/** Types a component file can be made from (whole blocks; not columns, Velocity lines or includes). */
const EXTRACTABLE = new Set<string>([T.box, T.row, T.btn, T.text, T.el]);

export function canExtractMah(cmp: Component | undefined | null): cmp is Component {
  if (!cmp || cmp.get('mahFrozen')) return false;
  const type = String(cmp.get('type') || '');
  if (!EXTRACTABLE.has(type)) return false;
  // Inline pieces of text (a link inside a paragraph) stay with their paragraph.
  return !(type === T.el && cmp.get('mahInline'));
}

/** What can be part of several blocks made into one component: Velocity lines and components too. */
const RANGE_TYPES = new Set<string>([...EXTRACTABLE, T.prim, T.include, T.directive, T.comment]);

/**
 * Several selected blocks as one run of siblings, from the first to the last
 * with everything between (so an `#if` never loses its `#end`); undefined
 * when they don't share a parent or a condition would be cut in two.
 */
export function extractRange(list: Component[]): Component[] | undefined {
  const parent = list[0]?.parent();
  if (list.length < 2 || !parent || list.some((c) => c.parent() !== parent)) return undefined;
  const siblings = parent.components().models as Component[];
  const at = list.map((c) => siblings.indexOf(c));
  const range = siblings.slice(Math.min(...at), Math.max(...at) + 1);
  let depth = 0;
  for (const c of range) {
    if (c.get('mahFrozen') || !RANGE_TYPES.has(String(c.get('type') || '')) || c.get('mahInline') || c.get('mahTag') === 'tr') return undefined;
    if (c.get('type') !== T.directive) continue;
    const code = String(c.get('mahValue') || '').trim();
    if (/^#\{?(if|foreach|macro|define)\b/.test(code)) depth++;
    else if (/^#\{?end\b/.test(code) && --depth < 0) return undefined;
    else if (/^#\{?else/.test(code) && !depth) return undefined;
  }
  return depth ? undefined : range;
}

/** The selection as canonical .mah source (what the component file holds). */
export function mahSourceOf(editor: Editor, cmp: Component | Component[]): string {
  const nodes = astOf(Array.isArray(cmp) ? cmp : [cmp], editor);
  return printMah(nodes, { source: true });
}

/** `src` for an include of `components/<file>` written in `from` (e.g. `../components/Footer.mah`). */
export function includeSrcFor(from: string, file: string): string {
  const target = `components/${file}`;
  const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
  const candidate = dir === 'components' ? file : dir ? `${'../'.repeat(dir.split('/').length)}${target}` : target;
  return resolvePath(from, candidate) === target ? candidate : target;
}

/**
 * Tag and attributes of a use of `components/<file>` written in `from`:
 * `<Footer />` by name, or `<include src="…">` when the file name can't be a
 * tag (`my footer.mah`).
 */
export function componentUse(from: string, file: string, props: MahAttr[] = []): { mahTag: string; mahAttrs: MahAttr[] } {
  const tag = componentTagFor(file);
  return tag
    ? { mahTag: tag, mahAttrs: props }
    : { mahTag: 'include', mahAttrs: [{ name: 'src', value: includeSrcFor(from, file) }, ...props] };
}

/** The file a component use on the canvas refers to. */
export function componentTargetOf(cmp: Component, state: MahDocState): ComponentTarget {
  const attrs = ((cmp.get('mahAttrs') as MahAttr[]) || []).map((a) => ({ ...a }));
  return componentTarget(el(String(cmp.get('mahTag') || 'include'), attrs), state.path, hostOf(state));
}

/**
 * Make `cmp` (or several blocks: see `extractRange`) a component. `name`
 * skips the prompt (tests, scripts).
 * Resolves with the include that replaced it, or null.
 */
export async function createMahComponentFrom(editor: Editor, from: Component | Component[], name?: string): Promise<Component | null> {
  const actions = getLibraryActions(editor);
  const state = getMahState(editor);
  const list = Array.isArray(from) ? extractRange(from) : canExtractMah(from) ? [from] : undefined;
  if (!actions?.createMahComponent || !state || !list) return null;
  const [cmp] = list;
  let wanted = name;
  if (!wanted) {
    const { prompt } = await import('../../workspace/ui/kit');
    wanted = (await prompt('Create component', {
      label: 'Name',
      placeholder: 'Callout',
      ok: 'Create component',
      hint: 'Saved as components/<Name>.mah. Edits to it update every email that includes it.',
    })) || undefined;
  }
  if (!wanted?.trim()) return null;
  const src = mahSourceOf(editor, list);
  const file = await actions.createMahComponent(wanted.trim(), src);
  // The action refreshed the project files; the include can expand now.
  const parent = cmp.parent();
  if (!parent) return null;
  const at = parent.components().indexOf(cmp);
  const added = parent.components().add(
    {
      type: T.include,
      tagName: 'div',
      ...componentUse(state.path, file),
      mahSelfClosing: true,
      mahInner: [],
      ...(cmp.get('mahBlank') ? { mahBlank: true } : {}),
    } as any,
    { at },
  ) as unknown as Component | Component[];
  const include = Array.isArray(added) ? added[0] : added;
  editor.select(undefined as any);
  list.forEach((c) => c.remove());
  include && editor.select(include);
  if (!name) {
    const { toast } = await import('../../workspace/ui/kit');
    toast(`Created component “${file}”`);
  }
  return include || null;
}
