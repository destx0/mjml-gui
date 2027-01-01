/**
 * Every place the project's files name a component, one of its props or a
 * class, and the edits that rename it everywhere. Pure: files in, offsets out.
 */
import { COMPONENT_TAG_RE, componentTagFor } from '../mah/ast';
import { PROP_RE, componentLists, componentProps } from '../mah/include';
import { variantMark } from '../mah/variants';
import { lexVelocity } from '../templating/velocity';
import { type SourceTag, sourceTags } from './sourceTags';

export type Files = Record<string, string>;

export interface ProjectName {
  kind: 'component' | 'prop' | 'class';
  /** `Card`, `title`, `btn-primary` (a component's file without `.mah` when it can't be a tag). */
  name: string;
  /** Its file (`components/Card.mah`): of a component, or of the one with this prop. */
  component?: string;
}
export interface NameHit extends ProjectName {
  /** Where it was asked for. */
  start: number;
  end: number;
}
export interface NameUse {
  path: string;
  start: number;
  end: number;
}

const isMah = (path: string) => path.endsWith('.mah');
export const isStyles = (path: string) => /\.(s[ac]ss|css)$/i.test(path);
const COMPONENTS = 'components/';
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* ---------- components and props ---------- */

/** The file a use names: `<Card>`, or `<include src="../components/Card.mah">`. */
function fileOfUse(tag: SourceTag, files: Files): string | undefined {
  if (COMPONENT_TAG_RE.test(tag.name)) return files[`${COMPONENTS}${tag.name}.mah`] === undefined ? undefined : `${COMPONENTS}${tag.name}.mah`;
  if (tag.name !== 'include') return undefined;
  const src = tag.attrs.find((a) => a.name === 'src')?.value;
  const path = src && `${COMPONENTS}${src.replace(/^.*\//, '')}`;
  return path && files[path] !== undefined ? path : undefined;
}

/** Where the use says the component's name. */
function namePart(tag: SourceTag): { start: number; end: number } | undefined {
  if (tag.name !== 'include') return { start: tag.nameFrom, end: tag.nameTo };
  const src = tag.attrs.find((a) => a.name === 'src');
  if (!src?.value || src.valueFrom === undefined) return undefined;
  const from = src.valueFrom + src.value.lastIndexOf('/') + 1;
  return { start: from, end: src.valueFrom + src.value.replace(/\.mah$/, '').length };
}

/** The component whose props this tag sets: its own, or for an `<item>` the one it is in. */
function propsOwner(tag: SourceTag, files: Files): string | undefined {
  if (tag.closing) return undefined;
  if (tag.name !== 'item') return fileOfUse(tag, files);
  let up = tag.parent;
  while (up && !COMPONENT_TAG_RE.test(up.name) && up.name !== 'include') up = up.parent;
  return up && fileOfUse(up, files);
}

const propNames = (src: string): Set<string> => new Set([...componentProps(src), ...componentLists(src).flatMap((l) => l.props)].map((p) => p.name));

/** `{{name}}` in a component's file. */
const placeholders = (src: string) => Array.from(src.matchAll(PROP_RE), (m) => ({ name: m[1], start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].indexOf(m[1]) + m[1].length }));

/* ---------- classes ---------- */

interface Word {
  name: string;
  start: number;
  end: number;
}

/** The whole class names in a value: not half ones beside a `$ref` or a `{{prop}}`. */
function classWords(value: string, at: number): Word[] {
  const out: Word[] = [];
  const words = (text: string, from: number) => {
    for (const m of text.matchAll(/[A-Za-z_-][\w-]*/g)) out.push({ name: m[0], start: at + from + m.index, end: at + from + m.index + m[0].length });
  };
  // A prop's default and choices are classes too, when it is the whole name.
  let text = value.replace(PROP_RE, (whole, _name, type: string | undefined, def: string | undefined, index: number) => {
    const alone = !/[\w-]$/.test(value.slice(0, index)) && !/^[\w-]/.test(value.slice(index + whole.length));
    if (alone && type?.startsWith('select(')) words(type.slice(7, -1), index + whole.indexOf('select(') + 7);
    if (alone && def) words(def, index + whole.lastIndexOf(def));
    // Keeps a half name apart from the rest.
    return '\ue000'.repeat(whole.length);
  });
  text = text.replace(/[\w-]*\ue000+[\w-]*/g, (m) => ' '.repeat(m.length));
  const parts = lexVelocity(text);
  parts.forEach((part, i) => {
    if (part.kind !== 'text') return;
    let from = part.start;
    let to = part.end;
    const ref = (p?: (typeof parts)[number]) => !!p && text[p.start] === '$';
    if (ref(parts[i - 1])) while (from < to && !/\s/.test(text[from])) from++;
    if (ref(parts[i + 1])) while (to > from && !/\s/.test(text[to - 1])) to--;
    words(text.slice(from, to), from);
  });
  return out;
}

