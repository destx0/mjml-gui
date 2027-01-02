/** Asks the X-ray about emails whose answers are known, and counts what it gets right. */
import { KNOCK_ON, campaign, editEmail, faults } from './edits.mjs';

const DESK = 0;
const PHONE = 1;
/** Clients, and which of a pair of lengths each should show. `plain`: as written, without an inbox's own changes. */
const VIEWS = [
  ['width:820', DESK, 'plain'],
  ['width:375', PHONE, 'plain'],
  ['gmail', DESK],
  ['gmail-app.iphone', PHONE],
  ['apple-mail', DESK],
  ['apple-mail.iphone', PHONE],
  ['outlook-com', DESK],
  ['outlook-mac', DESK],
  ['yahoo', DESK],
  ['aol', DESK],
  ['gmail-app', PHONE],
];

const SHRUNK = [['apple-mail.iphone', DESK], ['gmail-app.iphone', DESK], ['gmail-app', DESK], ['apple-mail', DESK]];

const near = (a, b, by = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= by;
const norm = (v) => String(v ?? 'none').toLowerCase();
/** `12 24` and `12.5 24` alike, `8 8 0 0` and `8` not. */
const same = (have, want) => {
  if (near(have, want)) return true;
  const [a, b] = [norm(have), norm(want)];
  if (a === b) return true;
  const [x, y] = [a.split(' '), b.split(' ')].map((l) => (l.every((v) => /^-?[\d.]+$/.test(v)) ? l.map(Number) : null));
  return !!x && !!y && x.length === y.length && x.every((v, i) => near(v, y[i]));
};
/** What one inbox does to every email, as its model has it: text in the Android app is 7% larger. */
const LARGER = { 'gmail-app': 1.0715 };
const GROWS = ['font-size', 'line-height', 'height'];
const sideOf = (v, side) => (Array.isArray(v) ? v[side] : v);

class Tally {
  constructor() {
    this.by = new Map();
    this.misses = [];
  }
  /** One answer: `test` is what was asked, `why` what came instead. */
  mark(test, ok, why, where = '') {
    const t = this.by.get(test) ?? this.by.set(test, { asked: 0, right: 0 }).get(test);
    t.asked++;
    if (ok) t.right++;
    else this.misses.push({ test, where, why: typeof why === 'function' ? why() : why });
    return ok;
  }
}

/** Runs `list` a few at a time. */
async function all(list, work, wide = 4) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: wide }, async () => {
    while (i < list.length) {
      const k = i++;
      out[k] = await work(list[k], k);
    }
  }));
  return out;
}

/** Each thing that should be there with the one that was found, and what nobody put there. */
function pairUp(email, items, side, phone = side === PHONE) {
  const left = new Set(items);
  const pairs = [];
  const gone = [];
  const byName = new Map(items.filter((i) => i.kind === 'text' || i.kind === 'button').map((i) => [i.name, i]));
  const byLine = new Map();
  for (const i of items) if (!(i.kind === 'text' || i.kind === 'button')) byLine.set(i.line, i);
  for (const t of email.things) {
    if (t.only !== undefined && t.only !== side) continue;
    // As wide as a phone's screen: that is the page's own colour there.
    if (t.mark === 'main' && phone) continue;
    const it = t.kind === 'text' || t.kind === 'button' ? byName.get(t.name) : byLine.get(email.lineOf(t.mark));
    if (!it) gone.push(t);
    else {
      pairs.push([t, it]);
      left.delete(it);
    }
  }
  // Gmail's own line under an email it cuts.
  return { pairs, gone, extra: [...left].filter((i) => !/^\[Message clipped\]/.test(i.name)) };
}

const show = (t, email) => `${t.kind} "${t.name}" line ${email.lineOf(t.mark)}${t.way ? ` (${t.way})` : ''}`;

