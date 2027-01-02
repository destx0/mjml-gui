'use strict';

/**
 * A person and an agent going through emails together. The agent starts a
 * review (`email_review_create`), the person decides on the page at
 * `/review/<id>`, the agent reads that (`email_review_read`), edits its files
 * and says so (`email_review_update`); every screen is then drawn and measured
 * again, and the person sees what changed.
 *
 *   GET  /review/<id>                       the page (dist-app/review/)
 *   GET  /api/review?since=<rev>            all reviews in short, and the settings they share; `since` as below
 *   POST /api/review/project                { from, to }: a project gets another name
 *   GET  /api/review/<id>?since=<rev>       one; with `since`, once it is newer (or after 25 s)
 *   GET  /api/review/<id>/shot/<round>/<template>/<case>/<inbox>/<light|dark>.<png|json>
 *                                           (a long one in pieces: light.png, light.1.png, …)
 *   GET  /api/review/<id>/email/<round>/<template>/<case>
 *                                           the email itself, for the page's Inspector (`EmailInput` in src/xray/engine.ts)
 *   GET  /api/review/<id>/shown/<file>      a picture the agent sent
 *   POST /api/review/<id>/<action>          what the person does (ACTIONS below)
 *   POST /api/review/example                the built-in example; /<id>/answer plays its agent
 *
 * This computer only, as the rest of tools/xray-api.js, which has the browser.
 */
const fs = require('node:fs');
const path = require('node:path');
const { createStore } = require('./store.js');
const { createQueue } = require('./queue.js');
const example = require('./example.js');
const { createTalk } = require('./talk.js');
const { casesOf: taggedCases, caseNames, onlyIn, addTasks, takeBack, partOf, isFree, isOpen } = require('./session.js');
const { createClear, CLEAR_SPEC } = require('./clear.js');
const { createShow, MIME, SHOW } = require('./show.js');
const { agentName, briefOf, isReplacedBy, rootOf } = require('./group.js');
const { addProblem, fineKey, firstRound, inScope, nextRound, plural, screenOf, settle, tell } = require('./problems.js');

const MOST = { templates: 20, cases: 60, clients: 10, screens: 3000, findings: 100 };
const DEFAULT_CLIENTS = ['gmail', 'gmail-app.iphone', 'apple-mail.iphone', 'outlook-com'];
const CLASSIC = 'outlook';
const EMAIL = /\.(html?|vm|mah)$/i;
const text = (v, most = 2000) => (typeof v === 'string' ? v.trim().slice(0, most) : '');
const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

/**
 * @param o.dir       where reviews are kept
 * @param o.ask       (tool, { id?, input, before?, args }, base) → { data, image? }: the hidden page
 * @param o.readEmail, o.readText, o.Refused   from tools/xray-api.js
 * @param o.pages     how many hidden pages there are
 * @param o.classic   { can(), draw({ html, inline }) }: real Classic Outlook, or null
 */