/** `.name` in a stylesheet: not in its comments, texts and addresses, nor `module.mixin`. */
export function selectorWords(css: string, at = 0): Word[] {
  const plain = css.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|url\([^)]*\)|@(?:include|use|forward)\b[^;{}]*/g, (m) => ' '.repeat(m.length));
  return Array.from(plain.matchAll(/\.(-?[A-Za-z_][\w-]*)(?!\w*\()/g))
    // `.m-#{$i}` is only the start of others.
    .filter((m) => !plain.startsWith('#{', m.index + m[0].length))
    .map((m) => ({ name: m[1], start: at + m.index + 1, end: at + m.index + m[0].length }));
}

const STYLE = /(<style\b[^>]*>)([\s\S]*?)<\/style\s*>/gi;
const ownRules = (src: string): Word[] => Array.from(src.matchAll(STYLE)).flatMap((m) => selectorWords(m[2], m.index + m[1].length));

/** Props a component puts in a `class`: what is written for them are classes. */
function classProps(src: string): Set<string> {
  const out = new Set<string>();
  for (const tag of sourceTags(src)) for (const a of tag.attrs) if (a.name === 'class' && a.value?.includes('{{')) for (const m of a.value.matchAll(PROP_RE)) if (!/[\w-]$/.test(a.value.slice(0, m.index)) && !/^[\w-]/.test(a.value.slice(m.index + m[0].length))) out.add(m[1]);
  return out;
}

/** Every class named in a `.mah` file: in its tags, in the props that become classes, in its own `<style>`. */
function classesIn(src: string, files: Files, props: (path: string) => Set<string>): Word[] {
  const out = ownRules(src);
  for (const tag of sourceTags(src)) {
    if (tag.closing) continue;
    const owner = tag.attrs.length ? propsOwner(tag, files) : undefined;
    for (const a of tag.attrs) if (a.value && a.valueFrom !== undefined && (a.name === 'class' || (owner && props(owner).has(a.name)))) out.push(...classWords(a.value, a.valueFrom));
  }
  return out;
}

const classPropsOf = (files: Files) => {
  const known = new Map<string, Set<string>>();
  return (path: string) => known.get(path) || known.set(path, classProps(files[path])).get(path)!;
};

/** Every class of every file, with how often it is used and where its rules are. */
export function classUses(files: Files): Map<string, { uses: NameUse[]; rules: NameUse[] }> {
  const out = new Map<string, { uses: NameUse[]; rules: NameUse[] }>();
  const of = (name: string) => out.get(name) || out.set(name, { uses: [], rules: [] }).get(name)!;
  const props = classPropsOf(files);
  for (const path of Object.keys(files)) {
    if (isStyles(path)) selectorWords(files[path]).forEach((w) => of(w.name).rules.push({ path, start: w.start, end: w.end }));
    else if (isMah(path)) {
      const own = new Set(ownRules(files[path]).map((w) => w.start));
      classesIn(files[path], files, props).forEach((w) => of(w.name)[own.has(w.start) ? 'rules' : 'uses'].push({ path, start: w.start, end: w.end }));
    }
  }
  return out;
}

/* ---------- what is here, and where else ---------- */

