/** Every answer of the Inspector about an email, marked against the browser's. */
import { openTruth } from './truth.mjs';

const tidy = (s) => String(s ?? '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ').trim();

/** Parts of a shorthand that nobody writes in an email, and that the Inspector has no name for. */
const FINE = /^(border-image|font-(language|variant-|kerning|optical|feature|variation|size-adjust|palette|synthesis)|unicode-bidi|text-decoration-skip|transition|animation|aspect-ratio|-webkit-)/;

/** What it comes to only the data knows. */
const VELOCITY = /\$!?\{?[a-z]|#(if|else|end)/i;

const SIDES = ['margin', 'padding'].flatMap((b) => ['top', 'right', 'bottom', 'left'].map((s) => `${b}-${s}`));

export function marks() {
  const all = {};
  const misses = [];
  return {
    all,
    misses,
    mark(what, ok, about) {
      const t = (all[what] ??= { right: 0, asked: 0 });
      t.asked++;
      if (ok) t.right++;
      else misses.push({ what, ...about });
      return ok;
    },
  };
}

/** What each element is and where, and how it looks and why. `pick`: how many are picked (all: every one). */
export async function scoreReading({ page, source, pick = Infinity, where = {}, sheet, random }) {
  const ask = (code) => page.run(`bench.${code}`);
  const { mark } = sheet;
  const lines = new Map();
  source.split('\n').forEach((l, i) => [...l.matchAll(/data-m="(m\d+)"/g)].forEach((m) => lines.set(m[1], i + 1)));
  // The line its tag begins on, which may be some lines up.
  const at = new Map([...source.matchAll(/data-m="(m\d+)"/g)].reverse().map((x) => [x[1], x.index]));
  const starts = [...source.matchAll(/\n/g)].map((x) => x.index);
  const lineOf = (m) => {
    const from = source.lastIndexOf('<', at.get(m));
    let [lo, hi] = [0, starts.length];
    while (lo < hi) starts[(lo + hi) >> 1] < from ? (lo = ((lo + hi) >> 1) + 1) : (hi = (lo + hi) >> 1);
    return lo + 1;
  };

  const tree = await ask('tree()');
  const shown = await ask('shown()');
  const byM = new Map(tree.filter((n) => n.m).map((n) => [n.m, n]));
  const count = new Map();
  shown.forEach((e) => count.set(e.m, (count.get(e.m) ?? 0) + 1));
  for (const m of lines.keys()) {
    const n = byM.get(m);
    mark('in the tree', !!n, { ...where, m });
    if (!n) continue;
    mark('its line', n.line === lineOf(m), { ...where, m, says: n.line, is: lineOf(m) });
    mark('on screen', n.els === (count.get(m) ?? 0), { ...where, m, says: n.els, is: count.get(m) ?? 0 });
  }
  const first = new Map();
  shown.forEach((e) => first.has(e.m) || first.set(e.m, e));
  for (const e of first.values()) {
    mark('found by a click', e.says === e.m, { ...where, m: e.m, says: e.says });
    if (!byM.get(e.m)) continue;
    // What only Outlook has around it is in the tree, and not in a browser.
    let up = byM.get(e.m).up;
    while (up && !count.get(up)) up = byM.get(up)?.up ?? null;
    mark('what it is in', up === e.up, { ...where, m: e.m, says: up, is: e.up });
  }

  // Looked for by its words, its class and its tag.
  const some = [...first.keys()].filter(() => random.maybe(0.05)).slice(0, 12);
  for (const m of some) mark('found by a search', (await page.run(`bench.find(${JSON.stringify(m)})`)).includes(m), { ...where, m });

  const truth = await (await openTruth(page)).look(source);
  let names = truth.names.filter((m) => byM.has(m));
  if (names.length > pick) names = names.map((m) => [random.next(), m]).sort((a, b) => a[0] - b[0]).slice(0, pick).map((x) => x[1]);
  const uses = new Map();
  const slow = [];
  const BATCH = 40;
  const answers = new Map();
  for (const [at, m] of names.entries()) {
    if (at % BATCH === 0) {
      answers.clear();
      const some = names.slice(at, at + BATCH);
      const [is, says] = await Promise.all([Promise.all(some.map((x) => truth.of(x))), page.run(`${JSON.stringify(some)}.map((m) => { const r = bench.pick(m); return r && { ...r, fixes: bench.fixes(), tried: bench.tried('color', 'rgb(1, 2, 3)'), css: bench.computed(m, ${JSON.stringify(SIDES)}) }; })`)]);
      some.forEach((x, i) => answers.set(x, [is[i], says[i]]));
    }
    const [is, says] = answers.get(m);
    const about = { ...where, m, tag: is?.tag };
    if (!mark('picked', !!says && says.m === m && says.el === m, { ...about, says: says?.m })) continue;
    slow.push(says.ms);
    // The rules for it.
    const on = says.applied.filter((a) => a.selector && !a.inherited && a.on && !a.state);
    const left = new Set(on);
    for (const r of is.rules) {
      if (!r.place) {
        mark('rule in the code', false, { ...about, rule: r.selector });
        continue;
      }
      const hit = [...left].find((a) => (r.place.many ? r.place.many.includes(a.start) : a.start === r.place.body));
      if (hit) left.delete(hit);
      if (!mark('rules found', !!hit, { ...about, rule: r.selector, media: r.media.join(' ') })) continue;
      if (!r.place.many) mark('rule’s line', hit.line === r.place.line, { ...about, rule: r.selector, says: hit.line, is: r.place.line });
      if (r.spec) mark('how specific', hit.spec.join() === r.spec.join(), { ...about, rule: r.selector, says: hit.spec.join(), is: r.spec.join() });
      uses.set(hit.key, hit.uses);
    }
    mark('no wrong rules', !left.size, { ...about, says: [...left].map((a) => a.selector).slice(0, 3) });
    // Who wins.
    const longs = new Set([...Object.keys(is.winners), ...Object.keys(says.winners)].filter((n) => !FINE.test(n)));
    for (const long of longs) {
      const [a, b] = [says.winners[long], is.winners[long]];
      // The protocol leaves the room a table gives its cells out.
      if (a?.attr === 'cellpadding' && (!b || b.browser)) {
        const got = says.css[long];
        mark('who wins', got === a.value, { ...about, long, says: `[cellpadding] ${a.value}`, is: got });
        continue;
      }
      // What only the browser says is no answer we owe.
      if (b?.browser && (!a || a.browser)) continue;
      if (!b && a?.browser) continue;
      const same = !!a && !!b && !b.browser && (!!a.attr === !!b.attr) && !!a.own === !!(b.own || b.attr) && a.of === (b.of ?? null) && (b.attr || (a.name === b.name && (VELOCITY.test(a.value) || tidy(a.value).toLowerCase() === tidy(b.value).toLowerCase()) && a.important === b.important)) && (!b.rule || !b.rule.place || b.rule.place.many || b.rule.place.line === a.line);
      mark(b?.inherited || a?.inherited ? 'who wins, from around' : 'who wins', same, { ...about, long, says: a && `${a.of}${a.inherited ? ' (around)' : ''} ${a.attr ? `[${a.attr}]` : a.own ? 'style' : `line ${a.line}`} ${a.name}: ${a.value}`, is: b && `${b.of}${b.inherited ? ' (around)' : ''} ${b.browser ? 'the browser' : b.attr ? 'attribute' : b.own ? 'style' : `line ${b.rule.place?.line} ${b.rule.selector}`} ${b.name}: ${b.value}` });
    }
    // What is struck out is what wins nothing; what is marked wrong is what a browser drops.
    const key = (d, place) => `${place ?? 'style'}|${d.name}|${tidy(d.value).toLowerCase()}|${d.important}`;
    const wins = new Set(Object.entries(is.winners).filter(([n]) => !/^border-image/.test(n)).map(([, w]) => w).filter((w) => !w.inherited && (w.own || w.rule)).map((w) => key(w, w.rule?.place?.body)));
    const known = new Map(is.said.map((d) => [key(d, d.rule?.place?.body), d.longs.length > 0]));
    for (const a of says.applied) {
      if (a.inherited || !a.on || a.state) continue;
      const keys = a.decls.map((d) => key(d, a.selector ? a.start : undefined));
      a.decls.forEach((d, i) => {
        // One written twice alike: either may be meant.
        if (d.off || VELOCITY.test(d.value) || !known.has(keys[i]) || keys.filter((k) => k === keys[i]).length > 1) return;
        const more = { ...about, rule: a.selector || 'style', decl: `${d.name}: ${d.value}` };
        if (!mark('marked as wrong', d.wrong === !known.get(keys[i]), { ...more, says: d.wrong }) || d.wrong) return;
        mark('struck out', d.beaten === !wins.has(keys[i]), { ...more, says: d.beaten });
      });
    }
    // What is offered to repair looks the same, and what is tried leaves nothing behind.
    for (const f of says.fixes) {
      const [x, y] = [f.now, f.then].map((v) => v.replace(/[\d.]+/g, (n) => String(Math.round(+n * 2) / 2)));
      mark('a repair looks the same', f.add || x === y || /^rgba/.test(f.now), { ...about, ...f });
    }
    mark('tried and taken back', says.tried.clean && says.tried.shows === 'rgb(1, 2, 3)', { ...about, ...says.tried });
    // The box.
    const c = says.css;
    for (const b of ['margin', 'padding']) ['top', 'right', 'bottom', 'left'].forEach((s, i) => mark('box', Math.abs(says.box[b][i] - (parseFloat(c[`${b}-${s}`]) || 0)) < 0.06, { ...about, side: `${b}-${s}`, says: says.box[b][i], is: c[`${b}-${s}`] }));
  }
  return { names, slow };
}

/** Properties that say one thing, whatever is around them. */
const PLAIN = ['color', 'background-color', 'font-size', 'font-weight', 'font-style', 'text-align', 'text-transform', 'display', 'letter-spacing', 'white-space', 'border-top-width', 'border-top-style', 'border-top-color', 'border-top-left-radius', 'list-style-type', 'padding-left', 'padding-top', 'margin-top', 'vertical-align', 'opacity', 'max-width'];
/** As an inbox draws it: what it changed is said, and nothing else. `plain` has the same email as a browser draws it. */
export async function scoreInbox({ page, plain, client, pick = 60, where = {}, sheet, random }) {
  const { mark } = sheet;
  const names = (await page.run('bench.shown()')).filter((e, i, all) => all.findIndex((x) => x.m === e.m) === i);
  const some = names.map((e) => [random.next(), e]).sort((a, b) => a[0] - b[0]).slice(0, pick).map((x) => x[1]);
  some.forEach((e) => mark('found by a click', e.says === e.m, { ...where, client, m: e.m, says: e.says }));
  const list = JSON.stringify(some.map((e) => e.m));
  const code = `${list}.map((m) => ({ look: bench.pick(m), css: bench.computed(m, ${JSON.stringify(PLAIN)}) }))`;
  const [says, is] = await Promise.all([page.run(code), plain.run(code)]);
  const truth = await (await openTruth(page)).look('');
  for (const [i, { m }] of some.entries()) {
    const [{ look, css }, { look: first, css: written }] = [says[i], is[i]];
    const about = { ...where, client, m };
    if (!mark('picked', !!look && look.m === m, about)) continue;
    const real = (await truth.of(m)).winners;
    for (const long of PLAIN) {
      const [w, other] = [look.winners[long], first.winners[long]];
      // Words in it, or in percent: what it comes to isn't only its own.
      if ([w, other].some((x) => !x || x.inherited || x.attr || x.browser || x.name !== long || VELOCITY.test(x.value) || /%|em\b|inherit|currentcolor|calc|bolder|auto/i.test(x.value))) continue;
      const say = (x) => `line ${x.line} ${x.name}: ${x.value}${x.important ? ' !important' : ''}`;
      const told = look.changed.find((c) => c.name === w.name && c.value === w.value);
      const wants = await plain.run(`bench.valueOf(${JSON.stringify(m)}, ${JSON.stringify(long)}, ${JSON.stringify(w.value)})`);
      const more = { ...about, long, decl: say(w), written: written[long], shows: css[long], told: told?.shows };
      mark(told ? 'no false alarm' : 'says what the inbox changed', !told === (css[long] === wants), { ...more, wants });
      // What counted before, and is there still, was not dropped.
      const bare = (s) => (s ?? '').replace(/\.rps_\w+|x_|yiv\d+|[\s"'#]/gi, '').toLowerCase();
      const theirs = bare(first.applied.find((x) => x.line === other.line && x.selector)?.selector.split(',').pop());
      if (say(w) !== say(other)) mark('what the inbox drops', !real[long]?.rule || !theirs || !bare(real[long].rule.selector).includes(theirs) || css[long] !== written[long] || css[long] === wants || real[long].value === w.value, { ...more, was: say(other), real: `${real[long]?.name}: ${real[long]?.value}` });
    }
  }
}