export async function score({ ask, put, make, sizes, seed, quick = false, views = VIEWS, log = () => {} }) {
  const tally = new Tally();
  const times = [];
  const timed = async (what, tool, args) => {
    const t = performance.now();
    const a = await ask(tool, args);
    times.push({ what, tool, ms: Math.round(performance.now() - t) });
    return a;
  };

  for (const [k, [sections, velocity, fixed]] of sizes.entries()) {
    const email = make({ seed: seed * 100 + k, sections, velocity, fixed });
    const name = `${sections} sections${velocity ? ' + Velocity' : ''}${fixed ? ', made for desktops only' : ''}`;
    const file = put(`bench-${k + 1}`, email);
    const big = sections > 100;
    log(`\n${name}: ${(email.source.length / 1024).toFixed(0)} KB, ${email.source.split('\n').length} lines, ${email.things.length} things, ${email.gaps.length} known gaps`);
    const before = tally.misses.length;
    // A phone shrinks that one: every length is as on a desktop, in px of the email.
    const clients = fixed ? SHRUNK.filter(([c]) => views.some(([v]) => v === c)) : views.filter(([c]) => !big || !quick || /width|^gmail$/.test(c));

    await all(clients, async ([client, side, plain], i) => {
      const where = `${name}, ${client}`;
      const a = await timed(`${name}: first look`, 'email_find', { ...file, clients: [client] });
      if (a.error) return tally.mark('answers', false, a.error, where);
      tally.mark('answers', true);
      const { items } = a.data[0];
      const map = await ask('email_map', { ...file, clients: [client] });
      // An email the phone shrinks is laid out in whole dots of its screen: borders lose up to one each, a button made of them both.
      const shrunk = (map.data?.[0].scale ?? 1) < 0.995;
      const cut = map.data?.[0].warnings.some((w) => /clip/i.test(w));
      // Past 16 KB of CSS Gmail reads no more: what a phone would have changed is not changed.
      const unread = /gmail/.test(client) && side === PHONE && (email.cssSize > 16600 || map.text.includes('<style> past 16 KB'));
      if (unread) tally.mark('says what Gmail leaves out', map.text.includes('<style> past 16 KB'), 'no word of the CSS it leaves out', where);
      const { pairs, gone, extra } = pairUp(email, items, side, side === PHONE || (fixed && client !== 'apple-mail'));
      // The Gmail apps don't only shrink it, they make its tables narrower too.
      const refit = fixed && /gmail/.test(client);
      if (cut) {
        // Gmail ends the email early: what is shown has to be right, and that it ends has to be said.
        tally.mark('says where Gmail cuts', email.source.length > 94000, 'it says so of a short one', where);
      } else {
        for (const t of email.things.filter((q) => q.only === undefined || q.only === side)) tally.mark('everything is found', !gone.includes(t), () => `not found: ${show(t, email)}`, where);
        if (email.source.length > 115000 && client === 'gmail') tally.mark('says where Gmail cuts', false, 'no word of it', where);
      }
      // Words Gmail cut in two.
      if (cut) extra.splice(0, extra.length, ...extra.filter((q) => !email.things.some((t) => t.name.startsWith(q.name))));
      tally.mark('nothing made up', !extra.length, () => `${extra.length} nobody put there: ${extra.slice(0, 4).map((q) => `${q.kind} "${q.name}" line ${q.line} ${q.width}×${q.height}`).join('; ')}`, where);
      for (const b of email.absent) if (b.at[side] && !(unread && !b.at[1 - side])) tally.mark('hidden stays hidden', !items.some((q) => q.name.includes(b.name)), () => `"${b.name}" is listed`, where);
      for (const [t, it] of pairs) {
        tally.mark('kind', it.kind === t.kind, () => `${show(t, email)} is a ${it.kind}`, where);
        if (email.lineOf(t.mark) && !t.row) tally.mark('line in the code', it.line === email.lineOf(t.mark) || t.way === 'font' || t.way === 'cell' || t.way === 'cell-link', () => `${show(t, email)}: line ${it.line}`, where);
        for (const [p, v] of Object.entries(t.props)) {
          const want = sideOf(v, side);
          // Yahoo starts tables at 13px: what is set in em comes out smaller there.
          if (p === 'font-size' && t.relative && /yahoo|aol/.test(client)) continue;
          if (refit && /^edge|^width/.test(p)) continue;
          // What of a class is set there is not read.
          if (/gmail/.test(client) && email.cssSize > 16000 && ['class', 'twice', 'important'].includes(t.way)) continue;
          // The rest of the row it stands in is cut off.
          if (cut && /^edge|^width/.test(p) && pairs.indexOf(pairs.find((q) => q[0] === t)) > pairs.length - 9) continue;
          if (unread && (/^edge/.test(p) || (Array.isArray(v) && v[0] !== v[1]))) continue;
          if (want === undefined || (Array.isArray(v) && want === null)) continue;
          // What a row's columns leave over is shared among them.
          const grown = LARGER[client] && GROWS.includes(p) && it[p] >= want - 0.5 && it[p] <= want * LARGER[client] + 1;
          tally.mark(`${p} of ${t.kind}`, same(it[p], want) || (shrunk && /^edge|^height|^width/.test(p) && near(it[p], want, t.way === 'border' ? 3.5 : 2.2)) || grown || (LARGER[client] && p === 'corners' && t.kind === 'button' && near(Number(it[p]), want, 1)) || (shrunk && p === 'corners' && t.kind === 'button' && near(Number(it[p]), want, 1)) || (t.loose && /^edge/.test(p) && near(it[p], want, 2)), () => `${show(t, email)}: ${p} ${it[p]}, should be ${want}`, where);
        }
      }
      if (plain || (i < 4 && !unread && !refit)) await gapsOf({ slack: shrunk ? 2 : 0.5, ask, tally, email, file, client, side, pairs, where, most: quick ? 40 : 150 });
      if (plain) await styles({ ask, tally, email, file, client, pairs, where });
    }, 3);

    if (fixed) {
      log(`  ${tally.misses.length - before || 'nothing'} wrong`);
      continue;
    }
    await edited({ ask, put, tally, email, file, name, seed: seed + k });
    await planted({ ask, put, tally, email, name, k });
    await questions({ ask, tally, email, file, name, side: DESK, client: 'width:820' });
    await reach({ ask, tally, file, name, big });
    const missed = tally.misses.slice(before);
    log(`  ${missed.length ? `${missed.length} wrong` : 'all right'}`);
  }

  for (const n of quick ? [12] : [12, 60, 200]) await oddOnes({ ask, put, tally, n });

  const rows = [...tally.by.entries()].map(([test, t]) => ({ test, ...t }));
  const total = rows.reduce((n, t) => ({ asked: n.asked + t.asked, right: n.right + t.right }), { asked: 0, right: 0 });
  log('');
  for (const t of rows) log(`${t.right === t.asked ? '  ok ' : ' MISS'} ${String(t.right).padStart(6)} / ${String(t.asked).padEnd(6)} ${t.test}`);
  const slow = [...times].sort((a, b) => b.ms - a.ms)[0];
  log(`\n${total.right} of ${total.asked} right (${((total.right / total.asked) * 100).toFixed(2)}%) · slowest first look ${slow?.ms} ms (${slow?.what})`);
  const had = new Map();
  for (const m of tally.misses) {
    const n = (had.get(m.test) ?? 0) + 1;
    had.set(m.test, n);
    if (n <= 6) log(`  - ${m.test} [${m.where}] ${m.why}`);
  }
  return { total, rows, misses: tally.misses, times };
}

