'use strict';

/**
 * What a person and the agent say to each other about the whole review, at any
 * time and as often as they like: words, with what they are about (`tags`: a
 * template, test case, inbox, problem or a thing in an email) and pictures.
 * Comments and decisions carry the same tags and pictures.
 *
 * As kept, in `rv.talk`: `{ id, who, text, at, round, tags, pictures, show?,
 * from?, read? (by the agent), unread? (by the person) }`.
 */
const { MIME, kindOf } = require('./show.js');

const MOST = { tags: 20, pictures: 8, text: 8000, bytes: 12 * 1024 * 1024, kept: 400 };
const list = (v) => (Array.isArray(v) ? v : []);
const text = (v, most) => (typeof v === 'string' ? v.trim().slice(0, most) : '');

function createTalk({ store, Refused }) {
  const screenOf = (rv, a) => {
    const [t, c] = [Number(a?.t), Number(a?.c)];
    return rv.templates[t]?.cases[c] && rv.inboxes.some((b) => b.id === a.client) ? { t, c, client: a.client } : null;
  };

  /** One that was pasted or dropped: kept with the review, and named from then on. */
  function keepPicture(rv, data) {
    const bytes = Buffer.from(String(data ?? '').replace(/^data:[^,]*,/, ''), 'base64');
    if (bytes.length > MOST.bytes) throw new Refused(`That picture is over ${MOST.bytes / 1024 / 1024} MB.`);
    const kind = kindOf(bytes);
    if (!kind) throw new Refused('Only .png, .jpg, .webp and .gif pictures can be sent.');
    return store.putShown(rv.id, bytes, kind);
  }
  const picturesOf = (rv, given) => [...new Set(list(given).map(String))].filter((f) => store.hasShown(rv.id, f)).slice(0, MOST.pictures);

  /** Of what was tagged only what is in this review. */
  const tagsOf = (rv, given) =>
    list(given)
      .slice(0, MOST.tags)
      .flatMap((g) => {
        if (!g || typeof g !== 'object') return [];
        if (g.kind === 'template') return rv.templates[g.t] ? [{ kind: g.kind, t: Number(g.t) }] : [];
        if (g.kind === 'case') return rv.templates.some((t) => t.cases.some((c) => c.label === g.label)) ? [{ kind: g.kind, label: g.label }] : [];
        if (g.kind === 'inbox') return rv.inboxes.some((b) => b.id === g.client) ? [{ kind: g.kind, client: g.client }] : [];
        if (g.kind === 'problem') return rv.problems.some((p) => p.id === g.id) ? [{ kind: g.kind, id: g.id }] : [];
        const at = g.kind === 'element' && screenOf(rv, g);
        if (!at || !Array.isArray(g.box) || g.box.length !== 4) return [];
        return [{ kind: 'element', ...at, round: rv.round, n: Number.isInteger(g.n) ? g.n : null, line: Number.isInteger(g.line) ? g.line : null, what: text(g.what, 20) || 'place', name: text(g.name, 80), ...(g.html_id ? { html_id: text(g.html_id, 80) } : {}), box: g.box.map((v) => Math.round(Number(v) || 0)) }];
      });

  const say = (rv, one) => {
    const m = { id: `M${(rv.said = (rv.said ?? 0) + 1)}`, at: Date.now(), round: rv.round, text: '', tags: [], pictures: [], ...one };
    (rv.talk ??= []).push(m);
    if (rv.talk.length > MOST.kept) rv.talk.splice(0, rv.talk.length - MOST.kept);
    return m;
  };
  /** From the person. */
  function write(rv, b) {
    const [said, tags, pictures] = [text(b.text, MOST.text), tagsOf(rv, b.tags), picturesOf(rv, b.pictures)];
    if (!said && !tags.length && !pictures.length) throw new Refused('Write something first, or add a picture.');
    const from = b.from && screenOf(rv, b.from);
    return say(rv, { who: 'you', text: said, tags, pictures, ...(from ? { from } : {}) });
  }
  const unheard = (rv) => list(rv.talk).filter((m) => m.who === 'you' && !m.read);

  /* ---------- as the agent gets it ---------- */

  const screenWords = (rv, a) => ({ path: rv.templates[a.t].path, test_case: rv.templates[a.t].cases[a.c].label, client: a.client });
  function tagWords(rv, g) {
    if (g.kind === 'template') return { template: rv.templates[g.t].path };
    if (g.kind === 'inbox') return { client: g.client };
    if (g.kind === 'problem') return { problem: g.id, title: rv.problems.find((p) => p.id === g.id)?.title };
    if (g.kind === 'case') {
      const has = rv.templates.filter((t) => t.cases.some((c) => c.label === g.label));
      return { test_case: g.label, in: has.length === rv.templates.length ? 'every template' : has.map((t) => t.path) };
    }
    return { element: g.name ? (/^around "/.test(g.name) ? `${g.what} ${g.name}` : `${g.what} "${g.name}"`) : `the place at [${g.box.slice(0, 2)}]`, ...(g.html_id ? { id: g.html_id } : {}), ...(g.line !== null ? { line: g.line } : {}), ...screenWords(rv, g), box: g.box, ...(g.round === rv.round ? {} : { in_round: g.round }) };
  }
  /** Of a comment, a decision or a message. */
  const withIt = (rv, one) => ({
    ...(one.tags?.length ? { about: one.tags.map((g) => tagWords(rv, g)) } : {}),
    ...(one.pictures?.length ? { pictures: one.pictures.map((f) => store.shownFile(rv.id, f)) } : {}),
  });
  const forAgent = (rv, m) => ({ ...(m.who === 'agent' ? { from: 'you' } : {}), text: m.text, ...withIt(rv, m), ...(m.from ? { looking_at: screenWords(rv, m.from) } : {}) });
  /** What is new, and what was said just before; from then on it is read. */
  function hear(rv) {
    const fresh = unheard(rv);
    if (!fresh.length) return {};
    const before = rv.talk.slice(0, rv.talk.indexOf(fresh[0])).slice(-6);
    for (const m of fresh) m.read = Date.now();
    return { messages: fresh.map((m) => forAgent(rv, m)), ...(before.length ? { said_before: before.map((m) => forAgent(rv, m)) } : {}) };
  }

  return { keepPicture, picturesOf, tagsOf, say, write, unheard, withIt, hear };
}

module.exports = { createTalk, MIME };
