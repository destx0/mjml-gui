/**
 * Changes made in the Inspector, one after the other, each held against what
 * the code has to be then. That is worked out here on the text alone, with
 * PostCSS for the stylesheets: everything but the change stays byte for byte.
 */
import postcss from 'postcss';

const VELOCITY = /[$#]!?\{?[a-z]/i;
const squeeze = (s) => s.replace(/\s/g, '').replace(/&quot;|"/g, "'").replace(/!important/gi, '!');
const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
/** Of a style or a rule's body: its declarations, and the notes between them. */
function read(body) {
  const { nodes } = postcss.parse(`x{${body}}`).nodes[0];
  return nodes.map((n) => (n.type === 'comment' ? `/*${tidy(n.text).replace(/;$/, '').replace(/\s*!\s*important/i, '!')}*/` : `${n.prop.toLowerCase()}:${tidy(n.value)}${n.important ? '!' : ''}`));
}
const said = (d) => `${d.name}:${tidy(d.value)}${d.important ? '!' : ''}`;
const VALUES = { color: ['#123456', 'rgb(1, 2, 3)', 'red'], 'background-color': ['#abcdef', 'white'], padding: ['7px', '3px 5px', '1px 2px 3px 4px'], margin: ['9px', '0 auto'], 'font-size': ['17px', '2em'], 'font-family': ["'Segoe UI', Arial", 'Georgia, serif'], background: ['url(a;b.png) no-repeat', '#fedcba'], width: ['77%', '123px'] };
const TEXTS = ['New words', 'Tom & Ann', '5 < 6 > 4', 'café “x” — ok', '$5 off', 'Ünïcode 日本 🎉', 'a  b', 'say "hi" it\'s'];

/** Where the tag of an element begins and ends, and its attributes, by a small reading of its own. */
function tagOf(source, m) {
  const at = source.indexOf(`data-m="${m}"`);
  let start = source.lastIndexOf('<', at);
  // `<b>` in a value of its own isn't where it begins.
  while (start > 0 && !(/^<\w/.test(source.slice(start, start + 2)) && tagEnd(source, start) > at)) start = source.lastIndexOf('<', start - 1);
  return { start, line: source.slice(0, start).split('\n').length };
}
/** What is different: the two ends that are the same are left out. */
function changed(was, now) {
  let a = 0;
  while (a < Math.min(was.length, now.length) && was[a] === now[a]) a++;
  let b = 0;
  while (b < Math.min(was.length, now.length) - a && was[was.length - 1 - b] === now[now.length - 1 - b]) b++;
  return { from: a, to: was.length - b, gone: was.slice(a, was.length - b), come: now.slice(a, now.length - b) };
}

export async function scoreEdits({ page, source, names, sheet, random: r, steps = 60, where = {} }) {
  const { mark } = sheet;
  const ask = (fn, ...args) => page.run(`bench.${fn}(${args.map((a) => JSON.stringify(a)).join(',')})`);
  const slow = [];
  let src = source;
  const history = [];
  for (let step = 0; step < steps; step++) {
    const m = r.pick(names);
    if (!src.includes(`data-m="${m}"`)) continue;
    const look = await ask('pick', m);
    if (!look) continue;
    const rules = look.applied.map((a, i) => ({ ...a, i })).filter((a) => a.of);
    const what = r.pick(['change', 'change', 'change', 'toggle', 'twice', 'remove', 'add', 'add', 'rename', 'only', 'side', 'attr', 'attr', 'text', 'text', 'removeNode', 'important', 'undo']);
    const about = { ...where, step, m, what };
    const tag = tagOf(src, m);
    /** The body of a rule, or of a style, as it is in the code. */
    const bodyOf = (a, text) => (a.selector ? text.slice(a.start, a.end) : null);
    const go = async (op) => {
      const was = src;
      const got = await ask('edit', op);
      slow.push(got.ms);
      src = got.source;
      if (src !== was) history.push(was);
      return { was, got };
    };
    /** Picked as before, on the same element of the page. */
    const stays = (got, more) => mark('stays picked', got.m === m && got.connected && got.el === m, { ...about, ...more, says: [got.m, got.el, got.connected] });

    if (['change', 'toggle', 'twice', 'remove', 'rename', 'important', 'add', 'only'].includes(what)) {
      const a = r.pick(rules.filter((x) => what !== 'only' || (x.selector && x.uses > 1 && !x.inherited && x.on)).filter((x) => x.decls.length || what === 'add'));
      if (!a) continue;
      const n = a.decls.length ? r.int(0, a.decls.length - 1) : undefined;
      const d = a.decls[n];
      if (what !== 'add' && !d) continue;
      const value = r.pick(VALUES[d?.name] ?? ['12px', 'inherit', '#456789']);
      const name = r.pick(['color', 'padding', 'mso-hide', 'letter-spacing', 'border-left', 'margin-top'].filter((q) => what !== 'rename' || q !== d?.name));
      const fresh = { name, value: r.pick(VALUES[name] ?? ['1px solid red', '2px']), important: r.maybe(0.2) };
      const op = { change: { do: 'change', value }, important: { do: 'change', important: !d?.important }, rename: { do: 'change', name }, toggle: { do: 'toggle' }, twice: { do: 'toggle' }, remove: { do: 'remove' }, add: { do: 'add', ...fresh, decl: undefined }, only: { do: 'change', value, only: true } }[what];
      const { was, got } = await go({ decl: n, ...op, rule: a.i });
      const more = { rule: a.selector || `style of ${a.of}`, line: a.line, decl: d && said(d), op: JSON.stringify(op), says: got.said.join() };
      const diff = changed(was, src);
      if (what === 'only') {
        // In the element's own style; the rule stays.
        const end = tagEnd(was, tag.start);
        // It may be there already, from a change before.
        mark('only this one', (src === was || (diff.from > tag.start && diff.to <= end)) && squeeze(styleOf(src, tag.start)).includes(squeeze(said({ name: d.name, value, important: d.important }))), { ...about, ...more, change: diff, tag: src.slice(tag.start, tag.start + 300) });
        stays(got, more);
        continue;
      }
      if (a.selector) {
        const body = bodyOf(a, was);
        const now = src.slice(a.start, a.end + src.length - was.length);
        const outside = was.slice(0, a.start) === src.slice(0, a.start) && was.slice(a.end) === src.slice(a.end + src.length - was.length);
        if (!mark('nothing else changes', outside, { ...about, ...more, change: diff })) continue;
        compare(body, now);
      } else {
        const start = a.of === m ? tag.start : tagOf(was, a.of).start;
        const end = tagEnd(was, start);
        if (!mark('nothing else changes', was.slice(0, start) === src.slice(0, start) && was.slice(end) === src.slice(end + src.length - was.length), { ...about, ...more, change: diff })) continue;
        const [x, y] = [attrsOf(was, start), attrsOf(src, start)];
        const rest = (q) => q.filter((z) => z.name !== 'style').map((z) => z.all).join(' ');
        mark('nothing else changes', rest(x) === rest(y), { ...about, ...more, change: diff });
        compare(x.find((z) => z.name === 'style')?.value ?? '', y.find((z) => z.name === 'style')?.value ?? '');
      }
      function compare(before, after) {
        if (VELOCITY.test(before.replace(/#[0-9a-f]{3,8}\b/gi, ''))) {
          // Only that it is written, and that what Velocity there was is there still.
          const codes = (s) => (s.match(/\$!?\{?[a-z][\w.]*|#(if|else|end)/gi) ?? []).length;
          const own = VELOCITY.test(d?.value ?? '') && !['toggle', 'twice'].includes(what);
          mark('written right', src !== was && (own || what === 'remove' || codes(after) >= codes(before)), { ...about, ...more, before, after });
          return;
        }
        let [x, y] = [read(before), read(after)];
        // The declaration as it is there; of two alike the one asked for.
        const key = (e) => (e.off ? `/*${e.name}: ${tidy(e.value)}${e.important ? ' !important' : ''}*/`.replace(/\s/g, '') : said(e).replace(/\s/g, ''));
        const flat = (list) => list.map((e) => e.replace(/!important/gi, '!').replace(/"/g, "'").replace(/\s/g, '').toLowerCase());
        [x, y] = [flat(x), flat(y)];
        const k = d ? flat([key(d)])[0] : '';
        const nth = d ? a.decls.slice(0, n).filter((e) => flat([key(e)])[0] === k).length : 0;
        let i = -1;
        for (let c = 0; c <= nth; c++) i = x.indexOf(k, i + 1);
        const want = [...x];
        const put = (e) => flat([said(e)])[0];
        if (what === 'add') want.push(put(fresh));
        else if (i < 0) return mark('written right', false, { ...about, ...more, before, after, why: 'not found before', k, x });
        else if (what === 'remove') want.splice(i, 1);
        else if (what === 'toggle' || what === 'twice') want[i] = d.off ? put(d) : flat([`/*${said(d).replace('!', ' !')}*/`])[0];
        else want[i] = d.off ? flat([`/*${said({ ...d, ...op })}*/`])[0] : put({ ...d, ...Object.fromEntries(Object.entries(op).filter(([q]) => q !== 'do')) });
        // Before or after a note at the end is the same.
        const alike = (list) => (what === 'add' ? [...list.filter((e) => !/^\/\*(?!.*:)/.test(e)), ...list.filter((e) => /^\/\*(?!.*:)/.test(e))] : list).join(';');
        mark('written right', alike(want) === alike(y), { ...about, ...more, want: want.join('; '), is: y.join('; ') });
      }
      stays(got, more);
      if (what === 'twice' && !d.off && src !== was) {
        const again = await ask('look');
        const at = again.applied.findIndex((q) => q.key === a.key && q.of === a.of);
        const back = await go({ do: 'toggle', rule: at, decl: n });
        const clean = (s) => (a.selector ? read(s.slice(a.start, a.end + s.length - was.length)) : read(attrsOf(s, a.of === m ? tag.start : tagOf(s, a.of).start).find((z) => z.name === 'style')?.value ?? '')).join(';').toLowerCase();
        if (!VELOCITY.test(d.value)) {
          let same = false;
          try {
            same = clean(back.got.source) === clean(was);
          } catch {
            // Velocity in it: only its length says something.
            same = Math.abs(back.got.source.length - was.length) < 4;
          }
          mark('off and on again', same, { ...about, ...more, change: changed(was, back.got.source) });
        }
      }
    } else if (what === 'side') {
      const [box, side] = [r.pick(['margin', 'padding']), r.pick(['top', 'right', 'bottom', 'left'])];
      const before = await ask('computed', m, SIDES);
      const px = r.pick(['3px', '11px', '26px']);
      const win = look.winners[`${box}-${side}`];
      const { was, got } = await go({ do: 'side', box, side, value: px });
      stays(got, { box, side });
      const after = await ask('computed', m, SIDES);
      // Of a side that `!important` or a rule elsewhere holds as of any other.
      mark('the side is set', after[`${box}-${side}`] === px, { ...about, box, side, px, is: after[`${box}-${side}`], by: win, change: changed(was, src), said: got.said });
      if (!win || win.own) mark('other sides stay', SIDES.every((s) => s === `${box}-${side}` || after[s] === before[s] || /margin-(left|right)/.test(s) || /%|em/.test(win?.value ?? '')), { ...about, box, side, px, before, after, by: win });
    } else if (what === 'attr') {
      const mine = attrsOf(src, tag.start);
      const name = r.pick(['title', 'alt', 'align', 'bgcolor', 'id', 'class', ...mine.map((z) => z.name).filter((n) => !/^(style|data-m)$/.test(n))]);
      const had = mine.find((z) => z.name === name);
      const text = had && r.maybe(0.25) ? null : r.pick(['center', 'it\'s "5" & 6', 'a b  c', '', '#aabbcc', '<b>', 'x&amp;y']);
      const { was, got } = await go({ do: 'attr', name, text });
      const more = { name, text, had: had?.all, said: got.said.join() };
      // A value with Velocity isn't taken away here: it is said.
      if (had && VELOCITY.test(had.value.replace(/#[0-9a-f]{3,8}\b/gi, '')) && src === was) {
        mark('attribute set', got.said.length > 0, { ...about, ...more });
        continue;
      }
      const now = attrsOf(src, tag.start);
      const is = now.find((z) => z.name === name);
      mark('attribute set', text === null ? !is : is && decode(is.value) === decode(text), { ...about, ...more, is: is?.all, change: changed(was, src) });
      mark('nothing else changes', now.filter((z) => z.name !== name).map((z) => z.all).join() === mine.filter((z) => z.name !== name).map((z) => z.all).join() && was.slice(tagEnd(was, tag.start)) === src.slice(tagEnd(src, tag.start)) && was.slice(0, tag.start) === src.slice(0, tag.start), { ...about, ...more, change: changed(was, src) });
      stays(got, more);
    } else if (what === 'text') {
      const node = (await ask('tree')).find((n) => n.m === m);
      const text = node.full === undefined ? 'x' : r.pick([...TEXTS, node.full.replace(/\s\S+$/, ' changed'), `${node.full} more`]);
      const { was, got } = await go({ do: 'text', text });
      const more = { text, full: node.full, said: got.said.join() };
      if (node.full === undefined) {
        const at = changed(was, src);
        // An empty element takes words though it has none yet.
        const empty = at.gone === '' && at.come === 'x' && was[at.from - 1] === '>' && was.startsWith('</', at.from);
        mark('text set', empty || (src === was && got.said.length > 0), { ...about, ...more, change: changed(was, src) });
        continue;
      }
      const again = (await ask('tree')).find((n) => n.m === m);
      mark('text set', tidy(again.full) === tidy(text), { ...about, ...more, is: again.full, change: changed(was, src) });
      const diff = changed(was, src);
      mark('nothing else changes', diff.from >= tagEnd(was, tag.start) && !/<\//.test(diff.gone), { ...about, ...more, change: diff });
      stays(got, more);
    } else if (what === 'removeNode') {
      if (/^(body|html)$/.test(look.tag ?? '') || r.maybe(0.5)) continue;
      const tree = await ask('tree');
      const under = new Set([m]);
      tree.forEach((n) => under.has(n.up) && n.m && under.add(n.m));
      const { was, got } = await go({ do: 'removeNode' });
      const diff = changed(was, src);
      const inside = [...was.matchAll(/data-m="(m\d+)"/g)].map((x) => x[1]).filter((x) => !src.includes(`data-m="${x}"`));
      const more = { inside: inside.slice(0, 5), said: got.said.join(), change: { ...diff, gone: diff.gone.slice(0, 200) } };
      if (src === was) {
        mark('taken out', got.said.length > 0, { ...about, ...more });
        continue;
      }
      mark('taken out', src.length === was.length - diff.gone.length && inside.length === under.size && inside.every((x) => under.has(x)), { ...about, ...more });
      // The one it was in is picked now.
      mark('then the one around it', got.m !== m && !!got.tag, { ...about, ...more, says: got.m });
      // Back: the rest of the run needs it.
      const back = await ask('edit', { do: 'undo' });
      src = back.source;
      history.pop();
      mark('undo', src === was, { ...about, change: changed(was, src) });
    } else if (what === 'undo' && history.length) {
      const want = history.pop();
      const was = src;
      const back = await ask('edit', { do: 'undo' });
      mark('undo', back.source === want, { ...about, change: changed(want, back.source) });
      mark('stays picked', back.m === m && back.connected, { ...about, says: back.m });
      const redo = await ask('edit', { do: 'redo' });
      mark('undo', redo.source === was, { ...about, redo: true });
      history.push(want);
      src = redo.source;
    }
  }
  return { slow, source: src };
}

const SIDES = ['margin', 'padding'].flatMap((b) => ['top', 'right', 'bottom', 'left'].map((s) => `${b}-${s}`));
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** The attributes of the tag at `start`: a reading of its own, which knows the calls in our own test emails. */
function attrsOf(source, start) {
  const out = [];
  let i = start + /^<[\w:-]+/.exec(source.slice(start))[0].length;
  const AT = /\s*(?:#if\([^)]*\)|#end|\$!?[a-z][\w.]*(?=[\s>])|([^\s=>"'/]+)(?:\s*=\s*(?:"((?:\$map\.get\("\w+"\)|[^"])*)"|'([^']*)'|([^\s>"']+)))?|\/(?!>))/iy;
  for (;;) {
    AT.lastIndex = i;
    const m = AT.exec(source);
    if (!m || m[0] === '' || /^\s*\/?$/.test(m[0])) break;
    if (m[1]) out.push({ name: m[1].toLowerCase(), value: m[2] ?? m[3] ?? m[4] ?? '', all: m[0].trim() });
    i = AT.lastIndex;
  }
  out.end = source.indexOf('>', i) + 1;
  return out;
}
const tagEnd = (source, start) => attrsOf(source, start).end;
const styleOf = (source, start) => {
  const s = attrsOf(source, start).find((z) => z.name === 'style')?.value ?? '';
  try {
    return read(s).join(';');
  } catch {
    return tidy(s).replace(/:\s/g, ':');
  }
};