/** Distances between two things, and what each is made of: every pixel has a cause, on the right line. */
async function gapsOf({ slack, ask, tally, email, file, client, side, pairs, where, most }) {
  const found = new Map(pairs);
  // The Gmail app on an iPhone keeps the height a spacer has in its style, as its model has it.
  const kept = (g) => client === 'gmail-app.iphone' && g.parts.some((p) => p.kind === 'spacer' && p.px[0] !== p.px[1]);
  const list = email.gaps.filter((g) => !kept(g) && found.has(g.from) && found.has(g.to) && g.px[side] !== null);
  const step = Math.max(1, Math.ceil(list.length / most));
  const some = list.filter((_, i) => i % step === 0);
  const groups = Array.from({ length: Math.ceil(some.length / 16) }, (_, i) => some.slice(i * 16, i * 16 + 16));
  await all(groups, async (group) => {
    const a = await ask('email_batch', { ...file, clients: [client], picture: false, calls: group.map((g) => ({ tool: 'email_gap', from: found.get(g.from).n, to: found.get(g.to).n })) });
    if (a.error) return tally.mark('gap', false, a.error, where);
    group.forEach((g, i) => {
      const r = a.results[i];
      const what = `${show(g.from, email)} → ${show(g.to, email)}`;
      if (r.error) return tally.mark('gap', false, `${what}: ${r.error}`, where);
      const d = r.data[0];
      const px = g.side ? d.inside?.[g.side] : d.gap;
      const made = (d.parts ?? []).map((p) => `${p.px} ${p.what}`).join(' + ');
      if (!tally.mark(g.side ? 'room inside a box' : g.axis === 'x' ? 'gap across' : 'gap down', near(px, g.px[side], slack), () => `${what}: ${px} (${made}), should be ${g.px[side]} (${g.parts.map((p) => `${p.px[side]} ${p.kind} line ${email.lineOf(p.mark)}`).join(' + ')})`, where)) return;
      if (g.side || px < 0.5) return;
      const sum = d.parts.reduce((n, p) => n + p.px, 0);
      tally.mark('the parts add up', near(sum, px, 0.6) && !d.parts.some((p) => p.kind === 'unknown'), () => `${what}: ${px} = ${made}`, where);
      for (const p of g.parts) {
        if (!p.px[side] || !p.mark) continue;
        const line = email.lineOf(p.mark);
        tally.mark('each part, on its line', d.parts.some((q) => near(q.px, p.px[side], slack) && new RegExp(`line ${line}\\b`).test(q.what) && (p.kind === 'room' || q.kind === p.kind || (p.kind === 'spacer' && q.kind === 'padding'))), () => `${what}: no ${p.px[side]} ${p.kind} of line ${line} in ${made}`, where);
      }
    });
  }, 2);
}

