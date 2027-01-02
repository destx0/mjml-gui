'use strict';

/**
 * One session for everybody: what agents add to the emails that are open, what
 * they take back, and what was sent and nobody has picked up. A part of it is a
 * review (its emails, its rounds); the person sees all parts as one list.
 */
const { collect, addProblem, lost, settle, tell } = require('./problems.js');

/** So long after its last question an agent counts as gone (review/home.svelte.ts has the same). */
const GONE = 90_000;
const isOpen = (b) => !!b && !b.closed && b.status !== 'approved';

/** Sent, or written, and its own agent isn't there to read it. Archived since then: it is still to do. */
const isFree = (b, now = Date.now()) => (isOpen(b) || (!!b?.closed && !b.closed.by && b.left?.sent > 0)) && !b.example && !b.drawing && !b.waits && now - b.seen > GONE && ((b.status === 'sent' && (b.left?.sent > 0 || b.problems.some((p) => p.state === 'sent'))) || b.unheard > 0);

/**
 * New tasks in the round that is there, without a new one: only they are looked
 * for. `measure(t, c, asked)` answers the screens of one email.
 */
async function addTasks(rv, findings, { units, askedOf, measure, fine, by }) {
  const from = rv.findings.length;
  rv.findings.push(...findings);
  await Promise.all(
    Object.entries(units).map(async ([key, u]) => {
      if (u.error || !u.screens) return;
      const [t, c] = key.split(',').map(Number);
      const asked = askedOf(rv, t, c).filter((a) => a.i >= from && a.i < from + findings.length);
      if (!asked.length) return;
      // One without a place is about the whole email: nothing to look for.
      const named = asked.filter((a) => a.element !== undefined || a.check);
      const screens = named.length ? await measure(u, named) : [];
      const plain = asked.filter((a) => !named.includes(a));
      for (const s of u.screens) s.asked.push(...(screens.find((x) => x.client === s.client)?.asked ?? []), ...plain.filter((a) => !a.clients || a.clients.includes(s.client)).map((a) => ({ i: a.i, at: [] })));
      u.asked = askedOf(rv, t, c);
    }),
  );
  const now = collect(rv, units, fine);
  const added = findings.flatMap((_, k) => {
    const key = `agent|${from + k}`;
    const f = now.get(key);
    return f ? [addProblem(rv, { ...f, key, ...(by ? { by } : {}) })] : [];
  });
  lost(rv);
  return added;
}

/** The test cases a finding is about, by name; null: all of them. (Kept before v2.12.0: one, as `case`.) */
const casesOf = (f) => f.cases ?? (f.case ? [f.case] : null);

/** The names of test cases as an agent writes them: in any case of letters, or by number from 1. */
function caseNames(rv, asked, file, whose) {
  const there = [...new Set(rv.templates.filter((t) => !file || t.path === file).flatMap((t) => t.cases.map((c) => c.label)))];
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const names = (Array.isArray(asked) ? asked : [asked]).filter((c) => c !== undefined && c !== null && String(c).trim()).map(String);
  // Every one of them is no tag.
  if (names.some((n) => same(n, 'all')) && !there.some((l) => same(l, 'all'))) return null;
  const out = names.map((name) => {
    const label = there.find((l) => l === name) ?? there.find((l) => same(l, name)) ?? (/^\d+$/.test(name) ? there[Number(name) - 1] : undefined);
    if (label === undefined) throw new Error(`${whose} names the test case "${name}", which isn't in this review. It has ${there.slice(0, 60).map((l) => `"${l}"`).join(', ')}.`);
    return label;
  });
  return out.length ? [...new Set(out)] : null;
}

/** Said afterwards: it is only in these cases. False when it is in none of them. */
function onlyIn(rv, p, cases, units) {
  const has = (key) => {
    const [t, c] = key.split(',').map(Number);
    return cases.includes(rv.templates[t].cases[c].label);
  };
  const at = p.at.filter((a) => has(`${a[0]},${a[1]}`));
  if (!at.length) return false;
  const f = rv.findings[p.finding];
  delete f.case;
  Object.assign(f, { cases });
  Object.assign(p, { at, ...(p.before ? { before: p.before.filter((a) => has(`${a[0]},${a[1]}`)) } : {}), ...(p.left ? { left: p.left.filter((a) => has(`${a[0]},${a[1]}`)) } : {}) });
  for (const [key, u] of Object.entries(units)) {
    if (has(key)) continue;
    if (u.asked) u.asked = u.asked.filter((a) => a.i !== p.finding);
    for (const s of u.screens ?? []) s.asked = s.asked.filter((a) => a.i !== p.finding);
  }
  return true;
}

/** An agent takes back what it found. What the user asked for stays. */
function takeBack(rv, p, why, units) {
  p.finding !== undefined && (rv.findings[p.finding].off = true);
  for (const u of Object.values(units)) {
    if (u.asked) u.asked = u.asked.filter((a) => a.i !== p.finding);
    for (const s of u.screens ?? []) s.asked = s.asked.filter((a) => a.i !== p.finding);
  }
  if (why) tell(p, 'agent', why, rv.round);
  settle(p, 'back');
}

/** The open part that has exactly these emails with these cases: a second look at them belongs there. */
function partOf(all, rv) {
  const has = (r) => r.templates.map((t) => `${t.path}\n${t.cases.map((c) => c.label).join('\n')}`).sort().join('\n\n');
  const mine = has(rv);
  return all.find((r) => isOpen(r) && !r.example && !r.drawing && has(r) === mine && rv.clients.every((c) => r.clients.includes(c)));
}

module.exports = { casesOf, caseNames, onlyIn, addTasks, takeBack, partOf, isFree, isOpen };
