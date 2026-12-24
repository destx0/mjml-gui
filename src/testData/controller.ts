/**
 * Test data, the same in a project and in Studio: cases (from an XML file or
 * written by hand), the values worked out from them, what the email still
 * misses and which of its branches no case reaches. Where it is kept is the
 * host's: a project has it beside the email, Studio in the XML file itself.
 */
import { Branch, Skeleton, branchLabel, coverage, dataFor, skeleton } from '../templating/coverage';
import { missingPaths, usedPathSet } from '../templating/dataTree';
import type { TemplateLanguage } from '../templating/types';
import { scaffoldData } from '../templating/velocity';
import { ownValues } from './samples';
import { CaseRow, caseRows, derivedNames, derivedValues, suggestDerived } from './dataSet';
import { TestDataState } from './state.svelte';

export type Values = Record<string, unknown>;

export interface TestCase {
  name: string;
  /** More about it, for its tooltip. */
  title?: string;
  values: Values;
}

export interface TestData {
  /** Changes when another email's data is shown. */
  key: string;
  cases: TestCase[];
  active: number;
  derived: string;
  /** The XML file the cases came from; '' when written by hand. */
  source: string;
  /** Why there are no cases, when that needs saying (the XML can't be read). */
  problem?: string;
}

export interface TestDataHost {
  language: TemplateLanguage;
  /** Null: nothing is open. */
  read: () => TestData | null;
  /** The email's source: what it reads. */
  template: () => string;
  /** The email as sent, its Velocity in it: what its branches are counted in (default: the source). */
  output?: () => string;
  pick: (index: number) => void;
  /** A new case, shown at once; `values` null: a copy of the one on screen. */
  add: (name: string, values: Values | null) => void;
  /** Several at once ("Cover"). */
  addAll: (cases: { name: string; values: Values }[]) => void;
  rename: (index: number, name: string) => void;
  remove: (index: number) => void;
  /** This case's values changed. */
  setValues: (now: Values) => void;
  setDerived: (text: string) => void;
  /** Throws when it isn't XML. */
  importXml: (text: string, name: string) => void;
  /** Downloads a case (`null`: every one, in a zip) as .eml. */
  exportEml: (index: number | null) => Promise<void>;
  /** Shown instead of the panel's own field for the derived values. */
  editDerived?: () => void;
  /** Open the XML file itself. */
  editXml?: () => void;
  /** Takes the test data away. */
  clear?: () => void;
  /** Every value is text (an XML file from elsewhere). */
  textOnly?: () => boolean;
}

/** Cases added at once, at most. */
const COVER_MAX = 8;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).split('\n')[0];

/** A name no case has: "Case 2", "Gold (copy)" → "Gold 2"… */
function freeName(cases: { name: string }[], base: string): string {
  const taken = new Set(cases.map((c) => c.name));
  if (!taken.has(base)) return base;
  const stem = base.replace(/ \d+$/, '');
  for (let n = 2; ; n++) if (!taken.has(`${stem} ${n}`)) return `${stem} ${n}`;
}

/** A language that runs the derived values before each render, as the email gets them. */
function withDerived(lang: TemplateLanguage, derived: string): TemplateLanguage {
  if (!derived.trim()) return lang;
  return {
    ...lang,
    render(html, data) {
      try {
        return lang.render(html, { ...data, ...derivedValues(derived, data) });
      } catch {
        return lang.render(html, data);
      }
    },
  };
}