/** Words in the middle of a text with a look of their own. */
async function styles({ ask, tally, email, file, client, pairs, where }) {
  const list = pairs.flatMap(([t, it]) => (t.styles ?? []).flatMap((s) => Object.entries(s.has).map(([p, v]) => ({ t, it, s, p, v }))));
  if (!list.length) return;
  const a = await ask('email_check', { ...file, clients: [client], rules: list.map((q) => ({ item: q.it.n, property: q.p, equals: q.v })) });
  // Fails for the other words, never for these.
  list.forEach((q, i) => {
    const why = a.data?.results[i].fails[0]?.why ?? '';
    tally.mark('words with a look of their own', !a.error && !why.includes(`"${q.s.words}"`), () => a.error ?? `${show(q.t, email)}: "${q.s.words}" ${q.p} ${q.v}: ${why}`, where);
  });
  const b = await ask('email_check', { ...file, clients: [client], rules: list.map((q) => ({ item: q.it.n, property: q.p, equals: q.t.props[q.p] ?? 'none' })) });
  list.forEach((q, i) => {
    const r = b.data?.results[i];
    const own = q.t.props[q.p] ?? (q.p === 'font-style' ? 'normal' : 'none');
    if (String(own) !== String(q.v) && own !== 'normal' && own !== 'none') tally.mark('words with a look of their own', !!r && !r.pass && r.fails[0].why.includes(`"${q.s.words}"`), () => b.error ?? `${show(q.t, email)}: "${q.s.words}" is ${q.v}, and "${own}" passes`, where);
  });
}

