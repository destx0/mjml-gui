/**
 * Test data from XML, for Studio and for projects: an XML data file (a print/email job such as
 * `<job><dataSet><letter …>…</letter>×22</dataSet></job>`) becomes one case
 * per repeated record, and each case renders the open Velocity template as a
 * mock email.
 *
 * A case's values are what the Java side would put in the Velocity context:
 * every leaf element by its tag name (`$fundVal`, `$memIRD`), the record's
 * attributes (`$transactionId`), and containers as objects
 * (`$recipient.address.postCode`). The first one in document order wins, then
 * values from the job around the records (`$channel`). Key/value entries
 * (`<adhocData><value>20000</value><key>ditm_FVR</key></adhocData>`) are a
 * Java map: each is a value by its key (`$ditm_FVR`), and their tag is the
 * map (`$adhocData.get("ditm_FVR")`, also for keys with a dot).
 *
 * Values the template reads that the XML doesn't hold (flags and amounts the
 * Java code works out) come from "derived values": Velocity `#set` lines run
 * before the template for every case. `suggestDerived` drafts them.
 */
import type { IncludeFiles } from '../templating/includes';
import { flagOf, runSets, velocity } from '../templating/velocity';

export { MATH_TOOL, NUMBER_TOOL } from '../templating/velocityTools';

export interface DataCase {
  /** transactionId, id or name attribute; else "letter 3". */
  label: string;
  /** A few attributes, for the tooltip. */
  title: string;
  values: Record<string, unknown>;
}

export interface DataSet {
  /** File name. */
  name: string;
  /** The record element's tag ("letter"). */
  record: string;
  cases: DataCase[];
  /** Written by hand here (`ownValue`), not a file from elsewhere. */
  own?: boolean;
}

export const elementKids = (el: Element) => Array.from(el.children);
export const isLeaf = (el: Element) => el.children.length === 0;
const textOf = (el: Element) => (el.textContent || '').trim();
const BAD_KEY = /^(__proto__|constructor|prototype)$/;

/** `[key, value]` of a map entry: exactly a `<key>` and a `<value>` leaf. */
export function pairOf(el: Element): [string, string] | null {
  const kids = elementKids(el);
  if (kids.length !== 2 || !kids.every(isLeaf)) return null;
  const k = kids.find((c) => c.tagName.toLowerCase() === 'key');
  const v = kids.find((c) => c.tagName.toLowerCase() === 'value');
  return k && v ? [textOf(k), textOf(v)] : null;
}

/** Puts an entry in the map at `into[tag]` (later keys win, like `Map.put`). */
function putEntry(into: Record<string, unknown>, tag: string, [k, v]: [string, string]) {
  if (BAD_KEY.test(tag) || !k || BAD_KEY.test(k)) return;
  const map = into[tag];
  if (map === undefined) into[tag] = { [k]: v };
  else if (map && typeof map === 'object' && !Array.isArray(map)) (map as Record<string, unknown>)[k] = v;
}

/* ---------- cases written by hand ---------- */

/** `<case name="Gold">` and nothing else on it: written by xmlEdit.ts, its values as they are (no flattening). */
export const isOwnCase = (el: Element) => el.tagName === 'case' && el.attributes.length === 1 && el.hasAttribute('name');

/** The value `xmlEdit.ownXml` wrote: text, or what its `type` says; elements in it are its keys (or a list's items). */
export function ownValue(el: Element): unknown {
  const type = el.getAttribute('type');
  const text = el.textContent || '';
  if (type === 'number') return Number(text) || 0;
  if (type === 'boolean') return text.trim() === 'true';
  if (type === 'null') return null;
  if (type === 'list') return elementKids(el).map(ownValue);
  if (type !== 'object' && isLeaf(el)) return text;
  const out: Record<string, unknown> = {};
  elementKids(el).forEach((c) => {
    const key = (c.tagName === 'entry' && c.getAttribute('key')) || c.tagName;
    if (!BAD_KEY.test(key)) out[key] = ownValue(c);
  });
  return out;
}