/** Branches decided by a derived value depend on what that is worked out from. */
function throughDerived(lang: TemplateLanguage, skel: Skeleton, derived: string): Skeleton {
  if (!derived.trim()) return skel;
  const lineOf = new Map<string, string>();
  derived.split('\n').forEach((line) => derivedNames(line).forEach((n) => lineOf.set(n, line.replace(/##.*/, ''))));
  const more = (deps: string[]) => {
    const lines = new Set<string>();
    const add = (text: string) => lang.variables(text).forEach((v) => {
      const line = lineOf.get(v.split('.')[0]);
      if (!line || lines.has(line)) return;
      lines.add(line);
      add(line);
    });
    deps.forEach(add);
    return [...deps, ...lines];
  };
  return { ...skel, branches: skel.branches.map((b) => ({ ...b, deps: more(b.deps) })) };
}

export function createTestData(host: TestDataHost) {
  const state = new TestDataState();
  const lang = host.language;
  let data: TestData | null = null;
  let shownKey = '';

  let readFrom: string | null = null;
  let vars: string[] = [];
  /** What the email reads (kept until its text changes). */
  const variables = (): string[] => {
    const text = host.template();
    if (text !== readFrom) {
      readFrom = text;
      vars = lang.variables(text);
      state.usage++;
    }
    return vars;
  };
  const used = () => {
    const names = variables();
    // What the derived values are worked out from counts as well.
    return usedPathSet(names.concat(lang.variables(state.derived)));
  };

  /** `values` with a sample for each variable they lack. An XML's cases stay as they are: what they lack is worth knowing. */
  const fill = (values: Values): Values => {
    const { source, derived } = host.read() ?? { source: '', derived: '' };
    if (source) return values;
    const given = new Set(derivedNames(derived));
    return scaffoldData(missingPaths(variables().filter((v) => !given.has(v.split(/[.[]/)[0])), values), values);
  };

  const say = (text: string, error = false) => (state.message = text ? { text, error } : null);

  /** Everything the panel shows, from what the host has now. */
  function refresh() {
    data = host.read();
    state.empty = !data;
    if (!data) return;
    const { cases, active, derived, source } = data;
    const now = cases[active];
    state.cases = cases;
    state.active = active;
    state.source = source;
    state.problem = data.problem ?? '';
    state.derived = derived;
    state.guesses = (derived.match(/## (guess|unknown)/g) || []).length;
    let rows: CaseRow[] = [];
    let error = '';
    if (now && derived.trim()) {
      try {
        rows = caseRows({ label: now.name, title: '', values: now.values }, derived).filter((r) => r.from === 'derived');
      } catch (err) {
        error = errorText(err);
      }
    }
    state.rows = rows;
    state.derivedError = error;
    state.values = now?.values ?? {};
    state.filled = fill(state.values);
    const key = `${data.key}\u0000${now?.name}`;
    if (key !== shownKey) {
      shownKey = key;
      state.shown++;
      state.message = null;
    }
    const given = new Set(derivedNames(derived));
    state.missing = now && source ? missingPaths(variables().filter((v) => !given.has(v.split(/[.[]/)[0])), now.values) : [];
  }

  /* ---------------- branches ---------------- */
  let missed: Branch[] = [];
  const output = () => host.output?.() ?? host.template();

  function countBranches() {
    if (!data?.cases.length) return (state.cover = null);
    const html = output();
    if (!html) return (state.cover = null);
    const found = coverage(withDerived(lang, data.derived), html, data.cases.map((c) => ({ name: c.name, data: fill(c.values) })));
    missed = found.missed;
    state.cover = found.branches.length ? { total: found.branches.length, missed: missed.map((b) => b.text) } : null;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const countSoon = (ms = 400) => {
    clearTimeout(timer);
    timer = setTimeout(countBranches, ms);
  };

  /** Adds cases that reach the branches none does. */
  function cover() {
    if (!data || !missed.length || state.busy) return;
    state.busy = 'cover';
    say('');
    // Let the button say so first: this is a few hundred small renders.
    setTimeout(() => {
      try {
        const run = withDerived(lang, data!.derived);
        const html = output();
        const skel = throughDerived(lang, skeleton(lang, html), data!.derived);
        const bases = data!.cases.map((c) => fill(c.values) as Record<string, any>);
        const reached = new Set<number>();
        const added: { name: string; values: Values }[] = [];
        const never: string[] = [];
        for (const { index } of missed) {
          if (reached.has(index) || added.length >= COVER_MAX) continue;
          const branch = skel.branches[index];
          const values = dataFor(run, skel, branch, bases);
          if (!values) {
            never.push(branch.text);
            continue;
          }
          added.push({ name: freeName([...data!.cases, ...added], branchLabel(lang, branch).slice(0, 24)), values });
          coverage(run, html, [{ name: '', data: values }]).hits.forEach((_, i) => reached.add(i));
        }
        if (added.length) host.addAll(added.map((c) => ({ ...c, values: ownValues(c.values, {}, fill({})) })));
        refresh();
        countBranches();
        if (never.length) {
          say(`${added.length ? `Added ${plural(added.length, 'case')}. ` : ''}No value reaches ${plural(never.length, 'branch', 'branches')}: ${never.slice(0, 3).join(', ')}${never.length > 3 ? '…' : ''}`, true);
        } else if (added.length) say(`Added ${plural(added.length, 'case')}`);
      } catch (err) {
        say(errorText(err), true);
      } finally {
        state.busy = '';
      }
    }, 30);
  }

  const done = () => {
    refresh();
    countSoon();
  };

  const actions = {
    pick(index: number) {
      if (!data || index === data.active || !data.cases[index]) return;
      host.pick(index);
      refresh();
    },
    step(by: 1 | -1) {
      if (data && data.cases.length > 1) actions.pick((data.active + by + data.cases.length) % data.cases.length);
    },
    add() {
      if (!data) return;
      const now = data.cases[data.active];
      host.add(freeName(data.cases, now && !data.source ? now.name : `Case ${data.cases.length + 1}`), now ? null : scaffoldData(variables()));
      done();
    },
    rename(index: number, name: string) {
      const to = name.trim();
      if (!data || !to || to === data.cases[index]?.name) return;
      if (data.cases.some((c) => c.name === to)) return void say(`There is a case “${to}” already`, true);
      host.rename(index, to);
      done();
    },
    remove(index: number) {
      if (!data || data.cases.length < 2) return;
      host.remove(index);
      done();
    },
    /** `now` may have samples in it: only what isn't one is kept. */
    setValues(now: Values) {
      if (data) host.setValues(ownValues(now, state.values, state.filled));
      done();
    },
    setDerived(text: string) {
      host.setDerived(text);
      done();
    },
    importXml(text: string, name: string) {
      try {
        host.importXml(text, name);
      } catch (err) {
        return void say(errorText(err), true);
      }
      refresh();
      // Values the XML doesn't have are worked out in Java: a first guess at how.
      if (data && state.missing.length && !data.derived.trim()) actions.fill();
      done();
      data && say(`${plural(data.cases.length, 'case')} from ${name}`);
    },
    async importFile(file: File) {
      actions.importXml(await file.text(), file.name);
    },
    /** Drafts a line that works out each variable the XML doesn't have. */
    fill() {
      if (!data || !state.missing.length) return;
      const names = Array.from(new Set(state.missing.map((v) => v.split(/[.[]/)[0])));
      const set = { name: data.source, record: '', cases: data.cases.map((c) => ({ label: c.name, title: '', values: c.values })) };
      const lines = suggestDerived(names, host.template(), set);
      host.setDerived(data.derived.trim() ? `${data.derived.replace(/\s+$/, '')}\n${lines}` : lines);
      done();
    },
    cover,
    async exportEml(index: number | null) {
      if (state.busy) return;
      state.busy = 'eml';
      try {
        await host.exportEml(index);
      } catch (err) {
        say(`Couldn’t export: ${errorText(err)}`, true);
      } finally {
        state.busy = '';
      }
    },
  };

  return {
    state,
    host,
    actions,
    used,
    fill,
    say,
    refresh,
    /** The email or its data changed: count again, a moment later. */
    changed: () => done(),
    dispose: () => clearTimeout(timer),
  };
}

export type TestDataController = ReturnType<typeof createTestData>;