/** Conditions, rules and where a value comes from. */
async function questions({ ask, tally, email, file, name, side, client }) {
  const where = `${name}, ${client}`;
  const seen = email.things.filter((t) => t.only === undefined || t.only === side);
  const value = (t, p) => sideOf(t.props[p], side);
  const texts = seen.filter((t) => t.kind === 'text' || t.kind === 'button');
  const some = (p, kinds) => seen.filter((t) => kinds.includes(t.kind) && value(t, p) !== undefined);
  const looks = (t, p) => [value(t, p), ...(t.styles ?? []).filter((s) => p in s.has).map((s) => s.has[p])];
  const asked = [
    ['font-size < 13', texts.filter((t) => looks(t, 'font-size').some((v) => v < 13))],
    ['font-size >= 24', texts.filter((t) => looks(t, 'font-size').some((v) => v >= 24))],
    ['color = #C00000', texts.filter((t) => looks(t, 'color').includes('#C00000'))],
    ['font-style = italic', texts.filter((t) => looks(t, 'font-style').includes('italic'))],
    ['href contains /in-text/', texts.filter((t) => looks(t, 'href').some((v) => /in-text/.test(v ?? '')))],
    ['alt missing', seen.filter((t) => t.kind === 'image' && !t.props.alt)],
    ['corners = 12', some('corners', ['button', 'image', 'box']).filter((t) => value(t, 'corners') === 12)],
    ['line-height > 30', texts.filter((t) => value(t, 'line-height') > 30)],
  ];
  await all(asked, async ([condition, want]) => {
    const kind = condition.startsWith('corners') ? undefined : condition.startsWith('alt') ? 'image' : undefined;
    const a = await ask('email_find', { ...file, clients: [client], where: [condition], ...(kind ? { kind } : {}) });
    if (a.error) return tally.mark('find by a condition', false, a.error, where);
    const { pairs, extra } = pairUp(email, a.data[0].items, side);
    const got = new Set(pairs.map(([t]) => t));
    const [missed, wrong] = [want.filter((t) => !got.has(t)), [...got].filter((t) => !want.includes(t))];
    tally.mark('find by a condition', !missed.length && !wrong.length && !extra.length, () => `${condition}: ${missed.length} missed (${missed.slice(0, 2).map((t) => show(t, email)).join(', ')}), ${wrong.length + extra.length} too many (${wrong.slice(0, 2).map((t) => show(t, email)).join(', ')})`, where);
  });

  // True rules pass, and the same rules a little off fail.
  const facts = seen.filter((t) => t.name && !t.row && !t.loose && !(t.way === 'font' && t.styles.length) && t.kind !== 'image').flatMap((t) => ['font-size', 'color', 'corners', 'height', 'background', 'padding', 'edge-left'].filter((p) => value(t, p) !== undefined && value(t, p) !== null && !(t.styles ?? []).some((s) => p in s.has)).map((p) => ({ t, p, v: value(t, p) })));
  const few = facts.filter((_, i) => i % Math.max(1, Math.ceil(facts.length / 200)) === 0);
  const off = (v) => (typeof v === 'number' ? v + 1 : /^#/.test(v) ? `#${((parseInt(v.slice(1), 16) + 0x010101) & 0xffffff).toString(16).padStart(6, '0')}` : v === 'none' ? '#010203' : v.replace(/\d+/, (d) => +d + 1));
  const ref = (t) => `${t.kind} "${t.name}"`;
  for (const [test, give, pass] of [['a true rule passes', (v) => v, true], ['a rule that is a little off fails', off, false]]) {
    const a = await ask('email_check', { ...file, clients: [client], rules: few.map((f) => ({ item: ref(f.t), property: f.p, equals: give(f.v) })) });
    few.forEach((f, i) => tally.mark(test, !a.error && a.data.results[i].pass === pass, () => a.error ?? `${show(f.t, email)}: ${f.p} = ${give(f.v)}: ${JSON.stringify(a.data.results[i].fails.slice(0, 1))}`, where));
  }

  // Which line sets the colour and the size.
  const set = seen.filter((t) => t.setBy);
  const pick = set.filter((_, i) => i % Math.max(1, Math.ceil(set.length / 48)) === 0);
  for (let i = 0; i < pick.length; i += 16) {
    const group = pick.slice(i, i + 16);
    const a = await ask('email_batch', { ...file, clients: [client], calls: group.map((t) => ({ tool: 'email_inspect', item: ref(t), properties: Object.keys(t.setBy) })) });
    group.forEach((t, k) => {
      const text = a.results?.[k].text ?? '';
      for (const [p, mark] of Object.entries(t.setBy)) {
        const block = new RegExp(`\\n  ${p}: [^\\n]*\\n      ([^\\n]*)`).exec(text)?.[1] ?? '';
        tally.mark('which line sets it', new RegExp(`line ${email.lineOf(mark)}\\b`).test(block), () => `${show(t, email)}: ${p} is set on line ${email.lineOf(mark)}, it says "${block || a.results?.[k].error}"`, where);
      }
    });
  }
}

/** Compare after many edits at once: each is named, with what it is now, and nothing else is. */
async function edited({ ask, put, tally, email, file, name, seed }) {
  const { source, edits } = editEmail(email, seed);
  const after = put(`edited-${seed}`, { ...email, source });
  const clients = ['width:820', 'width:375'];
  const was = await ask('email_map', { ...file, clients: [clients[0]] });
  const a = await ask('email_compare', { ...after, before: was.id, clients });
  const found = await ask('email_find', { ...after, clients });
  clients.forEach((client, side) => {
    const where = `${name}, ${client}`;
    if (a.error) return tally.mark('an edit is noticed', false, a.error, where);
    const { changes, gone, new: fresh } = a.data[side];
    const items = found.data[side].items;
    const byLine = (t) => items.find((i) => i.line === email.lineOf(t.mark) && i.kind === t.kind);
    const touched = new Map();
    for (const e of edits) {
      const it = byLine(e.t);
      if (it) touched.set(it.n, e);
      const c = it && changes.find((q) => q.n === it.n);
      tally.mark('an edit is noticed', !!c && e.key in c && String(c[e.key]).includes(e.has), () => `${e.what}, ${show(e.t, email)}: ${JSON.stringify(c ?? 'nothing')}`, where);
    }
    for (const c of changes) {
      if (touched.has(c.n)) continue;
      const odd = Object.keys(c).filter((q) => q !== 'n' && !KNOCK_ON.includes(q) && !(q === 'color' && c.background));
      tally.mark('no change where none was made', !odd.length, () => `#${c.n} ${JSON.stringify(items.find((i) => i.n === c.n)?.name)}: ${JSON.stringify(c)}`, where);
    }
    tally.mark('no change where none was made', !gone.length && !fresh.length, () => `gone ${JSON.stringify(gone.slice(0, 5))}, new ${JSON.stringify(fresh.slice(0, 5))}`, where);
  });
  const same = await ask('email_compare', { ...file, before: was.id, clients });
  tally.mark('no change where none was made', !same.error && same.data.every((d) => !d.changes.length && !d.gone.length && !d.new.length), () => JSON.stringify(same).slice(0, 300), name);
}

/** Faults in the middle of it are warned of, their good twins are not. */
async function planted({ ask, put, tally, email, name, k }) {
  const f = faults();
  const rows = email.source.split('\n');
  // Before the last row of the email itself.
  let at = rows.length - 1;
  while (!/^<\/table>$/.test(rows[at])) at--;
  rows.splice(at, 0, ...f.rows);
  const file = put(`faults-${k}`, { ...email, source: rows.join('\n') });
  for (const client of ['width:820', 'width:375']) {
    const where = `${name}, ${client}`;
    const a = await ask('email_map', { ...file, clients: [client] });
    if (a.error) return tally.mark('a fault is warned of', false, a.error, where);
    const { warnings } = a.data[0];
    for (const q of f.faults) tally.mark('a fault is warned of', warnings.some((w) => q.says.test(w) && w.includes(q.name)), () => `${q.what}: ${warnings.length} warnings, none of them it`, where);
    // In the text too, however many warnings there are.
    for (const q of f.faults) tally.mark('a warning reaches the text', q.says.test(a.text), () => `${q.what} is not in the text of ${warnings.length} warnings`, where);
    for (const n of f.fine) tally.mark('no warning without a fault', !warnings.some((w) => w.includes(n)), () => warnings.find((w) => w.includes(n)), where);
    const bare = email.things.filter((t) => t.kind === 'image' && t.props.alt === null).length + 1;
    tally.mark('a fault is warned of', warnings.filter((w) => /no alt text/.test(w)).length === bare, () => `${warnings.filter((w) => /no alt text/.test(w)).length} of ${bare} pictures without alt text`, where);
  }
}

/** Offers that are all alike but for eight: those, and no others. */
async function oddOnes({ ask, put, tally, n }) {
  const where = `campaign of ${n}`;
  const c = campaign({ n });
  const a = await ask('email_find', { ...put(`campaign-${n}`, c), clients: ['width:820'], odd: true });
  const plain = await ask('email_find', { ...put(`campaign-${n}-even`, campaign({ n, odd: false })), clients: ['width:820'], odd: true });
  const odd = a.data?.[0].odd ?? [];
  const ids = (s) => s.match(/\b[hpb]\d{3}\b/g) ?? [];
  for (const q of c.odd) tally.mark('the odd one is found', odd.some((o) => o.includes(`: ${q.prop} `) && o.includes(q.name.split(' ').pop())), () => `${q.prop} of ${q.name}: ${JSON.stringify(odd)}`, where);
  const known = new Set(c.odd.map((q) => q.name.split(' ').pop().slice(1)));
  const wrong = odd.filter((o) => !ids(o).some((i) => known.has(i.slice(1))));
  tally.mark('nothing odd where all are alike', !wrong.length, () => JSON.stringify(wrong), where);
  tally.mark('nothing odd where all are alike', plain.data?.[0].odd.length === 0, () => JSON.stringify(plain.data?.[0].odd ?? plain.error), `${where}, no odd one`);
}

/** An agent reads text, not data: everything has to be in some section's text, whole. */
async function reach({ ask, tally, file, name, big }) {
  const map = await ask('email_map', { ...file });
  const sections = map.data?.[0].sections ?? [];
  const where = `${name}, as text`;
  // All of it, or how to go on.
  let text = map.text ?? '';
  for (let next, tries = 0; (next = /"section": "(S\d+)" goes on/.exec(text.slice(text.lastIndexOf('are left out')))?.[1]) && tries < 20; tries++) text += (await ask('email_map', { ...file, section: next })).text;
  tally.mark('the map lists every section', sections.length > 0 && sections.every((s) => text.includes(`  ${s.id} "`)), () => `${sections.filter((s) => !text.includes(`  ${s.id} "`)).length} of ${sections.length} sections are left out of the text`, where);
  tally.mark('an answer is short enough to read', (map.text ?? '').length < 17000, () => `the map has ${map.text.length} characters`, where);
  const step = big ? Math.ceil(sections.length / 40) : 1;
  await all(sections.filter((_, i) => i % step === 0), async (s) => {
    const a = await ask('email_xray', { ...file, section: s.id, picture: false });
    const missing = (a.data ?? []).flatMap((v) => v.items.filter((i) => !a.text.includes(`\n#${i.n} `)).map((i) => i.n));
    tally.mark('a section fits in one answer', !a.error && !missing.length, () => a.error ?? `${s.id} (${s.items.length} things): ${missing.length} left out`, where);
    tally.mark('a section is small enough to read', s.items.length <= 30, `${s.id} has ${s.items.length} things`, where);
  });
}