/** Tags repeated under one parent at the shallowest depth: the records. */
function findRecords(root: Element): Element[] {
  // Written here: it says itself what a case is, whatever repeats in one.
  if (isOwnCase(root)) return [root];
  if (root.tagName === 'cases' && root.children.length && elementKids(root).every(isOwnCase)) return elementKids(root);
  let level: Element[] = [root];
  while (level.length) {
    let best: Element[] = [];
    for (const el of level) {
      const groups = new Map<string, Element[]>();
      elementKids(el).forEach((c) => {
        // Map entries are values, not records (a job with one letter).
        if (isLeaf(c) || pairOf(c)) return;
        const g = groups.get(c.tagName) || [];
        g.push(c);
        groups.set(c.tagName, g);
      });
      groups.forEach((g) => g.length >= 2 && g.length > best.length && (best = g));
    }
    if (best.length) return best;
    level = level.flatMap(elementKids);
  }
  return [root];
}

/** A container as a plain object: leaves are strings, repeated tags arrays. */
function toObject(el: Element): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Array.from(el.attributes).forEach((a) => !BAD_KEY.test(a.name) && (out[a.name] = a.value));
  const repeated = new Set<string>();
  elementKids(el).forEach((c) => {
    const tag = c.tagName;
    if (BAD_KEY.test(tag)) return;
    const pair = pairOf(c);
    if (pair) return putEntry(out, tag, pair);
    const v = isLeaf(c) ? textOf(c) : toObject(c);
    if (repeated.has(tag)) (out[tag] as unknown[]).push(v);
    else if (tag in out) {
      out[tag] = [out[tag], v];
      repeated.add(tag);
    } else out[tag] = v;
  });
  return out;
}

/**
 * Leaves first (document order, first wins), then map entries by key, then
 * containers by name; the entries of one tag together as its map.
 */
function flatten(el: Element, into: Record<string, unknown>) {
  const all = Array.from(el.getElementsByTagName('*'));
  const pairs = new Map<Element, [string, string]>();
  all.forEach((c) => {
    const p = pairOf(c);
    if (p) pairs.set(c, p);
  });
  const free = (c: Element) => !BAD_KEY.test(c.tagName) && !(c.tagName in into);
  all.forEach((c) => isLeaf(c) && !pairs.has(c.parentElement!) && free(c) && (into[c.tagName] = textOf(c)));
  pairs.forEach(([k, v]) => k && !BAD_KEY.test(k) && !(k in into) && (into[k] = v));
  const maps: Record<string, unknown> = {};
  pairs.forEach((p, c) => free(c) && putEntry(maps, c.tagName, p));
  Object.assign(into, maps);
  all.forEach((c) => !isLeaf(c) && !pairs.has(c) && free(c) && (into[c.tagName] = toObject(c)));
}

/** The XML's document and its records; throws with a readable message when it isn't XML. */
export function readRecords(text: string): { root: Element; records: Element[] } {
  // Copied from a browser's XML view: drop the "This XML file does not appear…" line.
  const start = text.indexOf('<');
  // CDATA as escaped text: the same values, and every DOMParser reads it.
  const src = (start > 0 ? text.slice(start) : text).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  );
  const doc = new DOMParser().parseFromString(src, 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err || !doc.documentElement) throw new Error(`Not valid XML: ${(err?.textContent || '').split('\n').find((l) => l.trim()) || 'unreadable'}`);
  return { root: doc.documentElement, records: findRecords(doc.documentElement) };
}

/** Parses XML text; throws with a readable message when it isn't XML. */
export function parseDataXml(text: string, name: string): DataSet {
  const { root, records } = readRecords(text);
  // Values of the job around the records (not inside any record).
  const outer: Record<string, unknown> = {};
  if (records[0] !== root) {
    const inRecord = (el: Element) => records.some((r) => r === el || r.contains(el));
    Array.from(root.attributes).forEach((a) => (outer[a.name] = a.value));
    Array.from(root.getElementsByTagName('*')).forEach((c) => {
      if (inRecord(c) || BAD_KEY.test(c.tagName) || c.tagName in outer) return;
      if (isLeaf(c) && !(c.parentElement && pairOf(c.parentElement))) outer[c.tagName] = textOf(c);
    });
  }
  if (records.every(isOwnCase)) {
    const cases = records.map((r) => ({ label: r.getAttribute('name')!, title: '', values: r.children.length ? (ownValue(r) as Record<string, unknown>) : {} }));
    return { name, record: 'case', cases, own: true };
  }
  const cases = records.map((r, i) => {
    const values: Record<string, unknown> = {};
    const attrs = Array.from(r.attributes).filter((a) => !BAD_KEY.test(a.name));
    attrs.forEach((a) => (values[a.name] = a.value));
    flatten(r, values);
    Object.entries(outer).forEach(([k, v]) => !(k in values) && (values[k] = v));
    const id = r.getAttribute('transactionId') || r.getAttribute('id') || r.getAttribute('name');
    return {
      label: id || `${r.tagName} ${i + 1}`,
      title: attrs.map((a) => `${a.name}: ${a.value}`).join('\n') || `${r.tagName} ${i + 1}`,
      values,
    };
  });
  return { name, record: records[0].tagName, cases };
}

