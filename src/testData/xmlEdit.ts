/**
 * Changing test data that lives in an XML file: a value, a key, a whole case.
 * Only the text of what changed is rewritten; the rest of the file (its
 * spacing, comments, order) stays as it was.
 *
 * A case's `$names` come from its record the way `dataSet.ts` reads them, so
 * a changed value is written back where it was read from: an attribute, an
 * element, a `<key>`/`<value>` pair, or a part of a group. A case written by
 * hand (`<case name="Gold">`) is this file's own and is written whole.
 */
import { DataCase, elementKids, isLeaf, isOwnCase, pairOf, readRecords } from './dataSet';

type Values = Record<string, unknown>;

/* ---------- where each element is written ---------- */

interface Place {
  start: number;
  /** After the opening tag. */
  openEnd: number;
  /** Before the closing tag (as `openEnd` in `<a/>`). */
  closeStart: number;
  end: number;
  selfClosing: boolean;
}

/** Every element's place, in document order (what `getElementsByTagName('*')` gives). */
function places(xml: string): Place[] {
  const out: Place[] = [];
  const open: Place[] = [];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!(?:[^>[]|\[[\s\S]*?\])*>|<\/[^>]*>|<[^\s/>!?](?:"[^"]*"|'[^']*'|[^>"'])*>/g;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const tag = m[0];
    if (/^<[!?]/.test(tag)) continue;
    const end = m.index + tag.length;
    if (tag[1] === '/') {
      const p = open.pop();
      if (p) Object.assign(p, { closeStart: m.index, end });
      continue;
    }
    const p: Place = { start: m.index, openEnd: end, closeStart: end, end, selfClosing: /\/>$/.test(tag) };
    out.push(p);
    if (!p.selfClosing) open.push(p);
  }
  return out;
}

interface Doc {
  xml: string;
  root: Element;
  records: Element[];
  at: (el: Element) => Place;
}

function open(xml: string): Doc {
  const { root, records } = readRecords(xml);
  const all = [root, ...Array.from(root.getElementsByTagName('*'))];
  const list = places(xml);
  if (list.length !== all.length) throw new Error('This XML can’t be changed here: edit the file itself');
  const byEl = new Map(all.map((el, i) => [el, list[i]]));
  return { xml, root, records, at: (el) => byEl.get(el)! };
}

