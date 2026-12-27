/**
 * Named sample-data scenarios ("Gold member", "No first name"…) for
 * "Preview with data", so every branch of an email can be checked by
 * switching, not by rewriting the JSON each time.
 *
 * Stored in the same text as before: a plain JSON object is one "Default"
 * scenario (older files keep working, and an email with one scenario still
 * saves as a plain object). Several, or one with a name of its own, are saved as
 * `{ "$scenarios": { name: data, … }, "$active": name }`. JavaScript puts keys
 * like "2025" first in an object: `$order` has the names then, as they are listed.
 *
 * Cases read from an XML file are scenarios too: `$xml` says which file and
 * which ones. `$derived` holds Velocity `#set` lines that run before the
 * email for every scenario (values the Java side works out).
 */
import { derivedValues, parseDataXml } from '../testData/dataSet';

export type ScenarioData = Record<string, any>;

export interface Scenarios {
  /** Names in order, data by name. */
  list: { name: string; data: ScenarioData }[];
  active: string;
  /** `#set` lines run first, for every scenario. */
  derived?: string;
  /** The XML file some came from, and their names. */
  xml?: { name: string; cases: string[] };
}

export const DEFAULT_SCENARIO = 'Default';

const isObject = (v: unknown): v is ScenarioData => !!v && typeof v === 'object' && !Array.isArray(v);

/** Reads stored text; `null` when it isn't usable JSON (caller scaffolds). */
export function parseScenarios(text: string | null | undefined): Scenarios | null {
  if (!text || !text.trim()) return null;
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(json)) return null;
  if (isObject(json.$scenarios)) {
    const list = Object.entries(json.$scenarios)
      .filter(([, data]) => isObject(data))
      .map(([name, data]) => ({ name, data: data as ScenarioData }));
    if (!list.length) return null;
    if (Array.isArray(json.$order)) {
      const order: unknown[] = json.$order;
      const at = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length);
      list.sort((a, b) => at(a.name) - at(b.name));
    }
    const active = list.some((s) => s.name === json.$active) ? String(json.$active) : list[0].name;
    const out: Scenarios = { list, active };
    if (typeof json.$derived === 'string' && json.$derived.trim()) out.derived = json.$derived;
    if (isObject(json.$xml) && typeof json.$xml.name === 'string' && Array.isArray(json.$xml.cases)) {
      const cases = json.$xml.cases.filter((n: unknown) => list.some((s) => s.name === n));
      if (cases.length) out.xml = { name: json.$xml.name, cases };
    }
    return out;
  }
  return { list: [{ name: DEFAULT_SCENARIO, data: json }], active: DEFAULT_SCENARIO };
}

export function serializeScenarios(s: Scenarios): string {
  if (s.list.length === 1 && s.list[0].name === DEFAULT_SCENARIO && !s.derived && !s.xml) return JSON.stringify(s.list[0].data, null, 2);
  // fromEntries: a scenario named "__proto__" stays a plain key.
  const $scenarios = Object.fromEntries(s.list.map(({ name, data }) => [name, data]));
  const names = s.list.map((x) => x.name);
  const $order = Object.keys($scenarios).some((name, i) => name !== names[i]) ? { $order: names } : {};
  return JSON.stringify({ $active: s.active, ...$order, ...(s.xml ? { $xml: s.xml } : {}), ...(s.derived ? { $derived: s.derived } : {}), $scenarios }, null, 2);
}

/** The active scenario's own values, as edited. */
export const ownData = (s: Scenarios): ScenarioData => s.list.find((x) => x.name === s.active)?.data || {};

/** What the email gets for a scenario: its values, and the derived ones over them (left out when they don't run). */
export function withDerived(s: Scenarios, data: ScenarioData): ScenarioData {
  if (!s.derived) return data;
  try {
    return { ...data, ...derivedValues(s.derived, data) };
  } catch {
    return data;
  }
}

/** What the email gets for the active scenario. */
export const activeData = (s: Scenarios): ScenarioData => withDerived(s, ownData(s));

/** The cases of an XML file as scenarios, in place of those an earlier file gave. Yours stay, unless `blank` says the only one is a stand-in. */
export function importXml(s: Scenarios, text: string, name: string, blank = false): Scenarios {
  const set = parseDataXml(text, name);
  if (!set.cases.length) throw new Error('No cases: the XML has no records');
  const was = new Set(s.xml?.cases);
  const own = blank && !s.xml ? [] : s.list.filter((x) => !was.has(x.name));
  const next: Scenarios = { ...s, list: [...own], active: '' };
  const cases = set.cases.map((c) => {
    const label = uniqueName(next, c.label);
    next.list.push({ name: label, data: c.values });
    return label;
  });
  return { ...next, active: cases.includes(s.active) ? s.active : cases[0], xml: { name, cases } };
}

/** A name not taken yet: "Scenario 2", "Gold member 2"… */
export function uniqueName(s: Scenarios, base = 'Scenario'): string {
  const taken = new Set(s.list.map((x) => x.name));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/** Copies the active scenario under a new name and makes it active. */
export function addScenario(s: Scenarios, name = uniqueName(s)): Scenarios {
  const data = JSON.parse(JSON.stringify(ownData(s)));
  const at = s.list.findIndex((x) => x.name === s.active) + 1;
  const list = s.list.slice();
  list.splice(at || list.length, 0, { name, data });
  return { ...s, list, active: name };
}

export function renameScenario(s: Scenarios, from: string, to: string): Scenarios {
  const name = to.trim();
  if (!name || name === from || s.list.some((x) => x.name === name)) return s;
  return {
    ...s,
    list: s.list.map((x) => (x.name === from ? { ...x, name } : x)),
    active: s.active === from ? name : s.active,
    ...(s.xml ? { xml: { ...s.xml, cases: s.xml.cases.map((c) => (c === from ? name : c)) } } : {}),
  };
}

export function removeScenario(s: Scenarios, name: string): Scenarios {
  if (s.list.length < 2) return s;
  const at = s.list.findIndex((x) => x.name === name);
  if (at < 0) return s;
  const list = s.list.filter((x) => x.name !== name);
  const active = s.active === name ? list[Math.max(0, at - 1)].name : s.active;
  const cases = s.xml?.cases.filter((c) => c !== name);
  const { xml, ...rest } = s;
  return { ...rest, list, active, ...(xml && cases?.length ? { xml: { ...xml, cases } } : {}) };
}

export function setScenarioData(s: Scenarios, data: ScenarioData): Scenarios {
  return { ...s, list: s.list.map((x) => (x.name === s.active ? { ...x, data } : x)) };
}