function createReviews({ dir, ask, readEmail, readText, Refused, pages, classic = () => null }) {
  const store = createStore(dir);
  const queue = createQueue(Math.max(1, pages - 1));
  const show = createShow({ store, Refused });
  const talk = createTalk({ store, Refused });
  const open = new Map();
  const rounds = new Map();
  const watchers = new Map();
  const drawing = new Map();
  /** Reviews in short, until they change; and a number that goes up with any of them. */
  const briefs = new Map();
  const LIST = { id: '*', rev: 1 };
  let alarm = null;
  /** Per review: how many calls of its agent wait for the user now, and when it last asked. */
  const agents = new Map();
  /** What is being added to a review: one after the other, and no round meanwhile. */
  const lanes = new Map();
  /** When a page last asked for the list. */
  let looked = 0;

  /** One kept before there were projects gets its own now. */
  const placed = (rv) => {
    if (rv && !rv.project) {
      const { root, branch } = rv.example ? { root: path.join(dir, 'Example') } : rootOf(rv.templates[0].path);
      Object.assign(rv, { root, branch, project: store.options().projects?.[root] ?? path.basename(root) });
    }
    return rv;
  };
  const get = (id) => {
    let rv = open.get(id);
    if (!rv) {
      rv = placed(store.load(String(id)));
      if (!rv) throw new Refused(`There is no review "${id}". It may have been deleted; email_review_read without "review" lists those there are.`);
      open.set(id, rv);
      for (const old of [...open.keys()].slice(0, -20)) if (!drawing.has(old)) open.delete(old);
    }
    return rv;
  };
  const roundOf = (rv, n) => {
    const key = `${rv.id}/${n}`;
    let r = rounds.get(key);
    if (!r) {
      r = store.round(rv.id, n);
      if (!r) return null;
      rounds.set(key, r);
      for (const old of [...rounds.keys()].slice(0, -6)) rounds.delete(old);
    }
    return r;
  };
  const wakeUp = (id) => {
    const all = watchers.get(id);
    watchers.delete(id);
    all?.forEach((f) => f());
  };
  const listChanged = () => {
    LIST.rev++;
    wakeUp(LIST.id);
  };
  /** `quiet`: nothing happened in it, so it keeps its place in the list. */
  const changed = (rv, keep = true, quiet = false) => {
    // Deleted meanwhile: nothing brings it back.
    if (rv.gone) return;
    rv.rev++;
    if (!quiet) rv.updated = Date.now();
    if (keep) store.save(rv);
    briefs.delete(rv.id);
    wakeUp(rv.id);
    listChanged();
  };
  /** Its agent is there: the person sees whether anybody reads what they send. */
  const heard = (rv, by = 0) => {
    const a = agents.get(rv.id) ?? { waits: 0, seen: 0 };
    agents.set(rv.id, { waits: a.waits + by, seen: Date.now() });
    listChanged();
  };
  const presence = (rv) => {
    const a = agents.get(rv.id);
    return { waits: !!a?.waits, seen: a?.seen || rv.heard || 0 };
  };
  /** Until `ready`, or the time is over, or nobody waits any more. */
  const until = async (rv, ready, ms, gone = () => false) => {
    const end = Date.now() + ms;
    while (!ready() && !gone() && Date.now() < end) {
      await new Promise((ok) => {
        const set = watchers.get(rv.id) ?? watchers.set(rv.id, new Set()).get(rv.id);
        const done = () => (clearTimeout(timer), set.delete(done), ok());
        const timer = setTimeout(done, Math.min(2000, Math.max(1, end - Date.now())));
        set.add(done);
      });
    }
  };

  /* ---------- reading the emails ---------- */

  const caseInput = (c) => ({ ...(c.data ? { data: { name: path.basename(c.data), text: readText(c.data, /\.(json|xml)$/i, 'data') } } : {}), ...(c.derived ? { derived: readText(c.derived, /\.vm$/i, 'derived') } : {}), ...(c.case ? { case: String(c.case) } : {}), ...(c.values ? { values: c.values } : {}) });

  /** Every email of the review as it is on disk now: `{ "t,c": { base, data } }`, by their hash. */
  function readAll(rv) {
    const units = {};
    rv.templates.forEach((t, i) => {
      const base = store.put(rv.id, readEmail({ path: t.path }));
      const texts = new Map();
      t.cases.forEach((c, k) => {
        const from = JSON.stringify([c.data, c.derived]);
        if (!texts.has(from)) texts.set(from, caseInput({ data: c.data, derived: c.derived }));
        const { data, derived } = texts.get(from);
        units[`${i},${k}`] = { base, extra: store.put(rv.id, { ...(data ? { data } : {}), ...(derived ? { derived } : {}) }), ...(c.case ? { case: String(c.case) } : {}), ...(c.values ? { values: c.values } : {}) };
      });
    });
    return units;
  }
  const inputOf = (rv, u) => ({ ...store.get(rv.id, u.base), ...store.get(rv.id, u.extra), ...(u.case ? { case: u.case } : {}), ...(u.values ? { values: u.values } : {}) });
  const sameEmail = (a, b) => a && b && a.base === b.base && a.extra === b.extra && a.case === b.case && JSON.stringify(a.values) === JSON.stringify(b.values);

  async function casesOf(t, shared, base) {
    const own = { data: t.data ?? shared.data, derived: t.derived ?? shared.derived };
    const asked = t.cases ?? shared.cases;
    const records = async (c) => {
      const input = caseInput({ data: c.data });
      return (await queue.add(() => ask('cases', { input: { kind: 'html', name: '', source: '', ...input }, args: {} }, base))).data ?? [];
    };
    const isXml = /\.xml$/i.test(own.data || '');
    if (asked === undefined || asked === 'all') {
      if (isXml) return (await records(own)).slice(0, MOST.cases).map((label, i) => ({ label, ...own, case: String(i + 1) }));
      return [{ label: own.data ? path.basename(own.data).replace(/\.\w+$/, '') : 'Made-up values', ...own }];
    }
    const out = [];
    for (const c of list(asked)) {
      if (typeof c === 'string' || typeof c === 'number') out.push({ label: String(c), ...own, case: String(c) });
      else if (c && typeof c === 'object') {
        const one = { data: c.data ?? own.data, derived: c.derived ?? own.derived, ...(c.case !== undefined ? { case: String(c.case) } : {}), ...(c.values && typeof c.values === 'object' ? { values: c.values } : {}) };
        out.push({ label: text(c.name ?? c.label, 80) || (c.case !== undefined ? String(c.case) : c.data ? path.basename(c.data).replace(/\.\w+$/, '') : `Case ${out.length + 1}`), ...one });
      }
    }
    if (!out.length) throw new Refused('"cases" has to name at least one test case, or be "all".');
    if (out.length > MOST.cases) throw new Refused(`At most ${MOST.cases} test cases per template.`);
    return out;
  }

  /* ---------- measuring a round ---------- */

  const askedOf = (rv, t, c) =>
    rv.findings.flatMap((f, i) => (f.off || (f.path && f.path !== rv.templates[t].path) || (taggedCases(f) && !taggedCases(f).includes(rv.templates[t].cases[c].label)) ? [] : [{ i, element: f.element, check: f.check, clients: f.clients }]));

  /** Draws and measures every screen behind the page; `done`: what the agent says it did, per problem. */
  function draw(rv, base, done) {
    const n = rv.round;
    const units = readAll(rv);
    const before = n > 1 ? roundOf(rv, n - 1)?.units ?? {} : {};
    const result = { at: Date.now(), units: {} };
    const keys = Object.keys(units);
    const clients = rv.clients.filter((c) => c !== CLASSIC);
    rv.progress = { done: 0, total: keys.length };
    rv.drawing = true;
    rounds.set(`${rv.id}/${n}`, result);
    for (const k of keys) result.units[k] = { ...units[k], pending: true };
    changed(rv);
    let told = 0;
    const one = async (key) => {
      const u = units[key];
      const [t, c] = key.split(',').map(Number);
      const old = before[key];
      const asked = askedOf(rv, t, c);
      let got;
      if (sameEmail(u, old) && old.screens && !old.pending && JSON.stringify(old.asked) === JSON.stringify(asked)) got = { ...old, same: true, screens: old.screens.map(({ changes: _c, gone: _g, fresh: _f, ...s }) => s) };
      else {
        try {
          const { data } = await queue.add(() => ask('screens', { input: inputOf(rv, u), before: old && !old.error && !sameEmail(u, old) ? inputOf(rv, old) : undefined, args: { clients, asked } }, base));
          got = { ...u, asked, screens: data.screens, notes: data.notes, linesOf: data.lines_of };
        } catch (err) {
          got = { ...u, asked, error: err.message, screens: [] };
        }
      }
      result.units[key] = got;
      rv.progress.done++;
      if (Date.now() - told > 700) {
        told = Date.now();
        if (n === 1) firstRound(rv, finished(result.units), store.fine());
        changed(rv, false);
      }
    };
    const job = Promise.all(keys.map(one))
      .then(() => {
        if (n === 1) firstRound(rv, result.units, store.fine());
        else nextRound(rv, result.units, store.fine(), done, store.options());
        return pointAll(rv, base, done);
      })
      .catch((err) => {
        rv.error = err.message;
        console.warn(`mahMail review: ${err.stack}`);
      })
      .then(() => {
        store.saveRound(rv.id, n, result);
        rv.drawing = false;
        rv.progress = null;
        drawing.delete(rv.id);
        changed(rv);
      });
    drawing.set(rv.id, job);
    return job;
  }
  /** What the agent shows, put on the problems it belongs to, and looked up in the emails as they are now. */
  async function pointAll(rv, base, done) {
    const jobs = [];
    rv.findings.forEach((f, i) => {
      if (!f.show || f.shown) return;
      const p = rv.problems.find((q) => q.key === `agent|${i}`);
      if (!p) return;
      f.shown = true;
      p.show = { round: rv.round, ...structuredClone(f.show) };
      jobs.push({ p, show: p.show });
    });
    for (const id of done?.keys() ?? []) {
      const p = rv.problems.find((q) => q.id === id);
      const said = p?.thread.findLast((m) => m.answer && m.round === rv.round);
      if (said?.show) jobs.push({ p, show: said.show });
    }
    for (const m of rv.talk ?? []) if (m.show?.round === rv.round && m.show.marks.some((k) => !k.at)) jobs.push({ p: { id: 'message_show', at: [] }, show: m.show });
    await pointAt(rv, base, jobs);
  }
  async function pointAt(rv, base, jobs) {
    const clients = rv.clients.filter((c) => c !== CLASSIC);
    rv.notShown = await show.point(rv, jobs, async (t, c, names) => {
      const u = roundOf(rv, rv.round)?.units[`${t},${c}`];
      if (!u || u.error) throw new Error(u?.error ?? 'No such screen.');
      const { data } = await queue.add(() => ask('screens', { input: inputOf(rv, u), args: { clients, asked: names.map((element, i) => ({ i, element })) } }, base));
      return data.screens;
    });
  }
  const finished = (units) => Object.fromEntries(Object.entries(units).filter(([, u]) => !u.pending));

  /** A server that stopped while drawing: done again when somebody looks. */
  const wake = (rv, base) => {
    if (!rv.drawing || drawing.has(rv.id)) return;
    try {
      void draw(rv, base, rv.done ? new Map(rv.done) : null);
    } catch (err) {
      Object.assign(rv, { drawing: false, progress: null, error: err.message });
      changed(rv);
    }
  };

  /* ---------- what an agent calls ---------- */

  const named = (rv, asked, file, whose) => {
    try {
      return caseNames(rv, asked, file, whose);
    } catch (err) {
      throw new Refused(err.message);
    }
  };
  function findingsOf(asked, rv) {
    const all = list(asked).filter((f) => f && typeof f === 'object');
    if (all.length > MOST.findings) throw new Refused(`At most ${MOST.findings} findings: put the same problem in one, it is looked for on every screen.`);
    return all.map((f) => {
      if (!text(f.title)) throw new Refused('Every finding needs a "title", such as "Gap above the button is 56 px".');
      const file = f.path ? path.resolve(f.path) : undefined;
      if (file && !rv.templates.some((t) => t.path === file)) throw new Refused(`The finding "${f.title}" names ${f.path}, which isn't in this review.`);
      const shown = show.parse(rv, f.show);
      // What is shown says where it is too, as far as the finding itself doesn't.
      const first = shown?.marks[0];
      const element = f.element !== undefined && f.element !== '' ? f.element : (first?.element ?? first?.gap?.[1]);
      const only = element === undefined ? first : undefined;
      const cases = named(rv, f.cases ?? f.case ?? only?.case, file, `The finding "${f.title}"`);
      return {
        title: text(f.title, 200),
        detail: text(f.detail, 2000),
        rule: text(f.rule, 80),
        severity: ['high', 'medium', 'low'].includes(f.severity) ? f.severity : 'medium',
        ...(element !== undefined ? { element } : {}),
        ...(file || only?.path ? { path: file ?? only.path } : {}),
        ...(cases ? { cases } : {}),
        ...(f.clients ? { clients: list(f.clients).map(String) } : only?.client ? { clients: [only.client] } : {}),
        ...(shown ? { show: shown } : {}),
        ...(f.check && typeof f.check === 'object' ? { check: { ...f.check, ...(f.check.item === undefined && !f.check.gap && f.element !== undefined ? { item: f.element } : {}) } } : {}),
      };
    });
  }

  const linkOf = (rv, base) => `${base}/review/${rv.id}`;
  const waitFor = (args, most = 300) => Math.max(0, Math.min(most, Number(args.wait) || 0)) * 1000;

  /** An agent asks about it: which one, and that it is there. */
  const meet = (rv, args) => {
    if (args.who) rv.agent = args.who;
    if (text(args.session, 80)) rv.session = text(args.session, 80);
    rv.heard = Date.now();
    heard(rv);
  };

  async function create(args, base) {
    const was = args.before_id ? String(args.before_id) : '';
    if (was && store.load(was)) return update({ ...args, review: was, done: args.done }, base);
    const given = args.templates ?? args.paths ?? (args.path ? [args.path] : null);
    const templates = [];
    for (const t of list(given)) {
      const one = typeof t === 'string' ? { path: t } : t && typeof t === 'object' ? t : {};
      readText(one.path, EMAIL, 'path');
      const file = path.resolve(one.path);
      if (templates.some((q) => q.path === file)) continue;
      templates.push({ path: file, name: path.basename(file), cases: await casesOf(one, args, base) });
    }
    if (!templates.length) throw new Refused('Say which email: "path", or "templates": [{ "path": "/emails/a.vm", "data": "/data/a.xml" }, …].');
    if (templates.length > MOST.templates) throw new Refused(`At most ${MOST.templates} templates in one review.`);
    const clients = list(args.clients).length ? [...new Set(list(args.clients).map(String))] : DEFAULT_CLIENTS;
    const known = (await queue.add(() => ask('clients', { args: { clients: clients.filter((c) => c !== CLASSIC) } }, base))).data;
    if (!known.length) throw new Refused('Name at least one inbox besides "outlook": real Outlook gives a picture, nothing to measure.');
    const all = [...known, ...(clients.includes(CLASSIC) ? [{ id: CLASSIC, name: 'Classic Outlook', width: 820, device: 'desktop', dark: false }] : [])];
    if (all.length > MOST.clients) throw new Refused(`At most ${MOST.clients} inboxes in one review.`);
    const screens = templates.reduce((n, t) => n + t.cases.length, 0) * all.length;
    if (screens > MOST.screens) throw new Refused(`That is ${screens} screens; ${MOST.screens} is the most. Use fewer cases or inboxes.`);
    const rv = { v: 1, id: store.newId(), rev: 0, title: text(args.title, 120) || (templates.length === 1 ? templates[0].name : plural(templates.length, 'template')), status: 'reviewing', round: 1, rounds: [{ at: Date.now() }], created: Date.now(), updated: Date.now(), clients: all.map((c) => c.id), inboxes: all, templates, findings: [], problems: [], count: 0, auto: args.auto !== false, talk: [], approved: [], ...(args.example ? { example: true } : {}) };
    rv.findings = findingsOf(args.findings, rv);
    placed(rv);
    const there = !args.example && partOf(store.ids().map((id) => open.get(id) ?? store.load(id)), rv);
    if (there && (agents.get(there.id)?.waits || !isReplacedBy(there, rv))) return join(get(there.id), args, base);
    if (text(args.project, 60)) rv.project = text(args.project, 60);
    Object.assign(rv, { session: text(args.session, 80) || undefined, agent: args.who, heard: Date.now() });
    for (const id of store.ids()) {
      const old = open.get(id) ?? store.load(id);
      if (!old || agents.get(id)?.waits || !isReplacedBy(old, rv)) continue;
      old.closed = { at: Date.now(), by: rv.id };
      changed(old, true, true);
    }
    open.set(rv.id, rv);
    heard(rv);
    draw(rv, base);
    store.tidy();
    await until(rv, () => !rv.drawing, 20000);
    return { rv, screens };
  }

  /** These emails are in the session already: what is new goes there. */
  async function join(rv, args, base) {
    await lanes.get(rv.id);
    const was = roundOf(rv, rv.round)?.units ?? {};
    const edited = Object.entries(readAll(rv)).some(([key, u]) => !sameEmail(u, was[key]));
    const busy = rv.problems.some((p) => ['sent', 'working'].includes(p.state));
    if (edited && !busy) return { ...(await update({ ...args, review: rv.id, done: [], title: undefined }, base)), joined: true };
    // Whoever is at it stays the one it belongs to.
    const { waits, seen } = presence(rv);
    if (!waits && Date.now() - seen > 90_000) meet(rv, args);
    if (list(args.findings).length) await add(rv, args.findings, args, base);
    else changed(rv, true, true);
    return { rv, joined: true };
  }

  /** Tasks for the round that is there; answers those that were found in the emails. */
  function add(rv, given, args, base) {
    const fresh = findingsOf(given, rv);
    const job = (async () => {
      await lanes.get(rv.id);
      await drawing.get(rv.id);
      const r = roundOf(rv, rv.round);
      const clients = rv.clients.filter((c) => c !== CLASSIC);
      const measure = async (u, asked) => (await queue.add(() => ask('screens', { input: inputOf(rv, u), args: { clients, asked } }, base))).data.screens;
      const added = await addTasks(rv, fresh, { units: r.units, askedOf, measure, fine: store.fine(), by: [args.who, text(args.session, 80)].filter(Boolean).join(' · ') });
      store.saveRound(rv.id, rv.round, r);
      await pointAll(rv, base, null);
      if (added.length) {
        delete rv.closed;
        rv.approved = [];
        if (rv.status === 'approved') rv.status = 'reviewing';
      }
      changed(rv);
      return added;
    })();
    lanes.set(rv.id, job.catch(() => undefined));
    return job;
  }

  /** Adds tasks and takes them back, in whichever part of the session has the email. */
  async function tasks(args, base) {
    const parts = () => store.ids().map((id) => open.get(id) ?? store.load(id)).filter((r) => isOpen(r) && !r.example).sort((a, b) => b.updated - a.updated);
    const byId = args.review ? get(String(args.review)) : null;
    const groups = new Map();
    for (const f of list(args.add).filter((x) => x && typeof x === 'object')) {
      const file = f.path ?? args.path;
      if (!byId && !file) throw new Refused('Say which email each task is about ("path"), or which "review".');
      const key = file ? path.resolve(String(file)) : '';
      groups.set(key, [...(groups.get(key) ?? []), { ...f, ...(file ? { path: file } : {}) }]);
    }
    const out = { added: [], removed: [], not_found: [], in_every_case: [] };
    const say = (rv, all, given) => {
      out.added.push(...all.map((p) => ({ review: rv.id, id: p.id, title: p.title, screens: new Set(p.at.map(screenOf)).size, ...caseTag(rv, p), link: `${linkOf(rv, base)}#v=problem&p=${p.id}` })));
      const wide = untagged(rv);
      out.in_every_case.push(...all.filter((p) => wide.includes(p.id)).map((p) => `${p.id}: if it is only in some test cases, say which: email_review_update with "review": "${rv.id}" and "say": [{ "id": "${p.id}", "cases": […] }]`));
      const names = new Set(all.map((p) => p.title));
      out.not_found.push(...given.filter((f) => !names.has(text(f.title, 200))).map((f) => text(f.title, 200)));
    };
    for (const [file, given] of groups) {
      const rv = byId ?? parts().find((r) => r.templates.some((t) => t.path === file));
      if (rv) {
        const mine = get(rv.id);
        say(mine, await add(mine, given, args, base), given);
        continue;
      }
      // Not in the session yet: now it is.
      const { rv: made } = await create({ path: file, data: args.data, derived: args.derived, cases: args.cases, clients: args.clients, project: args.project, session: args.session, who: args.who, auto: false, findings: given }, base);
      say(made, made.problems.filter((p) => p.who === 'agent'), given);
    }
    for (const r of list(args.remove)) {
      const one = r && typeof r === 'object' ? r : { id: r };
      const rv = one.review ? get(String(one.review)) : byId;
      if (!rv) throw new Refused('Say in which "review" the task to remove is.');
      const p = rv.problems.find((q) => q.id === String(one.id).toUpperCase());
      if (!p) throw new Refused(`No problem "${one.id}" in this review.`);
      if (p.who !== 'agent') throw new Refused(`${p.id} is not an agent's task: ${p.who === 'you' ? 'the user wrote it' : 'mahMail found it, and it goes when it is fixed'}.`);
      if (p.decision === 'fix' && p.state !== 'check') throw new Refused(`The user wants ${p.id} fixed: answer it with email_review_update instead.`);
      if (rv.drawing) throw new Refused('The screens of this review are still being drawn: try again in a moment.');
      await lanes.get(rv.id);
      const round = roundOf(rv, rv.round);
      takeBack(rv, p, text(one.why, 500), round.units);
      store.saveRound(rv.id, rv.round, round);
      changed(rv);
      out.removed.push(p.id);
    }
    if (!groups.size && !list(args.remove).length) throw new Refused('Give "add" or "remove".');
    return { ...Object.fromEntries(Object.entries(out).filter(([, v]) => v.length)), ...(isSeen() ? { user: 'has the session open and sees this now' } : {}), next: 'The user decides on each: wait for that with email_review_read, "review" and "wait": 120.' };
  }
  const isSeen = () => Date.now() - looked < 40_000;

  async function update(args, base) {
    const rv = get(String(args.review ?? ''));
    await lanes.get(rv.id);
    if (rv.drawing) throw new Refused('The screens of this review are still being drawn: try again in a moment.');
    meet(rv, args);
    const byId = (id) => rv.problems.find((p) => p.id === String(id).toUpperCase());
    const says = list(args.say).map((s) => {
      const p = byId(s?.id);
      if (!p) throw new Refused(`No problem "${s?.id}" in this review.`);
      const shown = show.parse(rv, s.show);
      const cases = named(rv, s.cases, undefined, `"say" for ${p.id}`);
      if (!shown && !text(s.text) && !cases) throw new Refused('Each "say" needs a "text", something to "show", or "cases".');
      if (cases && (p.who !== 'agent' || p.finding === undefined)) throw new Refused(`${p.id} isn't a problem an agent found: its test cases are where it was measured.`);
      if (cases && !cases.some((c) => casesIn(rv, p).includes(c))) throw new Refused(`${p.id} isn't in ${cases.map((c) => `"${c}"`).join(', ')}: it is in ${casesIn(rv, p).map((c) => `"${c}"`).join(', ')}. To look for it elsewhere, take it back and add it again (email_review_tasks).`);
      return { p, said: text(s.text), shown, cases };
    });
    const working = list(args.working);
    for (const id of working) {
      const p = byId(id);
      if (!p) throw new Refused(`No problem "${id}" in this review.`);
      if (['sent', 'queued'].includes(p.state)) p.state = 'working';
    }
    const jobs = [];
    for (const { p, said, shown, cases } of says) {
      if (cases) {
        const round = roundOf(rv, rv.round);
        onlyIn(rv, p, cases, round.units);
        store.saveRound(rv.id, rv.round, round);
        // What it points at may have stood in another case.
        for (const old of [p.show, ...p.thread.map((m) => m.show)]) if (old?.round === rv.round) jobs.push({ p, show: old });
      }
      const one = shown && { round: rv.round, ...shown };
      if (said || one) tell(p, 'agent', said, rv.round, one ? { show: one } : undefined);
      if (one) jobs.push({ p, show: one });
    }
    const [said, shown] = [text(args.message, 8000), show.parse(rv, args.message_show)];
    const only = (working.length || says.length || said || shown) && args.done === undefined && args.findings === undefined;
    // Written to the person: back in front of them.
    if ((said || shown) && rv.closed && !rv.closed.by) delete rv.closed;
    const answer = () => (said || shown) && talk.say(rv, { who: 'agent', text: said, unread: true, ...(shown ? { show: { round: rv.round, ...shown } } : {}) });
    if (only && answer() && shown) jobs.push({ p: { id: 'message_show', at: [] }, show: rv.talk.at(-1).show });
    if (jobs.length) await pointAt(rv, base, jobs);
    if (only) {
      changed(rv);
      return { rv, only: true };
    }
    const sent = rv.problems.filter((p) => ['sent', 'working'].includes(p.state));
    let done = null;
    if (args.done !== undefined) {
      done = new Map();
      for (const d of list(args.done)) {
        const one = d && typeof d === 'object' ? d : { id: d };
        const p = byId(one.id);
        if (!p) throw new Refused(`No problem "${one.id}" in this review. Waiting for you: ${sent.map((q) => q.id).join(', ') || 'none'}.`);
        // Done without having been asked: then it is asked now.
        if (!['sent', 'working'].includes(p.state)) Object.assign(p, { state: 'working', decision: 'fix', before: p.at });
        if (one.check && typeof one.check === 'object') {
          const check = { ...one.check, ...(one.check.item === undefined && !one.check.gap && p.names[0] ? { item: `${p.kind} "${p.names[0].replace(/"/g, '')}"` } : {}) };
          if (p.finding === undefined) p.finding = rv.findings.push({ title: p.title, detail: '', rule: '', severity: 'medium', check, element: check.item }) - 1;
          else rv.findings[p.finding].check = check;
          if (p.who === 'you' || p.change) p.key = `agent|${p.finding}`;
        }
        const shown = show.parse(rv, one.show);
        done.set(p.id, { reply: text(one.reply ?? one.note, 2000), ...(shown ? { show: shown } : {}) });
      }
    }
    const fresh = findingsOf(args.findings, rv);
    rv.findings.push(...fresh);
    // It has news: back in front of the user.
    delete rv.closed;
    rv.round++;
    rv.rounds.push({ at: Date.now(), summary: text(args.summary, 2000) });
    rv.status = 'reviewing';
    rv.approved = [];
    rv.done = done && [...done];
    try {
      draw(rv, base, done);
    } catch (err) {
      // A file that can't be read: nothing has happened yet.
      rv.round--;
      rv.rounds.pop();
      rv.drawing = false;
      throw err;
    }
    // It points at the new version, once that is drawn (pointAll).
    if (answer()) changed(rv);
    await until(rv, () => !rv.drawing, 45000);
    return { rv };
  }

  /** The names of the test cases a problem is in. */
  const casesIn = (rv, p) => [...new Set(p.at.map((a) => rv.templates[a[0]].cases[a[1]].label))];
  const isEverywhere = (rv, p) => new Set(p.at.map((a) => `${a[0]},${a[1]}`)).size === [...new Set(p.at.map((a) => a[0]))].reduce((n, t) => n + rv.templates[t].cases.length, 0);
  const caseTag = (rv, p) => (isEverywhere(rv, p) ? {} : { cases: casesIn(rv, p) });
  /** Found by an agent that didn't say in which cases, and nothing measures it: it counts for all of them. */
  const untagged = (rv) => rv.problems.filter((p) => p.who === 'agent' && p.state === 'new' && p.finding !== undefined && !rv.findings[p.finding].check && !taggedCases(rv.findings[p.finding]) && p.at.some((a) => rv.templates[a[0]].cases.length > 1) && isEverywhere(rv, p)).map((p) => p.id);
  const clientName = (rv, id) => rv.inboxes.find((b) => b.id === id)?.id ?? id;
  /** Where a problem is, short enough to read: per template, its cases, inboxes and lines. */
  function whereOf(rv, p) {
    const places = (p.left?.length ? p.left : p.at).filter((a) => inScope(p, a));
    return rv.templates.flatMap((t, i) => {
      const here = places.filter((a) => a[0] === i);
      if (!here.length) return [];
      const cases = [...new Set(here.map((a) => a[1]))];
      return [{ path: t.path, cases: cases.length === t.cases.length ? 'all' : cases.map((c) => t.cases[c].label), clients: [...new Set(here.map((a) => clientName(rv, a[2])))], lines: [...new Set(here.map((a) => a[4]).filter((l) => l !== null))].slice(0, 20), elements: [...new Set(here.map((a) => a[3]).filter((x) => x !== null))].slice(0, 20).map((x) => `#${x}`) }];
    });
  }
  const forAgent = (rv, p) => ({
    id: p.id,
    title: p.title,
    ...(p.detail ? { detail: p.detail } : {}),
    found_by: p.who === 'you' ? 'the user' : p.who,
    ...(p.kind ? { element: { kind: p.kind, names: p.names.slice(0, 5), ...(p.html_id ? { id: p.html_id } : {}) } } : {}),
    instruction: p.note || null,
    conversation: p.thread.slice(-6).map(({ who, text: said }) => `${who === 'you' ? 'user' : who}: ${said}`),
    where: whereOf(rv, p),
    screens: new Set((p.left?.length ? p.left : p.at).filter((a) => inScope(p, a)).map(screenOf)).size,
    applies_to: p.scope === 'case' ? 'only this test case' : p.scope === 'template' ? 'this template, every case' : 'every template in "where"',
    sync_other_templates: !!p.sync,
    ...(p.verdict ? { last_check: p.verdict } : {}),
    ...(p.edits?.length ? { exact_changes: p.edits } : {}),
    ...talk.withIt(rv, p),
  });
  /** What the person can go on with, for an agent that has lost the id. */
  const openOnes = () =>
    list(store.ids().map(brief)).filter((b) => b && !b.closed && b.status !== 'approved').sort((a, b) => b.updated - a.updated).slice(0, 30).map((b) => ({ review: b.id, title: b.title, project: b.project, ...(b.branch ? { branch: b.branch } : {}), ...(b.session ? { session: b.session } : {}), status: b.drawing ? 'drawing' : b.status, templates: b.templates }));

  async function read(args) {
    if (!args.review && !args.id) {
      const free = () => store.ids().map(brief).filter((b) => isFree(b));
      const ms = waitFor(args);
      if (ms) await until(LIST, () => free().length > 0, ms, args.gone);
      if (args.gone?.()) return {};
      const todo = free().map((b) => ({ review: b.id, title: b.title, tasks: b.problems.filter((p) => p.state === 'sent').map((p) => p.title), ...(b.unheard ? { messages: b.unheard } : {}) }));
      return { ...(todo.length ? { to_do: todo } : {}), reviews: openOnes(), next: todo.length ? 'Nobody has picked up what is in "to_do": take one by reading it with its "review".' : 'This is the session: read again with "review" set to the one you are working on, or with "wait" to take what nobody has picked up.' };
    }
    const rv = get(String(args.review ?? args.id));
    meet(rv, args);
    const ms = waitFor(args);
    if (ms) {
      heard(rv, 1);
      try {
        await until(rv, () => rv.gone || !rv.drawing && (rv.status !== 'reviewing' || !!rv.closed || talk.unheard(rv).length > 0), ms, args.gone);
      } finally {
        heard(rv, -1);
      }
      if (args.gone?.()) return {};
      if (rv.gone) get(rv.id);
    }
    const mine = rv.problems.filter((p) => ['sent', 'working'].includes(p.state));
    if (rv.status === 'sent') {
      mine.forEach((p) => p.state === 'sent' && ((p.state = 'working'), (p.updated = Date.now())));
      if (mine.length) changed(rv);
    }
    const heardNow = talk.hear(rv);
    if (heardNow.messages) changed(rv, true, true);
    const settled = rv.problems.filter((p) => p.state === 'settled');
    const undecided = rv.problems.filter((p) => ['new', 'check', 'queued'].includes(p.state) && !p.change);
    const next = rv.drawing
      ? 'The screens are still being drawn. Read again in a moment.'
      : rv.closed?.by
        ? `A newer review of the same emails took its place: ${rv.closed.by}.`
      : rv.closed && !mine.length
        ? 'The user archived this review without approving. Leave these emails as they are, unless they ask you to go on.'
      : rv.status === 'approved'
        ? 'Approved: this email is done. Nothing more to change.'
        : rv.status === 'sent'
          ? 'Fix each one in its file (the same edit in every template it names). For a big one, say so first with email_review_update and "working". Then call email_review_update once with "done": [{ id, reply, check }], so the user sees before and after.'
          : 'The user hasn’t sent anything yet. Ask them to, or read again with "wait": 120.';
    return {
      review: rv.id,
      status: rv.drawing ? 'drawing' : rv.closed && (rv.closed.by || !mine.length) ? 'closed' : rv.status,
      round: rv.round,
      ...heardNow,
      fixes: rv.status === 'sent' ? mine.filter((p) => p.who !== 'you').map((p) => forAgent(rv, p)) : [],
      pins: rv.status === 'sent' ? mine.filter((p) => p.who === 'you').map((p) => ({ ...forAgent(rv, p), at: p.pin })) : [],
      ...(rv.status === 'sent' && mine.some((p) => p.edits?.length) ? { about_exact_changes: 'The user tried these in the Inspector and wants exactly this: make them in the code, the same in every place "applies_to" names. Lines are of the email as it was in this round (for a .mah file, of the HTML compiled from it).' } : {}),
      ignored: settled.filter((p) => p.decision === 'fine').map((p) => ({ id: p.id, title: p.title, rule: p.rule, elements: p.names.slice(0, 5) })),
      settled: settled.filter((p) => p.decision !== 'fine' && p.how !== 'old').map((p) => ({ id: p.id, title: p.title })),
      undecided: undecided.slice(0, 40).map((p) => ({ id: p.id, title: p.title, state: p.state, ...(p.snoozed ? { snoozed: true } : {}) })),
      approved_templates: rv.approved.map((t) => rv.templates[t].path),
      next: heardNow.messages ? `The user wrote to you ("messages"). Answer with email_review_update and "message"; "message_show" points at something in the email. Open the "pictures": they are files. If they want something changed, edit the files and send "done": [] with your answer, so that every screen is drawn again and they see before and after. ${rv.status === 'reviewing' ? 'Then read again with "wait": 120.' : `Besides: ${next}`}` : next,
    };
  }

  /** Found by the agent, with nothing to see: no thing in the email, no mark, no picture. */
  const wordsOnly = (rv) => rv.problems.filter((p) => p.who === 'agent' && p.state !== 'settled' && !p.show && !p.thread.some((m) => m.show) && p.at.every((a) => a[3] === null)).map((p) => p.id);
  const seenOf = (rv) => {
    const blind = rv.drawing ? [] : wordsOnly(rv);
    const wide = rv.drawing ? [] : untagged(rv);
    return {
      ...(wide.length ? { in_every_case: `${wide.join(', ')}: shown as a problem of every test case, as you named none. If one is only in some, say which, and it opens there: email_review_update with "say": [{ "id": "${wide[0]}", "cases": ["${rv.templates[rv.problems.find((p) => p.id === wide[0]).at[0][0]].cases.at(-1).label.replace(/"/g, '')}"] }].` } : {}),
      ...(blind.length ? { only_words: `The user can't see where ${blind.join(', ')} ${blind.length === 1 ? 'is' : 'are'}: point at it with email_review_update and "say": [{ "id": "${blind[0]}", "show": [{ "element": …, "label": … }] }].` } : {}),
      ...(rv.notShown?.length && !rv.drawing ? { not_shown: rv.notShown } : {}),
      ...(talk.unheard(rv).length ? { new_messages: 'The user wrote to you meanwhile: read them with email_review_read.' } : {}),
    };
  };
  const summaryOf = (rv, url, screens) => {
    const lost = rv.findings.filter((f) => f.found === false && !rv.problems.some((p) => p.finding !== undefined && rv.findings[p.finding] === f));
    return {
      review: rv.id,
      url,
      round: rv.round,
      status: rv.drawing ? 'drawing' : rv.status,
      ...(screens ? { screens } : {}),
      ...(rv.progress ? { progress: `${rv.progress.done} of ${rv.progress.total} emails drawn` } : {}),
      problems: rv.problems.filter((p) => p.state !== 'settled' && !p.change).slice(0, 60).map((p) => ({ id: p.id, title: p.title, found_by: p.who === 'you' ? 'the user' : p.who, screens: new Set(p.at.map(screenOf)).size, ...caseTag(rv, p), state: p.state, link: `${url}#v=problem&p=${p.id}`, ...(p.verdict ? { check: p.verdict } : {}) })),
      ...(rv.round > 1 ? { also_changed: rv.problems.filter((p) => p.change && p.round === rv.round).slice(0, 20).map((p) => ({ id: p.id, title: p.title, screens: new Set(p.at.map(screenOf)).size })) } : {}),
      ...(lost.length && !rv.drawing ? { not_found: lost.map((f) => `${f.title}: ${f.problem ?? (f.check ? 'the check holds everywhere, or the element isn’t there' : 'no such element in these inboxes')}`) } : {}),
      ...seenOf(rv),
      next: `${isSeen() ? `The user has the session open and sees it there already (${url}).` : `Give the user this link: ${url} .`} When you write to them about one problem, give its own "link": it opens with the place marked. Then call email_review_read with "review": "${rv.id}" and "wait": 120 until they have sent their decisions.`,
    };
  };

  /** No longer in memory; whoever waits for it looks again. */
  const forget = (id) => {
    for (const map of [open, briefs, agents]) map.delete(id);
    for (const key of [...rounds.keys()]) if (key.startsWith(`${id}/`)) rounds.delete(key);
    wakeUp(id);
    listChanged();
  };
  const clear = createClear({
    store, Refused, get, roundOf, rounds, changed, forget, create, linkOf,
    all: () => store.ids().map(get),
    /** Nothing is being drawn in them or added to them. */
    async settledDown(list_, ms) {
      const busy = Promise.all(list_.flatMap((rv) => [drawing.get(rv.id), lanes.get(rv.id)]));
      let timer;
      const late = await Promise.race([busy.then(() => false), new Promise((ok) => (timer = setTimeout(ok, ms, true)))]);
      clearTimeout(timer);
      if (late) throw new Refused('Screens are still being drawn: try again in a minute. Nothing was deleted.');
    },
  });

  /** The MCP tools; what they answer is JSON. */
  const tools = {
    async email_review_create(args, base) {
      const { rv, screens, joined } = await create(args, base);
      return { ...(joined ? { joined: 'These emails were in the session already: this is that review, with what was decided in it.' } : {}), ...summaryOf(rv, linkOf(rv, base), screens) };
    },
    email_review_read: (args) => read(args),
    email_review_tasks: (args, base) => tasks(args, base),
    email_review_clear: (args, base) => clear(args, base),
    async email_review_update(args, base) {
      const { rv, only } = await update(args, base);
      if (only) return { review: rv.id, status: rv.status, working: rv.problems.filter((p) => p.state === 'working').map((p) => p.id), ...seenOf(rv) };
      return summaryOf(rv, linkOf(rv, base));
    },
  };

  /* ---------- what the person does ---------- */

  const problemOf = (rv, b) => {
    const p = rv.problems.find((q) => q.id === b.id);
    if (!p) throw new Refused('That problem isn’t there any more.');
    return p;
  };
  const remember = (rv, p, on) => {
    if (p.change || p.who === 'you' || p.rule === 'error') return;
    const all = store.fine();
    for (const t of new Set(p.at.filter((a) => inScope(p, a)).map((a) => a[0]))) {
      const mine = (all[rv.templates[t].path] ??= {});
      for (const name of p.names.length ? p.names : ['']) {
        const key = fineKey(p.who === 'agent' ? p.rule || p.title : p.key, name);
        if (on) mine[key] = Date.now();
        else delete mine[key];
      }
    }
    store.saveFine(all);
  };
  const scopes = ['all', 'template', 'case'];
  /** What the person changed in the Inspector, as the agent gets it. */
  const editsOf = (given) =>
    list(given)
      .slice(0, 80)
      .flatMap((e) => (e && typeof e === 'object' && text(e.what, 20) ? [{ what: text(e.what, 20), element: text(e.element, 200), ...(text(e.media, 200) ? { media: text(e.media, 200) } : {}), ...(Number.isInteger(e.line) ? { line: e.line } : {}), ...(text(e.property, 60) ? { property: text(e.property, 60) } : {}), from: text(e.from, 2000) || null, to: text(e.to, 2000) || null }] : []));
  const changesText = (edits) => `Change ${[...new Set(edits.map((e) => e.property || e.what))].slice(0, 3).join(', ')} of ${edits[0].element}`;
  const ACTIONS = {
    /** fix (with how, and where) or fine; null takes it back. */
    decide(rv, b) {
      const p = problemOf(rv, b);
      if (['sent', 'working'].includes(p.state)) throw new Refused('Your agent has this one already.');
      if (p.decision === 'fine' && b.decision !== 'fine') remember(rv, p, false);
      if (scopes.includes(b.scope)) p.scope = b.scope;
      if (b.from) p.from = { t: Number(b.from.t) || 0, c: Number(b.from.c) || 0 };
      p.sync = !!b.sync;
      delete p.snoozed;
      p.decision = ['fix', 'fine'].includes(b.decision) ? b.decision : null;
      p.unread = false;
      if (p.decision !== 'fix' || p.state !== 'queued') for (const k of ['edits', 'tags', 'pictures']) delete p[k];
      if (p.decision === 'fix') {
        p.note = text(b.note);
        if (b.edits !== undefined) p.edits = editsOf(b.edits);
        if (b.tags !== undefined) p.tags = talk.tagsOf(rv, b.tags);
        if (b.pictures !== undefined) p.pictures = talk.picturesOf(rv, b.pictures);
        p.state = 'queued';
        p.before = p.left?.length ? p.left : p.at;
      } else if (p.decision === 'fine') {
        settle(p, 'fine');
        remember(rv, p, true);
      } else p.state = p.verdict ? 'check' : 'new';
      p.updated = Date.now();
    },
    settle(rv, b) {
      const p = problemOf(rv, b);
      if (p.state !== 'settled') settle(p, 'good');
    },
    unsettle(rv, b) {
      const p = problemOf(rv, b);
      if (p.state !== 'settled') return;
      if (p.decision === 'fine') {
        remember(rv, p, false);
        p.decision = null;
      }
      p.state = p.was && p.was !== 'settled' && p.was !== 'queued' ? p.was : p.verdict ? 'check' : 'new';
      // What the agent had when it was settled is done with once the next round came.
      if (['sent', 'working'].includes(p.state) && rv.status !== 'sent') p.state = p.verdict ? 'check' : 'new';
      p.how = undefined;
      p.updated = Date.now();
    },
    /** One, or every one that waits. */
    seen(rv, b) {
      for (const p of b.all ? rv.problems.filter((q) => ['new', 'check'].includes(q.state)) : [problemOf(rv, b)]) p.unread = !!b.unread;
    },
    /** For later: one, or every one that waits. `until`: when it comes back; none: when the person says so. */
    snooze(rv, b) {
      const all = b.all ? rv.problems.filter((q) => ['new', 'check'].includes(q.state) && !q.snoozed) : [problemOf(rv, b)];
      if (!all.length || all.some((p) => !['new', 'check'].includes(p.state))) throw new Refused('Only what waits for you can be snoozed.');
      const until = Number(b.until) > Date.now() ? Number(b.until) : true;
      for (const p of all) Object.assign(p, { snoozed: until, unread: false });
    },
    unsnooze(rv, b) {
      for (const p of b.all ? rv.problems : [problemOf(rv, b)]) delete p.snoozed;
    },
    /** A comment on a place in an email. */
    pin(rv, b) {
      const edits = editsOf(b.edits);
      const [tags, pictures] = [talk.tagsOf(rv, b.tags), talk.picturesOf(rv, b.pictures)];
      const said = text(b.text) || (edits.length ? changesText(edits) : pictures.length ? 'As in the picture' : '');
      if (!said) throw new Refused('Write what should change.');
      const [t, c] = [Number(b.t), Number(b.c)];
      if (!rv.templates[t]?.cases[c] || !rv.clients.includes(b.client)) throw new Refused('That screen isn’t in this review.');
      const n = Number.isInteger(b.n) ? b.n : null;
      const p = addProblem(rv, { key: `pin|${rv.count + 1}`, rule: 'comment', title: said.split('\n')[0].slice(0, 160), who: 'you', severity: 'medium', kind: text(b.kind, 20), names: b.name ? [text(b.name, 80)] : [], ...(b.html_id ? { html_id: text(b.html_id, 80) } : {}), at: [[t, c, b.client, n, Number.isInteger(b.line) ? b.line : null, 0]], details: [text(b.about, 300)], scope: scopes.includes(b.scope) ? b.scope : 'template', from: { t, c }, sync: !!b.sync, note: said, ...(edits.length ? { edits } : {}), ...(tags.length ? { tags } : {}), ...(pictures.length ? { pictures } : {}), pin: { client: b.client, dark: !!b.dark, x: Math.round(Number(b.x) || 0), y: Math.round(Number(b.y) || 0), ...(b.about ? { about: text(b.about, 300) } : {}) } }, 'queued');
      Object.assign(p, { decision: 'fix', unread: false, before: p.at });
    },
    drop(rv, b) {
      const p = problemOf(rv, b);
      if (p.who !== 'you' || p.state !== 'queued' || p.thread.length) throw new Refused('Only a comment you haven’t sent can be taken away.');
      rv.problems.splice(rv.problems.indexOf(p), 1);
    },
    /** To the agent at once, about anything. */
    say(rv, b) {
      talk.write(rv, b);
    },
    heard(rv) {
      for (const m of rv.talk ?? []) delete m.unread;
    },
    send(rv) {
      const all = rv.problems.filter((p) => p.state === 'queued');
      if (!all.length) throw new Refused('Nothing to send yet: choose Fix on a problem, or comment on an email.');
      for (const p of all) {
        p.state = 'sent';
        tell(p, 'you', p.note || (p.edits?.length ? 'Please change it like this.' : 'Please fix this.'), rv.round, { ...(p.edits?.length ? { edits: p.edits } : {}), ...(p.tags?.length ? { tags: p.tags } : {}), ...(p.pictures?.length ? { pictures: p.pictures } : {}) });
      }
      rv.status = 'sent';
      rv.sentAt = Date.now();
      writeReviewFile(rv);
    },
    /** Archived: out of the way. What was sent goes on; news from the agent, or `reopen`, brings it back. */
    close(rv) {
      rv.closed = { at: Date.now() };
    },
    reopen(rv) {
      delete rv.closed;
    },
    about(rv, b) {
      if (text(b.title, 120)) rv.title = text(b.title, 120);
      if (text(b.project, 60)) rv.project = text(b.project, 60);
    },
    approve(rv, b) {
      const t = b.t === undefined || b.t === null ? null : Number(b.t);
      if (b.undo) rv.approved = t === null ? [] : rv.approved.filter((q) => q !== t);
      else rv.approved = t === null ? rv.templates.map((_, i) => i) : [...new Set([...rv.approved, t])];
      rv.status = rv.approved.length === rv.templates.length ? 'approved' : rv.problems.some((p) => ['sent', 'working'].includes(p.state)) ? 'sent' : 'reviewing';
      writeReviewFile(rv);
    },
  };

  /** The same review as a file of src/review's kind: its comments open in the editor too. */
  function writeReviewFile(rv) {
    const comments = rv.problems
      .filter((p) => p.decision === 'fix' && p.state !== 'settled')
      .map((p) => {
        const [t, c, client] = p.at[0] ?? [0, 0, ''];
        const box = rv.inboxes.find((i) => i.id === client);
        return { id: p.id, text: [p.title, p.note !== p.title && p.note].filter(Boolean).join('\n'), at: p.updated, view: { case: rv.templates[t]?.cases[c]?.label ?? '', name: box?.name ?? '', id: client, width: box?.device === 'phone' ? 'mobile' : 'desktop', dark: !!p.pin?.dark }, path: '', tag: '', quote: p.names[0] ?? '', x: 0, y: 0 };
      });
    const file = { mahmail: 'review', v: 1, deck: rv.id, title: rv.title, by: 'You', at: Date.now(), verdict: rv.status === 'approved' ? 'approve' : 'changes', comments };
    fs.writeFileSync(path.join(dir, rv.id, `${rv.title.replace(/[^\w.-]+/g, '-').slice(0, 60)}.review.json`), JSON.stringify(file, null, 1), { mode: 0o600 });
  }

  /* ---------- the page's side ---------- */

  /** Everything the page shows; each screen of the round as `[look, height, clip size, cut]`. */
  function forPage(rv) {
    const r = roundOf(rv, rv.round);
    const cells = {};
    for (const [key, u] of Object.entries(r?.units ?? {})) cells[key] = u.pending ? { pending: true } : u.error ? { error: u.error } : { same: u.same, notes: u.notes, s: Object.fromEntries(u.screens.map((s) => [s.client, [s.look, s.height, s.clip?.size ?? 0, s.clip?.cut ?? 0]])) };
    const { findings, done: _done, notShown: _not, templates, ...rest } = rv;
    const about = (p) => {
      const check = findings[p.finding]?.check;
      return check ? { prop: check.gap ? 'gap-below' : String(check.property) } : {};
    };
    return { ...rest, problems: rv.problems.map((p) => ({ ...p, ...about(p) })), templates: templates.map((t) => ({ name: t.name, path: t.path, cases: t.cases.map((c) => c.label) })), cells, findings: findings.filter((f) => f.found === false).map((f) => ({ title: f.title, problem: f.problem })), options: store.options() };
  }

  const shots = new Map();
  async function shot(rv, n, t, c, client, dark, ext, base, left, part = 0) {
    const u = roundOf(rv, n)?.units[`${t},${c}`];
    // `width:390`: the email as written, as wide as one of the inboxes: what Gmail cuts off is shown from it.
    if (!u || !(rv.clients.includes(client) || rv.inboxes.some((b) => client === `width:${b.width}`))) throw new Refused('No such screen.');
    // 4: what the map of a picture has in it. Another number, and those kept are made again.
    const key = JSON.stringify([4, u.base, u.extra, u.case, u.values, client, dark]);
    const [png, json] = ['png', 'json'].map((e) => store.pictureFile(rv.id, key, e));
    // Once more when the one who asked first has left, and the job with them.
    while (!fs.existsSync(png) || !fs.existsSync(json)) {
      if (left()) return null;
      let job = shots.get(png);
      if (!job) {
        const waiting = [left];
        job = Object.assign(
          queue.add(
            async () => {
              const input = inputOf(rv, u);
              if (client === CLASSIC) {
                const o = classic();
                if (!o || !(await o.can())) throw new Refused('No Classic Outlook here. It needs Outlook on a Windows PC, with mahMail’s worker running (Settings → Emulators).');
                const { data } = await ask('parcel', { input, args: {} }, base);
                const image = await o.draw(data);
                // Where things are in Word's drawing nobody knows: about as high as in the email as written.
                const plain = (await ask('scene', { input, args: { clients: ['width:820'] } }, base)).data;
                const size = { width: image.readUInt32BE(16), height: image.readUInt32BE(20) };
                store.savePicture(png, image);
                return store.savePicture(json, JSON.stringify({ ...plain, client, label: 'Classic Outlook', about: true, ...size, notes: [], clip: undefined, items: plain.items.map((i) => ({ ...i, box: [i.box[0], i.box[1] * (size.height / plain.height), i.box[2], i.box[3] * (size.height / plain.height)] })), gaps: [], edges: [] }));
              }
              const { data, image, images } = await ask('scene', { input, args: { clients: [client], dark } }, base);
              images.slice(1).forEach((more, i) => store.savePicture(store.pictureFile(rv.id, key, `${i + 1}.png`), more));
              store.savePicture(json, JSON.stringify(data));
              return store.savePicture(png, image);
            },
            { soon: true, left: () => waiting.every((gone) => gone()) },
          ),
          { waiting },
        );
        shots.set(png, job);
        job.then(() => shots.delete(png), () => shots.delete(png));
      }
      if (!job.waiting.includes(left)) job.waiting.push(left);
      await job;
    }
    const file = ext === 'json' ? json : part ? store.pictureFile(rv.id, key, `${part}.png`) : png;
    if (!fs.existsSync(file)) throw new Refused('No such screen.');
    return fs.promises.readFile(file);
  }

  /** For the next snoozed problem. Looked at every minute at least: a computer that slept has missed it. */
  function setAlarm() {
    clearTimeout(alarm);
    const next = Math.min(...[...briefs.values()].map((b) => b.wakes));
    if (next < Infinity) alarm = setTimeout(ring, Math.min(60_000, Math.max(0, next - Date.now()))).unref();
  }
  function ring() {
    for (const [id, b] of briefs) {
      if (b.wakes > Date.now()) continue;
      const rv = open.get(id) ?? placed(store.load(id));
      briefs.delete(id);
      const due = rv?.problems.filter((p) => p.snoozed <= Date.now() && p.snoozed !== true) ?? [];
      if (!due.length) continue;
      open.set(id, rv);
      for (const p of due) {
        delete p.snoozed;
        Object.assign(p, { unread: true, updated: Date.now() });
      }
      changed(rv);
    }
    setAlarm();
  }

  function brief(id) {
    let b = briefs.get(id);
    if (!b) {
      const rv = open.get(id) ?? placed(store.load(id));
      if (!rv) return null;
      const wakes = Math.min(...rv.problems.map((p) => (typeof p.snoozed === 'number' ? p.snoozed : Infinity)));
      briefs.set(id, (b = { ...briefOf(rv), heard: rv.heard, wakes }));
      if (wakes < Infinity) setAlarm();
    }
    const { heard: last, wakes: _wakes, ...rest } = b;
    return { ...rest, ...presence({ id, heard: last }) };
  }

  /** The example's agent, when it is spoken to. */
  function standIn(rv) {
    const { messages } = talk.hear(rv);
    if (!messages) return;
    talk.say(rv, { who: 'agent', unread: true, text: example.reply(messages) });
    changed(rv);
  }

  /** Requests of the page. `send(status, json)`, `body()`. */
  async function handle(req, res, { url, base, sendJson, readJson }) {
    const parts = url.pathname.split('/').slice(3).map(decodeURIComponent);
    const post = req.method === 'POST';
    // `wait=0`: a tab nobody looks at, which holds no connection.
    const ms = url.searchParams.get('wait') === '0' ? 0 : 25000;
    if (!parts[0]) {
      looked = Date.now();
      const since = url.searchParams.get('since');
      if (since !== null) await until(LIST, () => LIST.rev !== Number(since), ms, () => res.destroyed);
      if (res.destroyed) return undefined;
      const { rev } = LIST;
      return sendJson(res, 200, since !== null && rev === Number(since) ? { rev, same: true } : { rev, reviews: store.ids().map(brief).filter(Boolean).sort((a, b) => b.updated - a.updated), options: store.options() });
    }
    if (parts[0] === 'project' && post) {
      const b = await readJson(req);
      const [from, to] = [text(b.from, 60), text(b.to, 60)];
      if (!from || !to) throw new Refused('A project needs a name.');
      const projects = { ...store.options().projects };
      for (const id of store.ids()) {
        if (brief(id)?.project !== from) continue;
        const rv = get(id);
        rv.project = to;
        // The next review of these emails goes there too.
        if (rv.root) projects[rv.root] = to;
        changed(rv, true, true);
      }
      store.saveOptions({ ...store.options(), projects });
      return sendJson(res, 200, {});
    }
    if (parts[0] === 'options' && post) {
      const b = await readJson(req);
      const options = { ...store.options(), ...(typeof b.autoSettle === 'boolean' ? { autoSettle: b.autoSettle } : {}) };
      store.saveOptions(options);
      open.forEach((rv) => changed(rv, false, true));
      return sendJson(res, 200, options);
    }
    if (parts[0] === 'example' && post) {
      const { rv } = await create({ ...example.write(path.join(dir, 'example')), example: true }, base);
      return sendJson(res, 200, { id: rv.id });
    }
    const rv = get(parts[0]);
    wake(rv, base);
    if (parts[1] === 'shot') {
      const m = /^(light|dark)(?:\.(\d{1,2}))?\.(png|json)$/.exec(parts[6] || '');
      if (!m) throw new Refused('No such screen.');
      const bytes = await shot(rv, Number(parts[2]), Number(parts[3]), Number(parts[4]), parts[5], m[1] === 'dark', m[3], base, () => res.destroyed, Number(m[2] ?? 0));
      if (!bytes || res.destroyed) return undefined;
      res.writeHead(200, { 'Content-Type': m[3] === 'png' ? 'image/png' : 'application/json; charset=utf-8', 'Content-Length': bytes.length, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      return res.end(bytes);
    }
    if (parts[1] === 'email' && !post) {
      const u = roundOf(rv, Number(parts[2]))?.units[`${Number(parts[3])},${Number(parts[4])}`];
      if (!u) throw new Refused('No such email.');
      return sendJson(res, 200, inputOf(rv, u));
    }
    if (parts[1] === 'shown' && !post) {
      const file = store.shownFile(rv.id, parts[2] || '');
      if (!file || !fs.existsSync(file)) throw new Refused('No such picture.');
      const bytes = await fs.promises.readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).slice(1)], 'Content-Length': bytes.length, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      return res.end(bytes);
    }
    if (!post) {
      const since = url.searchParams.get('since');
      if (since !== null) await until(rv, () => rv.rev !== Number(since), ms, () => res.destroyed);
      if (res.destroyed) return undefined;
      return sendJson(res, 200, since !== null && rv.rev === Number(since) ? { rev: rv.rev, same: true } : forPage(rv));
    }
    const b = await readJson(req);
    if (parts[1] === 'picture') return sendJson(res, 200, { file: talk.keepPicture(rv, b.data) });
    if (parts[1] === 'answer') {
      if (!rv.example) throw new Refused('Only the example has an agent that answers by itself.');
      if (rv.status !== 'sent') throw new Refused('Send something to the agent first.');
      const given = await read({ review: rv.id });
      const all = [...given.fixes, ...given.pins];
      await new Promise((ok) => setTimeout(ok, 1500));
      await update({ review: rv.id, ...example.answer(path.join(dir, 'example'), all, rv.round) }, base);
      return sendJson(res, 200, {});
    }
    if (parts[1] === 'remove') {
      if (rv.drawing) throw new Refused('It is still being drawn.');
      rv.gone = true;
      forget(rv.id);
      store.remove(rv.id);
      return sendJson(res, 200, {});
    }
    const act = Object.hasOwn(ACTIONS, parts[1]) ? ACTIONS[parts[1]] : null;
    if (!act) throw new Refused(`No "${parts[1]}" here.`);
    const quiet = ['seen', 'heard', 'about', 'close', 'reopen', 'snooze', 'unsnooze'].includes(parts[1]);
    /** Says nothing about what was decided. */
    const aside = quiet || parts[1] === 'say';
    act(rv, b && typeof b === 'object' ? b : {});
    if (!aside) delete rv.closed;
    if (!aside && rv.status === 'approved' && parts[1] !== 'approve') rv.status = 'reviewing';
    changed(rv, true, quiet);
    if (rv.example && parts[1] === 'say') setTimeout(() => standIn(rv), 1500).unref();
    return sendJson(res, 200, { rev: rv.rev });
  }

  return { tools, handle, idle: () => Promise.all(drawing.values()), stats: queue.stats };
}

