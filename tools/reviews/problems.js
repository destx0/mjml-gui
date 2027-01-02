'use strict';

/**
 * From what was measured on every screen (template × test case × inbox) to the
 * few things a person decides on: one problem, however many screens have it;
 * after an edit, whether it is gone from all of them, and what else changed.
 *
 * A place is `[template, case, inbox, number, line, detail]`.
 */
const T = 0, C = 1, B = 2, N = 3, LINE = 4, D = 5;
const OPEN = ['new', 'queued', 'sent', 'working', 'check'];
const screenOf = (a) => `${a[T]}|${a[C]}|${a[B]}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const MOST_CHANGES = 150;

/** Is this place one the decision is about? */
function inScope(p, a) {
  if (p.scope === 'template') return a[T] === p.from?.t;
  if (p.scope === 'case') return a[T] === p.from?.t && a[C] === p.from?.c;
  return true;
}

const fineKey = (key, name) => `${key}|${name || ''}`;

/** Every problem in these measurements, by key: what mahMail finds, and where the agent's findings are (still) true. */
function collect(rv, units, fine) {
  const out = new Map();
  const add = (key, about, place, detail, name) => {
    let p = out.get(key);
    if (!p) out.set(key, (p = { ...about, key, at: [], details: [], names: [] }));
    let d = p.details.indexOf(detail);
    if (d < 0) d = p.details.push(detail) - 1;
    if (name && !p.names.includes(name) && p.names.length < 30) p.names.push(name);
    p.at.push([...place, d]);
  };
  for (const [unit, u] of Object.entries(units)) {
    const [t, c] = unit.split(',').map(Number);
    if (u.error) {
      add(`error|${u.error}`, { rule: 'error', title: 'The email doesn’t run', who: 'mahmail', severity: 'high', kind: '' }, [t, c, rv.clients[0], null, null], u.error);
      continue;
    }
    const fines = fine[rv.templates[t].path] ?? {};
    for (const s of u.screens) {
      for (const f of s.found) {
        const key = `${f.rule}|${f.title}`;
        if (!rv.auto || rv.dropped?.includes(key) || fines[fineKey(key, f.name)]) continue;
        add(key, { rule: f.rule, title: f.title, who: 'mahmail', severity: f.severity, kind: f.kind ?? '' }, [t, c, s.client, f.n ?? null, f.line ?? null], f.detail, f.name);
      }
      for (const a of s.asked) {
        const f = rv.findings[a.i];
        const key = `agent|${a.i}`;
        if (a.problem) {
          f.problem ??= a.problem;
          continue;
        }
        const place = a.at[0];
        if (fines[fineKey(f.rule || f.title, place?.name)] || (f.check && !a.fails)) continue;
        for (const at of a.at.length ? a.at : [{}]) add(key, { rule: f.rule || f.title, title: f.title, who: 'agent', severity: f.severity, kind: at.kind ?? '', detail: f.detail, finding: a.i, ...(f.group ? { group: f.group } : {}) }, [t, c, s.client, at.n ?? null, at.line ?? null], a.fails || '', at.name);
      }
    }
  }
  return out;
}

const word = { text: 'Text', button: 'Button', image: 'Image', box: 'Box', line: 'Line' };
const PROP = { 'gap-below': 'space below', 'gap-right': 'space beside', color: 'colour', lines: 'lines', src: 'picture', href: 'link', alt: 'alt text', styles: 'also', 'font-style': 'style', 'text-decoration': 'line', 'text-transform': 'letters' };
const sayWhat = (what) => Object.entries(what).map(([k, v]) => `${PROP[k] ?? k} ${v}`).join(', ');
/** Only lengths, and none by more than this. */
function smallest(what) {
  let most = 0;
  for (const v of Object.values(what)) {
    const m = /^(-?[\d.]+) → (-?[\d.]+)$/.exec(v);
    if (!m) return null;
    most = Math.max(most, Math.abs(m[2] - m[1]));
  }
  return most;
}

/** What a fix of this kind changes: anything else on the same thing is a change of its own. Null: whatever it is. */
function touches(rv, p) {
  const check = rv.findings[p.finding]?.check;
  if (check) return check.gap ? ['gap-below', 'gap-right'] : [String(check.property)];
  return { 'alt-missing': ['words', 'alt'], 'text-small': ['font-size', 'line-height', 'styles'], 'corners-hidden': ['corners'], 'gmail-clip': [], 'image-missing': [] }[p.rule] ?? null;
}
const SIZE = ['width', 'height', 'left'];
/** Without the sizes that only follow from the rest. */
function causes(what) {
  const own = Object.fromEntries(Object.entries(what).filter(([k]) => !SIZE.includes(k)));
  return Object.keys(own).length ? own : what;
}

/** The same change in several templates is one; its title is how it is on most screens. */
function alike(own) {
  const out = new Map();
  for (const [key, ch] of own) {
    if (!ch.details) {
      out.set(key, ch);
      continue;
    }
    const count = ch.details.map(() => 0);
    ch.at.forEach((a) => count[a[D]]++);
    const most = ch.details[count.indexOf(Math.max(...count))];
    const same = out.get(`${ch.kind}|${most}`);
    if (!same) {
      // Said by its name: what changed about it stands below.
      out.set(`${ch.kind}|${most}`, { ...ch, title: ch.names[0] && ch.kind !== 'box' ? `${word[ch.kind]} “${ch.names[0].slice(0, 60)}”` : `${word[ch.kind]}: ${most}`, detail: most });
      continue;
    }
    const to = ch.details.map((d) => (same.details.includes(d) ? same.details.indexOf(d) : same.details.push(d) - 1));
    same.at.push(...ch.at.map((a) => a.with(D, to[a[D]])));
    same.names = [...new Set([...same.names, ...ch.names])].slice(0, 30);
    same.small = same.small === null || ch.small === null ? null : Math.max(same.small, ch.small);
  }
  return out;
}

/** What changed on every screen, put with the fixes that were asked for, or on its own. */
function changesOf(rv, units, asked) {
  const may = new Map(asked.map((p) => [p, touches(rv, p)]));
  const own = new Map();
  const forFix = new Map();
  const add = (map, key, make, place) => {
    if (!map.has(key)) map.set(key, { ...make(), at: [] });
    map.get(key).at.push(place);
  };
  for (const [unit, u] of Object.entries(units)) {
    const [t, c] = unit.split(',').map(Number);
    for (const s of u.screens ?? []) {
      for (const ch of s.changes ?? []) {
        const place = [t, c, s.client, ch.n, ch.line, 0, ch.was];
        const words = causes(ch.what);
        const fix = asked.find((p) => (!may.get(p) || Object.keys(words).every((k) => may.get(p).includes(k))) && (p.before.some((a) => a[T] === t && a[B] === s.client && a[LINE] !== null && (a[LINE] === ch.wasLine || a[LINE] === ch.toLine)) || (ch.kind === 'box' && p.names.some((n) => n && ch.name.includes(n.slice(0, 20)) && p.before.some((a) => a[T] === t && a[B] === s.client)))));
        const what = sayWhat(words);
        if (fix) {
          if (!forFix.has(fix.id)) forFix.set(fix.id, new Map());
          add(forFix.get(fix.id), what, () => ({ what, words }), place);
        } else {
          // The same place in the file with the same things changed is one change, however the numbers turn out for each case.
          const key = `${t}|${ch.kind}|${ch.line ?? ch.name}|${Object.keys(words).sort().join()}`;
          const own1 = own.get(key) ?? own.set(key, { kind: ch.kind, small: 0, names: [], at: [], details: [] }).get(key);
          let d = own1.details.indexOf(what);
          if (d < 0) d = own1.details.push(what) - 1;
          const small = smallest(words);
          own1.small = small === null || own1.small === null ? null : Math.max(own1.small, small);
          if (!own1.names.includes(ch.name) && own1.names.length < 30) own1.names.push(ch.name);
          place[D] = d;
          own1.at.push(place);
        }
      }
      for (const [list, title] of [[s.gone, 'Gone'], [s.fresh, 'New']]) for (const name of list ?? []) {
        // A line that showed code and is left out now: that is the fix.
        const fix = title === 'Gone' && asked.find((p) => p.before.some((a) => a[T] === t && a[C] === c && a[B] === s.client) && p.names.some((n) => n && name.includes(n.slice(0, 40))));
        const what = `${title}: ${name}`;
        if (fix) {
          if (!forFix.has(fix.id)) forFix.set(fix.id, new Map());
          add(forFix.get(fix.id), what, () => ({ what, words: {} }), [t, c, s.client, null, null, 0, null]);
        } else add(own, `${title}|${name}`, () => ({ title: `${title}: ${name}`, kind: '', small: null, names: [] }), [t, c, s.client, null, null, 0, null]);
      }
    }
  }
  return { own: alike(own), forFix };
}

const tell = (p, who, text, round, more) => {
  p.thread.push({ who, text, at: Date.now(), round, ...more });
  p.updated = Date.now();
  p.unread = who !== 'you';
  // News about it: it is not for later any more.
  delete p.snoozed;
};

function addProblem(rv, about, state = 'new') {
  const p = { scope: 'all', sync: false, state, decision: null, names: [], details: [''], ...about, id: `P${++rv.count}`, round: rv.round, thread: [], created: Date.now(), updated: Date.now(), unread: true };
  rv.problems.push(p);
  return p;
}

/** The first round, also while it is still being measured: problems come and grow, decisions stay. */
function firstRound(rv, units, fine) {
  for (const [key, f] of collect(rv, units, fine)) {
    const p = rv.problems.find((q) => q.key === key);
    if (p) Object.assign(p, { at: f.at, details: f.details, names: f.names });
    else addProblem(rv, f);
  }
  lost(rv);
}

/** What the agent named that isn't there: said, not hidden. */
function lost(rv) {
  rv.findings.forEach((f, i) => {
    f.found = rv.problems.some((p) => p.key === `agent|${i}`);
  });
}

/** After an edit: `done` is what the agent says of each (null: it said nothing, so all that was sent counts). */
function nextRound(rv, units, fine, done, options = {}) {
  const now = collect(rv, units, fine);
  const sent = rv.problems.filter((p) => p.state === 'sent' || p.state === 'working');
  const answered = sent.filter((p) => !done || done.has(p.id));
  const { own, forFix } = changesOf(rv, units, sent);
  for (const p of rv.problems) {
    const f = now.get(p.key);
    now.delete(p.key);
    const before = p.at;
    if (answered.includes(p)) {
      const said = done?.get(p.id);
      tell(p, 'agent', said?.reply || 'Done.', rv.round, { answer: true, ...(said?.show ? { show: { round: rv.round, ...said.show } } : {}) });
      const scoped = p.before.filter((a) => inScope(p, a));
      const total = new Set(scoped.map(screenOf)).size;
      p.changed = [...(forFix.get(p.id)?.values() ?? [])].map(({ what, words, at }) => ({ what, words, at: at.slice(0, 2000) })).sort((a, b) => b.at.length - a.at.length).slice(0, 12);
      const canCheck = (p.who === 'mahmail' && !p.change) || !!rv.findings[p.finding]?.check;
      if (canCheck) {
        const still = (f?.at ?? []).filter((a) => inScope(p, a));
        const left = new Set(still.map(screenOf)).size;
        p.verdict = { kind: !left ? 'fixed' : left < total ? 'partly' : 'not', left, total };
        if (f) Object.assign(p, { at: f.at, details: f.details, names: f.names });
        p.left = still;
        tell(p, 'mahmail', !left ? `Fixed on all ${plural(total, 'screen')}.` : `Still there on ${left} of ${plural(Math.max(total, left), 'screen')}.`, rv.round);
      } else {
        const hit = new Set((p.changed ?? []).flatMap((c) => c.at.map(screenOf)));
        const n = scoped.filter((a) => hit.has(screenOf(a))).length ? new Set(scoped.map(screenOf).filter((k) => hit.has(k))).size : hit.size;
        p.verdict = { kind: n ? 'changed' : 'unchanged', left: 0, total: n };
        p.left = [];
        tell(p, 'mahmail', n ? `It changed on ${plural(n, 'screen')}: have a look.` : 'Nothing about it looks different.', rv.round);
      }
      p.state = 'check';
      if (p.verdict.kind === 'fixed' && options.autoSettle) settle(p, 'good');
      continue;
    }
    if (p.change || p.who === 'you') continue;
    if (!f) {
      // Gone by itself (or remembered as fine).
      if (OPEN.includes(p.state) && p.decision !== 'fine' && !(p.who === 'agent' && !rv.findings[p.finding]?.check)) {
        p.left = [];
        p.verdict = { kind: 'fixed', left: 0, total: new Set(before.map(screenOf)).size };
        tell(p, 'mahmail', 'Not there any more.', rv.round);
        settle(p, 'gone');
      }
      continue;
    }
    const had = new Set(before.map(screenOf));
    const more = new Set(f.at.map(screenOf).filter((k) => !had.has(k))).size;
    Object.assign(p, { at: f.at, details: f.details, names: f.names });
    if (p.state === 'settled') {
      if (p.decision === 'fine' && !more) continue;
      tell(p, 'mahmail', p.decision === 'fine' ? `Now on ${plural(more, 'more screen')}.` : `It is back, on ${plural(new Set(f.at.map(screenOf)).size, 'screen')}.`, rv.round);
      Object.assign(p, { state: 'new', decision: null, broke: true });
    } else if (more && p.state === 'new') {
      p.broke = true;
      tell(p, 'mahmail', `On ${plural(more, 'more screen')} than before.`, rv.round);
    }
  }
  for (const [key, f] of now) addProblem(rv, { ...f, key, broke: true });
  // What changed and nobody asked for; in the order of how much of the emails it touches.
  const list = [...own.entries()].sort((a, b) => b[1].at.length - a[1].at.length);
  rv.changesCut = Math.max(0, list.length - MOST_CHANGES);
  // Those of the round before nobody said anything about are settled by their age.
  rv.problems.forEach((p) => p.change && p.state === 'new' && !p.snoozed && p.round < rv.round && settle(p, 'old'));
  for (const [key, ch] of list.slice(0, MOST_CHANGES)) addProblem(rv, { key: `change|${rv.round}|${key}`, rule: 'change', title: ch.title, who: 'mahmail', severity: 'low', kind: ch.kind, names: ch.names, ...(ch.detail ? { detail: ch.detail } : {}), details: ch.details ?? [''], at: ch.at, change: true, small: ch.small });
  lost(rv);
}

function settle(p, how) {
  p.was = p.state === 'settled' ? p.was : p.state;
  p.state = 'settled';
  p.how = how;
  p.settled = Date.now();
  p.unread = false;
  delete p.snoozed;
}

module.exports = { lost, collect, changesOf, firstRound, nextRound, addProblem, settle, tell, inScope, screenOf, fineKey, plural, sayWhat };