const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s: string) => escText(s).replace(/"/g, '&quot;');
const splice = (xml: string, from: number, to: number, text: string) => xml.slice(0, from) + text + xml.slice(to);
const tagOf = (el: Element, doc: Doc) => doc.xml.slice(doc.at(el).start, doc.at(el).openEnd);

function setText(doc: Doc, el: Element, value: string): string {
  const p = doc.at(el);
  if (!p.selfClosing) return splice(doc.xml, p.openEnd, p.closeStart, escText(value));
  return splice(doc.xml, p.start, p.end, `${tagOf(el, doc).replace(/\s*\/>$/, '>')}${escText(value)}</${el.tagName}>`);
}

/** `name="…"` in an opening tag: from the space before it to its closing quote. */
const attrRe = (name: string) => new RegExp(`(\\s+${name.replace(/[.\\]/g, '\\$&')}\\s*=\\s*)("[^"]*"|'[^']*')`);

function setAttr(doc: Doc, el: Element, name: string, value: string | null): string {
  const p = doc.at(el);
  const tag = tagOf(el, doc);
  const next = attrRe(name).test(tag)
    ? tag.replace(attrRe(name), (_, before: string) => (value === null ? '' : `${before}"${escAttr(value)}"`))
    : value === null
      ? tag
      : tag.replace(/\s*(\/?)>$/, (_, slash: string) => ` ${name}="${escAttr(value)}"${slash}>`);
  return splice(doc.xml, p.start, p.openEnd, next);
}

/** Takes an element out, with the line break and indentation before it. */
function removeEl(doc: Doc, el: Element): string {
  const p = doc.at(el);
  const before = /\s*$/.exec(doc.xml.slice(0, p.start))![0].length;
  return splice(doc.xml, p.start - before, p.end, '');
}

/** The indentation of the line an offset is on. */
const indentAt = (xml: string, at: number) => /(?:^|\n)([ \t]*)[^\n]*$/.exec(xml.slice(0, at))?.[1] ?? '';

/** Puts elements inside `el`, after its last one. */
function append(doc: Doc, el: Element, make: (indent: string) => string): string {
  const p = doc.at(el);
  const last = elementKids(el).pop();
  if (last) {
    const lp = doc.at(last);
    const inline = !/\n\s*$/.test(doc.xml.slice(0, lp.start));
    const indent = indentAt(doc.xml, lp.start);
    return splice(doc.xml, lp.end, lp.end, inline ? make('').trim() : `\n${indent}${make(indent)}`);
  }
  const outer = indentAt(doc.xml, p.start);
  const body = `\n${outer}  ${make(`${outer}  `)}\n${outer}`;
  if (!p.selfClosing) return splice(doc.xml, p.openEnd, p.closeStart, body);
  return splice(doc.xml, p.start, p.end, `${tagOf(el, doc).replace(/\s*\/>$/, '>')}${body}</${el.tagName}>`);
}

/* ---------- values as elements ---------- */

const NAME = /^[A-Za-z_][\w.-]*$/;
const asText = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/** `<tag>value</tag>`; a name XML can't have as a tag, as a `<key>`/`<value>` pair (read back as the same `$name`). */
function toXml(key: string, value: unknown, indent = ''): string {
  if (Array.isArray(value)) return value.map((v) => toXml(key, v, indent)).join(`\n${indent}`);
  // One dot is a name to XML, not to Velocity: a pair says what it is.
  if (!NAME.test(key) || key.includes('.')) return `<data><value>${escText(asText(value))}</value><key>${escText(key)}</key></data>`;
  if (value === null || typeof value !== 'object') return `<${key}>${escText(asText(value))}</${key}>`;
  const inner = Object.entries(value as Values).map(([k, v]) => `${indent}  ${toXml(k, v, `${indent}  `)}`);
  return inner.length ? `<${key}>\n${inner.join('\n')}\n${indent}</${key}>` : `<${key}></${key}>`;
}

/* ---------- cases written by hand ---------- */

const TYPES: Record<string, string> = { number: ' type="number"', boolean: ' type="boolean"' };

/** A value that reads back as exactly what it is (`ownValue`): numbers, flags and lists say so. */
function ownXml(key: string, value: unknown, indent: string): string {
  const named = NAME.test(key) && key !== 'entry' ? [key, key] : [`entry key="${escAttr(key)}"`, 'entry'];
  const el = (type: string, inner: string) => `<${named[0]}${type}>${inner}</${named[1]}>`;
  if (value === null || value === undefined) return el(' type="null"', '');
  if (typeof value !== 'object') return el(TYPES[typeof value] ?? '', escText(String(value)));
  const list = Array.isArray(value);
  const kids: [string, unknown][] = list ? value.map((v) => ['item', v]) : Object.entries(value);
  const inner = kids.map(([k, v]) => `\n${indent}  ${ownXml(k, v, `${indent}  `)}`).join('');
  return el(list ? ' type="list"' : inner ? '' : ' type="object"', inner && `${inner}\n${indent}`);
}

const ownCase = (name: string, values: Values, indent = ''): string =>
  `<case name="${escAttr(name)}">${Object.entries(values).map(([k, v]) => `\n${indent}  ${ownXml(k, v, `${indent}  `)}`).join('')}\n${indent}</case>`;

/* ---------- where a value was read from ---------- */

type Source = { el: Element; attr?: string; pair?: boolean };

const pairValue = (el: Element) => elementKids(el).find((c) => c.tagName.toLowerCase() === 'value')!;

/** The part of a group at `path` (a tag, a tag's nth, an attribute, a pair's key). */
function within(el: Element, path: (string | number)[]): Source | null {
  if (!path.length) return { el };
  const [key, ...rest] = path;
  if (typeof key === 'number') return null;
  const kids = elementKids(el).filter((c) => c.tagName === key);
  const pairs = kids.filter((c) => pairOf(c));
  if (pairs.length && rest.length) {
    const hit = pairs.reverse().find((c) => pairOf(c)![0] === rest[0]);
    return hit ? { el: hit, pair: true } : null;
  }
  if (!kids.length) return el.hasAttribute(key) && !rest.length ? { el, attr: key } : null;
  if (typeof rest[0] === 'number') return kids[rest[0]] ? within(kids[rest[0]], rest.slice(1)) : null;
  return within(kids[0], rest);
}

/** Where the value at `path` of a case comes from; null when it isn't in the file. */
function sourceOf(doc: Doc, record: Element, path: (string | number)[]): Source | null {
  const [key, ...rest] = path as [string, ...(string | number)[]];
  const inside = Array.from(record.getElementsByTagName('*'));
  const isPairPart = (el: Element) => !!el.parentElement && !!pairOf(el.parentElement);
  if (!rest.length) {
    if (record.hasAttribute(key)) return { el: record, attr: key };
    const leaf = inside.find((el) => isLeaf(el) && el.tagName === key && !isPairPart(el));
    if (leaf) return { el: leaf };
    const pair = inside.find((el) => pairOf(el)?.[0] === key);
    if (pair) return { el: pair, pair: true };
  }
  const pairs = inside.filter((el) => el.tagName === key && pairOf(el));
  if (pairs.length && rest.length) {
    const hit = pairs.reverse().find((el) => pairOf(el)![0] === rest[0]);
    if (hit) return { el: hit, pair: true };
  }
  const group = inside.find((el) => el.tagName === key && !isLeaf(el) && !pairOf(el));
  if (group) return within(group, rest);
  if (rest.length || record === doc.root) return null;
  // The job's own values, around the records: every case has them.
  if (doc.root.hasAttribute(key)) return { el: doc.root, attr: key };
  const outer = Array.from(doc.root.getElementsByTagName('*')).find((el) => isLeaf(el) && el.tagName === key && !isPairPart(el) && !doc.records.some((r) => r.contains(el)));
  return outer ? { el: outer } : null;
}

/* ---------- one change at a time ---------- */

type Change = { path: (string | number)[]; to: unknown; how: 'set' | 'add' | 'remove' };

const isGroup = (v: unknown): v is Values => !!v && typeof v === 'object';

/** The first difference between two sets of values; null when there is none. */
function firstChange(was: unknown, now: unknown, path: (string | number)[] = []): Change | null {
  if (isGroup(was) && isGroup(now) && Array.isArray(was) === Array.isArray(now)) {
    const key = (k: string) => (Array.isArray(was) ? Number(k) : k);
    for (const k of Object.keys(was)) if (!(k in now)) return { path: [...path, key(k)], to: undefined, how: 'remove' };
    for (const k of Object.keys(was)) {
      const c = firstChange(was[k], now[k], [...path, key(k)]);
      if (c) return c;
    }
    for (const k of Object.keys(now)) if (!(k in was)) return { path: [...path, key(k)], to: now[k], how: 'add' };
    return null;
  }
  return asText(was) === asText(now) && isGroup(was) === isGroup(now) ? null : { path, to: now, how: 'set' };
}

function applyChange(xml: string, index: number, { path, to, how }: Change, alone: boolean): string {
  const doc = open(xml);
  const record = doc.records[index];
  if (how === 'add') {
    const parent = path.slice(0, -1);
    const key = path[path.length - 1];
    if (typeof key === 'number') {
      // A list's new item: beside the others with its tag.
      const list = sourceOf(doc, record, [...parent, 0]);
      const el = list?.el.parentElement;
      return el ? append(doc, el, (indent) => toXml(list.el.tagName, to, indent)) : xml;
    }
    const target = parent.length ? sourceOf(doc, record, parent)?.el : record;
    return target ? append(doc, target, (indent) => toXml(key, to, indent)) : xml;
  }
  const from = sourceOf(doc, record, path);
  if (!from) return xml;
  if (alone && !record.contains(from.el)) return how === 'set' ? append(doc, record, (indent) => toXml(path[0] as string, to, indent)) : xml;
  if (how === 'remove') return from.attr ? setAttr(doc, from.el, from.attr, null) : removeEl(doc, from.el);
  if (from.attr) return setAttr(doc, from.el, from.attr, asText(to));
  if (from.pair) return setText(doc, pairValue(from.el), asText(to));
  if (!isGroup(to) && isLeaf(from.el)) return setText(doc, from.el, asText(to));
  const p = doc.at(from.el);
  return splice(xml, p.start, p.end, toXml(from.el.tagName, to, indentAt(xml, p.start)));
}

/**
 * The XML with one case's values changed from what they are to `now`. One
 * value can be under two names (`$postCode` and `$address.postCode`): only
 * what differs from `was` is written, and the caller reads the file again.
 * A value of the whole job changes there, for every case; `alone` gives this
 * case its own instead.
 */
export function editCase(xml: string, index: number, was: Values, now: Values, alone = false): string {
  const doc = open(xml);
  const el = doc.records[index];
  if (isOwnCase(el)) {
    const p = doc.at(el);
    return splice(xml, p.start, p.end, ownCase(el.getAttribute('name')!, now, indentAt(xml, p.start)));
  }
  let out = xml;
  // What was written is taken into `was`, so each change is applied once.
  const seen = JSON.parse(JSON.stringify(was)) as Values;
  for (let guard = 0; guard < 500; guard++) {
    const change = firstChange(seen, now);
    if (!change) break;
    out = applyChange(out, index, change, alone);
    let at: any = seen;
    change.path.slice(0, -1).forEach((k) => (at = at[k]));
    const key = change.path[change.path.length - 1];
    if (change.how !== 'remove') at[key] = change.to;
    else if (Array.isArray(at)) at.splice(key as number, 1);
    else delete at[key];
  }
  return out;
}

/* ---------- whole cases ---------- */

const LABELS = ['transactionId', 'id', 'name'];
const labelAttr = (el: Element) => LABELS.find((a) => el.getAttribute(a));

/** A file with one case, written by hand. */
export const newCaseXml = (name: string, values: Values): string => `${ownCase(name, values)}\n`;

export function renameCase(xml: string, index: number, name: string): string {
  const doc = open(xml);
  const el = doc.records[index];
  return setAttr(doc, el, labelAttr(el) ?? 'name', name);
}

/** A copy of a case after it, under a name of its own; its index is one more. */
export function duplicateCase(xml: string, index: number, name: string): string {
  const doc = open(xml);
  const el = doc.records[index];
  const p = doc.at(el);
  const text = xml.slice(p.start, p.end);
  if (el === doc.root) {
    // One record is the whole file: two need something around them.
    const indented = `  ${text.replace(/\n/g, '\n  ')}`;
    return renameCase(`${xml.slice(0, p.start)}<cases>\n${indented}\n${indented}\n</cases>${xml.slice(p.end)}`, 1, name);
  }
  const gap = /\s*$/.exec(xml.slice(0, p.start))![0];
  return renameCase(splice(xml, p.end, p.end, gap + text), index + 1, name);
}

export function removeCase(xml: string, index: number): string {
  const doc = open(xml);
  if (doc.records.length < 2) return xml;
  return removeEl(doc, doc.records[index]);
}

/** A name no case has: "Case 2", "Gold (2)"… */
export function freeCaseName(cases: Pick<DataCase, 'label'>[], base = 'Case'): string {
  const taken = new Set(cases.map((c) => c.label));
  if (base !== 'Case' && !taken.has(base)) return base;
  for (let n = cases.length + (base === 'Case' ? 1 : 0) || 1; ; n++) {
    const name = `${base} ${Math.max(n, base === 'Case' ? 1 : 2)}`;
    if (!taken.has(name)) return name;
  }
}