/* ---------- what an agent is told ---------- */

const CHECK = { type: 'object', description: 'How mahMail can tell it is right: a rule of email_check, such as { "gap": ["Your plan is ready", "button"], "equals": 24 } or { "item": "button", "property": "corners", "equals": 8 }. With it the page says "fixed on 238 of 240 screens"; without it, only whether it changed.' };
const FINDINGS = {
  type: 'array',
  description: 'What you found yourself. One per problem: it is looked for on every screen, or only in the "cases" you name. Always say where, with "element" or "show": the user looks at the email, not at a description. mahMail adds its own (clipped by Gmail, missing alt text, tiny text, corners that don’t show, leftover Velocity, odd ones out).',
  items: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Short and concrete: "Gap above the button is 56 px".' },
      element: { type: ['string', 'number'], description: 'What it is about: button "Review plan", "Some words", css:.cta. Names work for every case; numbers don’t.' },
      show: SHOW,
      detail: { type: 'string' },
      check: CHECK,
      severity: { type: 'string', enum: ['high', 'medium', 'low'] },
      path: { type: 'string', description: 'Only in this template.' },
      cases: { type: 'array', items: { type: 'string' }, description: 'The test cases it is in, by name. Always say them when it isn’t in all: the user sees them on the problem, and it opens in the first of them. Left out: it counts for every case.' },
      clients: { type: 'array', items: { type: 'string' }, description: 'Only in these inboxes.' },
      rule: { type: 'string', description: 'A short name that stays the same, so that "Fine" is remembered.' },
    },
    required: ['title'],
  },
};
const SESSION = { type: 'string', description: 'What you are working on, in a few words ("Fix the button spacing"): the user may have several agents at work.' };
const SPECS = (clients) => [
  {
    name: 'email_review_create',
    title: 'Review emails with the user',
    description: 'Puts emails into the one session the user has with all agents (emails that are there already are joined, not opened twice). Opens a review of one or many emails for the user: every template × test case × inbox is drawn, the same problem is listed once, and the user says what to fix, what is fine, and comments on the emails. Give them the "url" it answers, then email_review_read.',
    props: {
      path: { type: 'string', description: 'Absolute path of one email (.html, .vm, .mah).' },
      templates: { type: 'array', description: 'Or several: [{ "path": "/emails/a.vm", "data": "/data/a.xml", "derived": "/data/derived.vm", "cases": "all" }, …]. What they share can stand beside it.', items: { type: 'object', properties: { path: { type: 'string' }, data: { type: 'string' }, derived: { type: 'string' }, cases: { type: ['array', 'string'] } }, required: ['path'] } },
      data: { type: 'string', description: 'Absolute path of the .json or .xml values.' },
      derived: { type: 'string', description: 'Absolute path of a .vm file of #set lines to run first.' },
      cases: { type: ['array', 'string'], items: { type: ['object', 'string'] }, description: 'Test cases: "all" (every record of an .xml; the default), record names, or [{ "name": "No savings", "values": { "savings": 0 } }, { "name": "Gold", "data": "/data/gold.json" }]. "values" win over the data; null means there is no such value.' },
      clients,
      findings: FINDINGS,
      title: { type: 'string', description: 'What these emails are, so the user can tell it from other reviews.' },
      project: { type: 'string', description: 'Reviews of one project are shown together. Default: the repository or folder the emails are in.' },
      session: SESSION,
      auto: { type: 'boolean', description: 'false: only your findings, not mahMail’s own. Default true.' },
      before_id: { type: 'string', description: 'An earlier review: goes on with it, as email_review_update does.' },
    },
    writes: false,
  },
  {
    name: 'email_review_read',
    title: 'What the user decided',
    description: 'What to do: "fixes" and "pins" (the user’s own comments), each with its files, lines, elements, cases, inboxes and instruction; "ignored" is fine as it is, leave it. With "sync_other_templates" the same belongs in templates outside this review too. Where there are "exact_changes", the user tried them out: make exactly those. Reading it shows the user that you are working on it. "messages" is what the user wrote to you, at any time: with what they tagged ("about") and pictures they pasted (files to open). "wait" ends when one comes. Without "review" it is the whole session: every open review, and "to_do", what the user sent and no agent has picked up ("wait" ends when there is something).',
    props: { review: { type: 'string', description: 'The id from email_review_create.' }, session: SESSION, wait: { type: 'number', description: 'Seconds to wait for the user to send (at most 300). Default 0.' } },
    writes: false,
  },
  {
    name: 'email_review_tasks',
    title: 'Add or remove tasks',
    description: 'Adds tasks to the session while it is open, or takes back your own, without drawing the emails again. Each is looked for on every screen of its email and the user decides on it. An email that isn’t in the session yet is put there.',
    props: {
      add: FINDINGS,
      remove: { type: 'array', description: 'Tasks of agents that no longer matter: [{ "review": "…", "id": "P4", "why": "The same as P2" }].', items: { type: 'object', properties: { review: { type: 'string' }, id: { type: 'string' }, why: { type: 'string' } }, required: ['id'] } },
      review: { type: 'string', description: 'Which review. Left out: the one that has the email ("path").' },
      path: { type: 'string', description: 'The email the tasks are about, where they don’t say it themselves.' },
      data: { type: 'string', description: 'For an email that is new in the session: its values, as in email_review_create.' },
      cases: { type: ['array', 'string'], items: { type: ['object', 'string'] } },
      session: SESSION,
    },
    writes: false,
  },
  {
    name: 'email_review_update',
    title: 'Say what you fixed',
    description: 'After editing the files: draws every screen again, checks each fix, finds what else changed, and shows the user before and after. Answers with what is fixed, what is still there and what changed besides: put that right before you tell the user it is done.',
    props: {
      review: { type: 'string' },
      done: { type: 'array', description: 'Each with the id from email_review_read and a reply for the user: [{ "id": "P1", "reply": "24 px on phones, 40 on desktop", "check": {…} }]. Left out: everything you were sent.', items: { type: 'object', properties: { id: { type: 'string' }, reply: { type: 'string' }, show: SHOW, check: CHECK }, required: ['id'] } },
      say: { type: 'array', description: 'To explain or point something out on a problem without drawing anything again: [{ "id": "P3", "text": "It is this line", "show": [{ "element": "Retirement age", "label": "This one" }] }]. "cases" says which test cases a problem of yours is in, if not all.', items: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' }, show: SHOW, cases: { type: 'array', items: { type: 'string' } } }, required: ['id'] } },
      working: { type: 'array', items: { type: 'string' }, description: 'Ids you have begun with. Alone (without "done") nothing is drawn: the user only sees that you are on them.' },
      findings: FINDINGS,
      summary: { type: 'string', description: 'One or two sentences about this round.' },
      message: { type: 'string', description: 'To the user, in the conversation about the whole review: an answer to their "messages", or a question. Alone, nothing is drawn.' },
      message_show: SHOW,
    },
    required: ['review'],
    writes: false,
  },
  CLEAR_SPEC(SESSION),
];

module.exports = { createReviews, REVIEW_SPECS: SPECS };