/* ---------- render ---------- */

/** Names the derived values set (`#set($name = …)`). */
export function derivedNames(prelude: string): Set<string> {
  return new Set(Array.from(prelude.matchAll(/#\{?set\}?\s*\(\s*\$!?\{?([a-zA-Z_]\w*)/g)).map((m) => m[1]));
}

/** Top-level names the template reads that no case and no derived value gives. */
export function missingNames(template: string, set: DataSet, prelude: string): string[] {
  const have = new Set<string>();
  set.cases.forEach((c) => Object.keys(c.values).forEach((k) => have.add(k)));
  derivedNames(prelude).forEach((k) => have.add(k));
  const heads = new Set(velocity.variables(template).map((p) => p.split(/[.[]/)[0]));
  return Array.from(heads).filter((n) => n && !have.has(n)).sort(natural);
}

const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** What the derived values come out as for a case; throws when they don't run. */
export function derivedValues(prelude: string, values: Record<string, unknown>): Record<string, unknown> {
  if (!prelude.trim()) return {};
  const ctx = runSets(prelude, values);
  return Object.fromEntries(Array.from(derivedNames(prelude), (name) => [name, ctx[name]]));
}

/** The template rendered with one case's values (derived values first); `files`: what its `#parse` and `#include` bring in. */
export function renderCase(template: string, c: DataCase, prelude: string, files?: IncludeFiles): string {
  const src = prelude.trim() ? `${prelude.replace(/\s+$/, '')}\n${template}` : template;
  // The #set lines leave blank lines above the doctype.
  return velocity.render(src, c.values, files).replace(/^\s+/, '');
}

/* ---------- one case's data, as a table ---------- */

export interface CaseRow {
  /** `$name`. */
  name: string;
  /** As text: a group is "12 values: street, postTown, …". */
  value: string;
  /** The whole value, for the tooltip (a group as JSON). */
  full: string;
  from: 'derived' | 'xml';
  /** How `== "true"` reads it: true/false for flag words (true, Yes, FALSE…) and booleans. */
  flag?: boolean;
  /** A group of values (a container or a key/value map). */
  group?: boolean;
  /** Derived over a value the XML has too. */
  overrides?: boolean;
}

const asText = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/**
 * Every `$name` one case gives the template: the derived values first, as
 * they come out for this case, then the XML's in document order. Throws when
 * the derived values don't run.
 */
export function caseRows(c: DataCase, prelude: string): CaseRow[] {
  const row = (name: string, v: unknown, from: CaseRow['from']): CaseRow => {
    if (v && typeof v === 'object') {
      const keys = Object.keys(v as object);
      const preview = keys.slice(0, 4).join(', ') + (keys.length > 4 ? ', …' : '');
      return { name, value: `${keys.length} value${keys.length === 1 ? '' : 's'}${keys.length ? `: ${preview}` : ''}`, full: JSON.stringify(v, null, 2), from, group: true };
    }
    const text = asText(v);
    return { name, value: text, full: text, from, flag: flagOf(v) };
  };
  const derived: CaseRow[] = [];
  Object.entries(derivedValues(prelude, c.values)).forEach(([name, v]) => {
    const r = row(name, v, 'derived');
    if (name in c.values) r.overrides = true;
    derived.push(r);
  });
  const taken = new Set(derived.map((r) => r.name));
  return [...derived, ...Object.entries(c.values).filter(([k]) => !taken.has(k)).map(([k, v]) => row(k, v, 'xml'))];
}

/* ---------- suggestions ---------- */

/** "fundVl" ~ "fundVal", "potVal" ~ "PotValue": same consonants. */
const skeleton = (s: string) => s.toLowerCase().replace(/[aeiou_]/g, '');

function findKey(base: string, keys: string[]): string | null {
  const lower = base.toLowerCase();
  // Of several alike (fundVal, fundValue), the closest in length.
  const closest = (list: string[]) => list.sort((a, b) => Math.abs(a.length - base.length) - Math.abs(b.length - base.length))[0];
  return (
    keys.find((k) => k === base) ||
    keys.find((k) => k.toLowerCase() === lower) ||
    closest(keys.filter((k) => skeleton(k) === skeleton(base))) ||
    closest(keys.filter((k) => skeleton(k).startsWith(skeleton(base)) && skeleton(base).length >= 4)) ||
    null
  );
}

/**
 * One `#set` line per missing name, guessed from its name and the template:
 * `fundVal25per` → 25% of fundVal, `potValLs5k` → PotValue under 5000,
 * `isFundVlZero` → fundVal is 0, `addresseeFirstName` → firstName,
 * `memAgeLs104n6` → memAge under 104 years 6 months. Anything else compared
 * as a flag starts "false"; the rest "".
 */
export function suggestDerived(names: string[], template: string, set: DataSet): string {
  const keys = Array.from(new Set(set.cases.flatMap((c) => Object.keys(c.values).filter((k) => typeof c.values[k] === 'string'))));
  const lines = names.map((name) => {
    let m: RegExpExecArray | null;
    let key: string | null;
    if ((m = /^(.+?)(\d+)per(?:cent)?$/i.exec(name)) && (key = findKey(m[1], keys))) {
      return `#set($${name} = $math.roundTo(2, $math.mul($${key}, ${Number(m[2]) / 100}))) ## guess: ${m[2]}% of ${key}`;
    }
    if ((m = /^(.+?)(?:Ls|LessThan|Lt)(\d+)(k|n(\d+))?$/.exec(name)) && (key = findKey(m[1], keys))) {
      const n = Number(m[2]) * (m[3] === 'k' ? 1000 : 1) + (m[4] ? Number(m[4]) / 12 : 0);
      const limit = Number(n.toFixed(4));
      return `#set($${name} = $math.toNumber($${key}) < ${limit}) ## guess: ${key} under ${m[4] ? `${m[2]} years ${m[4]} months` : limit}`;
    }
    if ((m = /^(.+?)(?:Gr|GreaterThan|Gt)(\d+)(k)?$/.exec(name)) && (key = findKey(m[1], keys))) {
      const limit = Number(m[2]) * (m[3] ? 1000 : 1);
      return `#set($${name} = $math.toNumber($${key}) > ${limit}) ## guess: ${key} over ${limit}`;
    }
    if ((m = /^(?:is|if)(.+?)Zero$/i.exec(name)) && (key = findKey(m[1][0].toLowerCase() + m[1].slice(1), keys))) {
      return `#set($${name} = $math.toNumber($${key}) == 0) ## guess: ${key} is 0`;
    }
    // addresseeFirstName → firstName: the longest key it ends with.
    const tail = keys.filter((k) => k.length >= 5 && name.toLowerCase().endsWith(k.toLowerCase()) && name !== k).sort((a, b) => b.length - a.length)[0];
    if (tail) return `#set($${name} = $${tail}) ## guess: same as ${tail}`;
    // `#if($isGold)` on its own: any text is true to Velocity, "false" too.
    const alone = new RegExp(`(?:#\\{?(?:else)?if\\}?\\s*\\(|&&|\\|\\||!)\\s*\\$!?\\{?${name}\\}?\\s*(?:\\)|&&|\\|\\|)`).test(template);
    if (alone) return `#set($${name} = false) ## unknown: set the rule`;
    const flag = new RegExp(`\\$!?\\{?${name}\\}?\\.(?:equalsIgnoreCase|equals)\\(\\s*["'](?:true|false)["']`, 'i').test(template) || /^(is|if|has|cond|show)/i.test(name);
    return flag ? `#set($${name} = "false") ## unknown: set the rule` : `#set($${name} = "") ## unknown: set the value`;
  });
  return lines.join('\n');
}
