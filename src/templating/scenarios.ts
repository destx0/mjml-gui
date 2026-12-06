/**
 * Named sample-data scenarios ("Gold member", "No first name"…) for
 * "Preview with data", so every branch of an email can be checked by
 * switching, not by rewriting the JSON each time.
 *
 * Stored in the same text as before: a plain JSON object is one "Default"
 * scenario (older files keep working, and an email with one scenario still
 * saves as a plain object). Several are saved as
 * `{ "$scenarios": { name: data, … }, "$active": name }`.
 */
export type ScenarioData = Record<string, any>;

export interface Scenarios {
  /** Names in order, data by name. */
  list: { name: string; data: ScenarioData }[];
  active: string;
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
    const active = list.some((s) => s.name === json.$active) ? String(json.$active) : list[0].name;
    return { list, active };
  }
  return { list: [{ name: DEFAULT_SCENARIO, data: json }], active: DEFAULT_SCENARIO };
}

export function serializeScenarios(s: Scenarios): string {
  if (s.list.length === 1) return JSON.stringify(s.list[0].data, null, 2);
  // fromEntries: a scenario named "__proto__" stays a plain key.
  const $scenarios = Object.fromEntries(s.list.map(({ name, data }) => [name, data]));
  return JSON.stringify({ $active: s.active, $scenarios }, null, 2);
}

export const activeData = (s: Scenarios): ScenarioData => s.list.find((x) => x.name === s.active)?.data || {};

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
  const data = JSON.parse(JSON.stringify(activeData(s)));
  const at = s.list.findIndex((x) => x.name === s.active) + 1;
  const list = s.list.slice();
  list.splice(at || list.length, 0, { name, data });
  return { list, active: name };
}

export function renameScenario(s: Scenarios, from: string, to: string): Scenarios {
  const name = to.trim();
  if (!name || name === from || s.list.some((x) => x.name === name)) return s;
  return {
    list: s.list.map((x) => (x.name === from ? { ...x, name } : x)),
    active: s.active === from ? name : s.active,
  };
}

export function removeScenario(s: Scenarios, name: string): Scenarios {
  if (s.list.length < 2) return s;
  const at = s.list.findIndex((x) => x.name === name);
  if (at < 0) return s;
  const list = s.list.filter((x) => x.name !== name);
  const active = s.active === name ? list[Math.max(0, at - 1)].name : s.active;
  return { list, active };
}

export function setScenarioData(s: Scenarios, data: ScenarioData): Scenarios {
  return { ...s, list: s.list.map((x) => (x.name === s.active ? { ...x, data } : x)) };
}