/** The component, prop or class named at `offset` of a file. */
export function nameAt(files: Files, path: string, offset: number): NameHit | null {
  const src = files[path];
  if (src === undefined) return null;
  const at = (w: { start: number; end: number }) => offset >= w.start && offset <= w.end;
  if (isStyles(path)) {
    const w = selectorWords(src).find(at);
    return w ? { kind: 'class', ...w } : null;
  }
  if (path.startsWith(COMPONENTS)) {
    const p = placeholders(src).find(at);
    if (p) return { kind: 'prop', component: path, ...p };
  }
  const cls = classesIn(src, files, classPropsOf(files)).find(at);
  if (cls) return { kind: 'class', ...cls };
  const tag = sourceTags(src).find((t) => offset >= t.start && offset <= t.end);
  if (!tag) return null;
  const file = fileOfUse(tag, files);
  const part = file && namePart(tag);
  if (file && part && at(part)) return { kind: 'component', name: file.slice(COMPONENTS.length, -4), component: file, ...part };
  const owner = propsOwner(tag, files);
  const attr = owner && tag.attrs.find((a) => offset >= a.from && offset <= a.from + a.name.length);
  if (!attr || !propNames(files[owner!]).has(attr.name)) return null;
  return { kind: 'prop', name: attr.name, component: owner, start: attr.from, end: attr.from + attr.name.length };
}

/** Every place that names it. */
export function usesOfName(files: Files, name: ProjectName): NameUse[] {
  const out: NameUse[] = [];
  const props = classPropsOf(files);
  for (const path of Object.keys(files)) {
    const src = files[path];
    if (!src.includes(name.name)) continue;
    const add = (list: { start: number; end: number }[]) => list.forEach(({ start, end }) => out.push({ path, start, end }));
    if (name.kind === 'class') {
      if (isStyles(path)) add(selectorWords(src).filter((w) => w.name === name.name));
      else if (isMah(path)) add(classesIn(src, files, props).filter((w) => w.name === name.name));
      continue;
    }
    if (!isMah(path)) continue;
    const tags = sourceTags(src);
    if (name.kind === 'component') {
      add(tags.filter((t) => fileOfUse(t, files) === name.component).flatMap((t) => namePart(t) || []));
      const mark = variantMark(src);
      mark?.name === name.name && add([mark]);
    }
    else {
      if (path === name.component) add(placeholders(src).filter((p) => p.name === name.name));
      add(tags.filter((t) => propsOwner(t, files) === name.component).flatMap((t) => t.attrs.filter((a) => a.name === name.name).map((a) => ({ start: a.from, end: a.from + a.name.length }))));
    }
  }
  return out.sort((a, b) => (a.path === b.path ? a.start - b.start : a.path < b.path ? -1 : 1));
}

/* ---------- renaming ---------- */

/** Why it can't have this name; undefined when it can. */
export function renameProblem(files: Files, from: ProjectName, to: string): string | undefined {
  if (from.kind === 'component') {
    if (componentTagFor(`${to}.mah`) !== to) return 'A component’s name starts with a capital and has only letters and digits, like IconCard';
    const taken = Object.keys(files).find((p) => p.toLowerCase() === `${COMPONENTS}${to}.mah`.toLowerCase());
    return taken && taken !== from.component ? `There is a component ${to} already` : undefined;
  }
  if (from.kind === 'prop') {
    if (!/^[A-Za-z_][\w-]*$/.test(to)) return 'A prop’s name has only letters, digits, - and _';
    if (to === 'src') return 'src names the component’s file';
    return propNames(files[from.component!] || '').has(to) ? `The component has a prop ${to} already` : undefined;
  }
  if (!/^-?[A-Za-z_][\w-]*$/.test(to)) return 'A class’s name has only letters, digits, - and _';
  const known = new RegExp(`\\.${escape(to)}(?![\\w-])`);
  if (Object.keys(files).some((p) => isStyles(p) && known.test(files[p]))) return `There is a class ${to} already`;
  // `&-primary` and `.m-#{$i}` make it: there is no name to change.
  const rules = Object.keys(files).some((p) => (isStyles(p) ? selectorWords(files[p]) : isMah(p) ? ownRules(files[p]) : []).some((w) => w.name === from.name));
  return rules ? undefined : `No stylesheet has .${from.name} written out: its name is put together by Velocity, or it has no rule`;
}

/** The files that change, as they will be; undefined for one that goes away. */
export function renameEverywhere(files: Files, from: ProjectName, to: string): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  const uses = usesOfName(files, from);
  for (const path of new Set(uses.map((u) => u.path))) {
    let text = '';
    let at = 0;
    for (const u of uses) {
      if (u.path !== path) continue;
      text += files[path].slice(at, u.start) + to;
      at = u.end;
    }
    out[path] = text + files[path].slice(at);
  }
  if (from.kind === 'component') {
    const file = from.component!;
    out[`${COMPONENTS}${to}.mah`] = out[file] ?? files[file];
    out[file] = undefined;
  }
  return out;
}
