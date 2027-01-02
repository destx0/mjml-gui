/** What an agent can ask of an email: each answer is text, sometimes with a picture. */
import { AskError, type Drawn, type Email, clientIds, CLIENTS, draw } from './engine';
import { cornersText, round, tagName } from './facts';
import { apart, gapBetween, insetOf, neighbours } from './gaps';
import { type Picture, drawPicture } from './picture';
import { type Props, condition, normal, pick, propName, propsOf, refHelp } from './refs';
import { DEFAULT_LAYERS, LAYERS, type Layer, bodyText, gapText, itemText, ranges, ref, rhythm, viewHead, warnings } from './sheet';
import type { Item } from './types';

export interface Answer {
  text: string;
  /** The same, for programs. */
  data?: unknown;
  picture?: Picture;
}

export interface Args {
  clients?: unknown;
  dark?: boolean;
  section?: string;
  items?: (string | number)[] | string | number;
  layers?: string[] | string;
  picture?: boolean;
  item?: string | number;
  properties?: string[] | string;
  from?: string | number;
  to?: string | number;
  kind?: string;
  text?: string;
  where?: string | string[];
  odd?: boolean;
  rules?: Rule[];
}

export interface Rule {
  item?: string | number;
  property?: string;
  gap?: [string | number, string | number];
  equals?: string | number;
  min?: number;
  max?: number;
  one_of?: (string | number)[];
}

const LIMIT = 14000;
/** Not more than an agent wants to read: says what was left out. */
function capped(lines: string[], more: string): string {
  let size = 0;
  for (let i = 0; i < lines.length; i++) {
    size += lines[i].length + 1;
    if (size > LIMIT) return `${lines.slice(0, i).join('\n')}\n… ${lines.length - i} more left out. ${more}`;
  }
  return lines.join('\n');
}
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : v === undefined || v === null || v === '' ? [] : String(v).split(',').map((s) => s.trim()));
const views = (email: Email, args: Args, fallback?: string[]) => Promise.all(clientIds(args.clients, fallback).map((c) => draw(email, c, !!args.dark)));
const byNumber = (items: Item[]) => [...items].sort((a, b) => a.n - b.n);

/** The one thing a name means here; says which there are when it means several. */
function one(email: Email, view: Drawn, name: string | number): Item | null {
  const found = byNumber(pick(email, view, name));
  if (found.length > 1) throw new AskError(`"${name}" is ${found.length} things: ${found.slice(0, 8).map((i) => ref(i, 30)).join(', ')}${found.length > 8 ? '…' : ''}. Use a number.`);
  return found[0] ?? null;
}

/* ---------- map ---------- */

export async function map(email: Email, args: Args): Promise<Answer> {
  const all = await views(email, args);
  const lines: string[] = [];
  const data: unknown[] = [];
  let first: string[] | undefined;
  for (const v of all) {
    lines.push(viewHead(v), `  ${v.items.length} things · ${v.height} tall · page background ${v.page.color}${v.page.from ? ` (from ${tagName(v.reader, v.page.from)})` : ''}`);
    v.notes.forEach((n) => lines.push(`  ! ${n}`));
    const warn = warnings(v, v.items, email);
    warn.slice(0, 12).forEach((w) => lines.push(`  ! ${w}`));
    if (warn.length > 12) lines.push(`  ! and ${warn.length - 12} more: see the sections`);
    const sections = email.sections.map((s) => {
      const items = v.items.filter((i) => s.items.includes(i.n));
      return { id: s.id, name: s.name, items: s.items, shown: items.length, top: items.length ? round(Math.min(...items.map((i) => i.box.t))) : null, height: items.length ? round(Math.max(...items.map((i) => i.box.b)) - Math.min(...items.map((i) => i.box.t))) : 0, gaps: rhythm(v, items) };
    });
    const gaps = sections.map((s) => (!s.shown ? 'NOT SHOWN' : `${s.shown === s.items.length ? '' : `${s.shown} of ${s.items.length} shown · `}gaps down ${s.gaps || 'none'}`));
    // What the sections are is said once; of the other inboxes only where it isn't the same.
    if (!first) sections.forEach((s, i) => lines.push(`  ${s.id} "${s.name}" · ${ranges(s.items)} · ${s.shown ? `${s.height} tall at ${s.top} · ` : ''}${gaps[i]}`));
    else {
      const other = sections.flatMap((s, i) => (gaps[i] === first![i] ? [] : [`  ${s.id} ${gaps[i]}`]));
      lines.push(...(other.length ? [`  Other than in ${all[0].client}:`, ...other] : [`  Gaps as in ${all[0].client}.`]));
    }
    first ??= gaps;
    lines.push('');
    data.push({ client: v.client, width: v.width, height: v.height, scale: v.scale, background: v.page.color, warnings: [...v.notes, ...warn], sections });
  }
  lines.push('Next: email_xray with a section, such as section "S1".');
  return { text: capped(lines, 'Ask for fewer clients.'), data };
}

/* ---------- x-ray ---------- */

export async function xray(email: Email, args: Args): Promise<Answer> {
  const layers = list(args.layers).map((l) => (l === 'colors' ? 'colours' : l)) as Layer[];
  const wrong = layers.find((l) => !LAYERS.includes(l));
  if (wrong) throw new AskError(`No layer "${wrong}". Layers: ${LAYERS.join(', ')}.`);
  // `real` and `structure` are laid over the rest, not instead of it.
  const on = !layers.length || layers.every((l) => l === 'real' || l === 'structure') ? [...DEFAULT_LAYERS, ...layers] : layers;
  const all = await views(email, args);
  if (all.length > 3 && args.picture !== false) throw new AskError(`At most 3 clients in one X-ray (asked for ${all.length}). Use email_compare for more, or picture: false for the text alone.`);
  const asked = Array.isArray(args.items) ? args.items : list(args.items);
  let what = args.section;
  const count = email.numbers.size;
  if (!asked.length && !what && count > 24) what = 'S1';
  const parts = all.map((view) => ({ view, items: byNumber(asked.length ? [...new Set(asked.flatMap((a) => pick(email, view, a)))] : what ? pick(email, view, what) : view.items) }));
  const s = what && email.sections.find((q) => q.id === String(what).toUpperCase());
  const lines: string[] = [];
  if (s) lines.push(`${s.id} "${s.name}" of ${email.sections.length} sections`, '');
  if (!args.section && what) lines.push('(No section was named: this is the first. email_map lists them all.)', '');
  const data: unknown[] = [];
  for (const { view, items } of parts) {
    lines.push(viewHead(view));
    if (on.includes('edges')) lines.push(bodyText(view));
    if (!items.length) lines.push('  Nothing of it is shown here.');
    warnings(view, items, email).forEach((w) => lines.push(`! ${w}`));
    const near = neighbours(view.items);
    items.forEach((i) => lines.push(itemText(view, i, on, near)));
    lines.push('');
    data.push({ client: view.client, scale: view.scale, items: items.map((i) => ({ n: i.n, kind: i.kind, name: i.name, line: i.line, ...propsOf(view.reader, view, i) })) });
  }
  const drawn = parts.filter((p) => p.items.length);
  const picture = args.picture === false || !drawn.length ? undefined : drawPicture(drawn.map((p) => (p.items.length > 40 ? { ...p, items: p.items.slice(0, 40) } : p)), on);
  return { text: capped(lines, 'Ask for one section, fewer clients or fewer layers.'), data, picture };
}

/* ---------- one gap ---------- */

export async function gap(email: Email, args: Args): Promise<Answer> {
  if (args.from === undefined || args.to === undefined) throw new AskError(`Say "from" and "to". ${refHelp}.`);
  const all = await views(email, args);
  const lines: string[] = [];
  const data: unknown[] = [];
  const pictures: Parameters<typeof drawPicture>[0] = [];
  for (const v of all) {
    const [a, b] = [one(email, v, args.from), one(email, v, args.to)];
    lines.push(viewHead(v));
    if (!a || !b) {
      lines.push(`  ${!a ? args.from : args.to} is not shown here.`, '');
      data.push({ client: v.client, gap: null });
      continue;
    }
    lines.push(`  ${ref(a)} → ${ref(b)}`);
    const g = gapBetween(v.reader, a, b, v.items);
    if (!g) {
      const [box, inner] = a.el.contains(b.el) ? [a, b] : [b, a];
      if (box.el.contains(inner.el)) {
        (['top', 'right', 'bottom', 'left'] as const).forEach((side) => lines.push(`  ${side} ${gapText(insetOf(v.reader, box, inner, side, v.items))}`));
        data.push({ client: v.client, inside: Object.fromEntries((['top', 'right', 'bottom', 'left'] as const).map((side) => [side, insetOf(v.reader, box, inner, side, v.items).px])) });
      } else {
        lines.push('  They overlap.');
        data.push({ client: v.client, gap: null, overlap: true });
      }
      lines.push('');
      continue;
    }
    lines.push(`  ${g.axis === 'y' ? 'Down' : 'Across'}: ${g.px}${v.scale !== 1 ? ` (${round(g.px * v.scale)} on screen)` : ''}`);
    g.parts.forEach((p) => lines.push(`    ${p.px}  ${p.what}`));
    if (g.axis === 'y' && (a.leading.b > 0.7 || b.leading.t > 0.7)) lines.push(`  Between the letters: ${round(g.px + Math.max(0, a.leading.b) + Math.max(0, b.leading.t))} (line height adds the rest)`);
    lines.push('');
    data.push({ client: v.client, gap: g.px, axis: g.axis, parts: g.parts.map(({ kind, px, what }) => ({ kind, px, what })) });
    const [first, second] = a.box.t <= b.box.t ? [a, b] : [b, a];
    pictures.push({ view: v, items: [first, second], between: { gap: g, a: first, b: second } });
  }
  return { text: lines.join('\n').trim(), data, picture: args.picture === false || !pictures.length ? undefined : drawPicture(pictures.slice(0, 3), DEFAULT_LAYERS) };
}

/* ---------- one thing in full ---------- */

const GROUPS: Record<string, string[]> = {
  spacing: ['margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'gap-below', 'gap-right', 'edge-left', 'edge-right'],
  sizes: ['width', 'height', 'left', 'right', 'top'],
  fonts: ['font-family', 'font-size', 'line-height', 'font-weight', 'text-align', 'lines'],
  colours: ['color', 'background', 'contrast', 'border'],
  borders: ['border', 'border-width', 'corners'],
};

/** Who says so: the rules and attributes that set `prop` on `el`, or on what it inherits it from. */
function setters(view: Drawn, el: Element, prop: string, source: string): string[] {
  const cssProp = { corners: 'border-radius', background: 'background-color', 'border-width': 'border' }[prop] ?? prop;
  const out: string[] = [];
  const win = view.doc.defaultView!;
  const lineAt = (text: string) => {
    const at = source.indexOf(text);
    return at < 0 ? '' : ` line ${source.slice(0, at).split('\n').length}`;
  };
  const inherits = /^(color|font|line-height|text-align|letter-spacing|text-transform)/.test(cssProp);
  for (let e: Element | null = el; e && e.tagName !== 'HTML' && !out.length; e = inherits ? e.parentElement : null) {
    const own = (e as HTMLElement).style;
    if (own?.getPropertyValue(cssProp)) out.push(`style of ${tagName(view.reader, e)}: ${cssProp}: ${own.getPropertyValue(cssProp)}${own.getPropertyPriority(cssProp) ? ' !important' : ''}`);
    const attr = { 'background-color': 'bgcolor', width: 'width', height: 'height', 'text-align': 'align', color: 'color' }[cssProp];
    if (attr && e.getAttribute(attr)) out.push(`${attr}="${e.getAttribute(attr)}" of ${tagName(view.reader, e)}`);
    const visit = (rules: CSSRuleList, media: string) => {
      for (const rule of Array.from(rules)) {
        const group = rule as CSSMediaRule;
        if (group.media && group.cssRules) {
          if (win.matchMedia(group.media.mediaText).matches) visit(group.cssRules, `@media ${group.media.mediaText} `);
          continue;
        }
        const r = rule as CSSStyleRule;
        if (!r.selectorText || !r.style?.getPropertyValue(cssProp)) continue;
        let hit = false;
        try {
          hit = e!.matches(r.selectorText);
        } catch {
          // a selector of the client's own
        }
        if (hit) out.push(`${media}${r.selectorText}${lineAt(r.selectorText)}: ${cssProp}: ${r.style.getPropertyValue(cssProp)}${r.style.getPropertyPriority(cssProp) ? ' !important' : ''}`);
      }
    };
    for (const sheet of Array.from(view.doc.styleSheets)) {
      try {
        visit(sheet.cssRules, '');
      } catch {
        // a sheet from elsewhere
      }
    }
  }
  return out;
}

export async function inspect(email: Email, args: Args): Promise<Answer> {
  if (args.item === undefined) throw new AskError(`Say which "item". ${refHelp}.`);
  const all = await views(email, args);
  const lines: string[] = [];
  const data: unknown[] = [];
  const asked = list(args.properties).flatMap((p) => GROUPS[p === 'colors' ? 'colours' : p.toLowerCase()] ?? [propName(p)]);
  for (const v of all) {
    const it = one(email, v, args.item);
    lines.push(viewHead(v));
    if (!it) {
      lines.push('  Not shown here.', '');
      data.push({ client: v.client, shown: false });
      continue;
    }
    // The same email at the same width, without the client's hand in it.
    const plain = await draw(email, `width:${v.width}`);
    const twin = plain.items.find((i) => i.n === it.n);
    const now = propsOf(v.reader, v, it);
    const was = twin ? propsOf(plain.reader, plain, twin) : null;
    const changed = was ? Object.keys(now).filter((k) => !/^(left|right|edge-left|edge-right|top|href|lines|contrast)$/.test(k) && differ(was[k], now[k])) : [];
    if (asked.length) {
      lines.push(ref(it, 60));
      for (const p of asked) {
        const el = it.runs.length && /^(color|font|line-height|letter|text-)/.test(p) ? it.lines.length ? deepest(it) : it.el : it.el;
        // The colour may be painted by something on top of the thing's own tag.
        const paints = p === 'background' ? twin?.fill.from : undefined;
        const value = p in now ? now[p] : v.reader.css(el).getPropertyValue(p) || null;
        if (value === null && !(p in now)) {
          lines.push(`  ${p}: no such property`);
          continue;
        }
        lines.push(`  ${p}: ${value ?? 'none'}${changed.includes(p) ? `  (written: ${was![p] ?? 'none'})` : ''}`);
        if (!/^gap|^edge|^lines|^contrast|^left|^right|^top/.test(p)) setters(plain, paints ?? (twin && twin.el !== it.el ? (el === it.el ? twin.el : deepest(twin)) : el), p, email.index.source).slice(0, 4).forEach((s) => lines.push(`      ${s}`));
      }
    } else {
      lines.push(itemText(v, it, [...DEFAULT_LAYERS, 'structure']));
      if (changed.length) lines.push(`   Changed by the client: ${changed.map((k) => `${k} ${was![k] ?? 'none'} → ${now[k] ?? 'none'}`).join(' · ')}`);
      const rec = it.line && email.index.tags.find((t) => t.line === it.line && t.id === it.el.closest('[data-el-path]')?.getAttribute('data-el-path'));
      if (rec) lines.push(`   code: ${email.index.source.slice(rec.openStart, rec.openEnd).replace(/\s+/g, ' ').slice(0, 400)}`);
    }
    lines.push('');
    data.push({ client: v.client, shown: true, n: it.n, kind: it.kind, name: it.name, line: it.line, properties: now, changed });
  }
  if (!asked.length) lines.push(`More: properties ${Object.keys(GROUPS).join(', ')}, or any CSS name (letter-spacing): each with the rule that sets it.`);
  return { text: capped(lines, 'Ask for fewer clients or properties.'), data };
}

/** The element the first words are in. */
function deepest(it: Item): Element {
  let e = it.el;
  for (;;) {
    const kid = Array.from(e.children).find((c) => it.runs[0] && (c.textContent || '').replace(/\s+/g, ' ').includes(it.runs[0].text.slice(0, 20)));
    if (!kid) return e;
    e = kid;
  }
}

function differ(a: string | number | null | undefined, b: string | number | null | undefined): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) > 0.6;
  return normal(a) !== normal(b);
}

/* ---------- find ---------- */

export async function find(email: Email, args: Args): Promise<Answer> {
  const all = await views(email, args, ['gmail']);
  const conditions = list(typeof args.where === 'string' ? [args.where] : args.where).map(condition);
  const lines: string[] = [];
  const data: unknown[] = [];
  for (const v of all) {
    lines.push(viewHead(v));
    let items = byNumber(args.section ? pick(email, v, args.section) : v.items);
    if (args.kind) items = items.filter((i) => i.kind === String(args.kind).toLowerCase().replace(/s$/, '').replace(/^boxe$/, 'box'));
    if (args.text) items = items.filter((i) => i.name.toLowerCase().includes(args.text!.toLowerCase()));
    if (conditions.length) {
      items = items.filter((i) => {
        const p = propsOf(v.reader, v, i);
        return conditions.every((c) => (c.prop in p ? c.test(p[c.prop]) : false));
      });
    }
    if (args.odd) {
      const odd = oddOnes(v, items);
      odd.forEach((o) => lines.push(`  ${o}`));
      if (!odd.length) lines.push('  Nothing stands out.');
      data.push({ client: v.client, odd });
    } else {
      items.forEach((i) => lines.push(`  ${itemText(v, i, ['sizes', 'fonts', 'colours', 'corners']).replace(/\n\s+/g, ' · ')}`));
      lines.push(`  ${items.length} found`);
      data.push({ client: v.client, items: items.map((i) => ({ n: i.n, kind: i.kind, name: i.name, line: i.line, ...propsOf(v.reader, v, i) })) });
    }
    lines.push('');
  }
  return { text: capped(lines, 'Narrow it with kind, text, where or section.'), data };
}

/** Where most agree and one or two don't. */
export function oddOnes(v: Drawn, items: Item[]): string[] {
  const out: string[] = [];
  const props = new Map(items.map((i) => [i, propsOf(v.reader, v, i)]));
  const vote = (group: Item[], what: string, name: string, value: (i: Item) => string | number | null | undefined, near = 0) => {
    const by = new Map<string, Item[]>();
    for (const i of group) {
      const x = value(i);
      if (x !== null && x !== undefined) by.set(String(x), [...(by.get(String(x)) ?? []), i]);
    }
    const ranked = [...by.entries()].sort((a, b) => b[1].length - a[1].length);
    const total = ranked.reduce((n, [, l]) => n + l.length, 0);
    if (ranked.length < 2 || total < 3 || ranked[0][1].length / total < 0.6) return;
    for (const [x, l] of ranked.slice(1)) {
      if (l.length > 2 || (near && (Math.abs(+x - +ranked[0][0]) > near || Math.abs(+x - +ranked[0][0]) < 0.6))) continue;
      out.push(`${l.map((i) => ref(i, 30)).join(', ')}: ${name} ${x}, the other ${what} have ${ranked[0][0]}`);
    }
  };
  for (const kind of ['button', 'box', 'image', 'text'] as const) {
    const group = items.filter((i) => i.kind === kind);
    const what = { button: 'buttons', box: 'boxes', image: 'images', text: 'texts' }[kind];
    const p = (name: string) => (i: Item) => props.get(i)![name];
    if (kind === 'text') {
      vote(group, what, 'font-family', p('font-family'));
      // Texts of one size are of one role.
      const bySize = new Map<unknown, Item[]>();
      group.forEach((i) => bySize.set(`${i.runs[0].size}|${i.runs[0].weight >= 600}`, [...(bySize.get(`${i.runs[0].size}|${i.runs[0].weight >= 600}`) ?? []), i]));
      bySize.forEach((g) => {
        const of = `${g[0].runs[0].size}px texts`;
        vote(g, of, 'color', p('color'));
        vote(g, of, 'line-height', p('line-height'));
      });
      vote(group, what, 'font-size', p('font-size'), 2.5);
    } else {
      vote(group, what, 'corners', p('corners'));
      vote(group, what, 'background', kind === 'image' ? () => null : p('background'));
      if (kind === 'button') ['height', 'font-size', 'font-weight', 'color', 'padding', 'border'].forEach((n) => vote(group, what, n, p(n)));
    }
  }
  // Nearly in line is a mistake; far apart is meant.
  const byParent = new Map<Item | null, Item[]>();
  items.forEach((i) => byParent.set(i.parent, [...(byParent.get(i.parent) ?? []), i]));
  byParent.forEach((g) => vote(g.filter((i) => i.align === 'left' || i.kind !== 'text'), 'things beside it', 'left edge', (i) => round(i.box.l), 6));
  const near = neighbours(v.items);
  const pairs = new Map<string, Item[]>();
  items.forEach((i) => {
    const o = near.get(i)?.below;
    if (o) pairs.set(`${i.kind}→${o.kind}`, [...(pairs.get(`${i.kind}→${o.kind}`) ?? []), i]);
  });
  pairs.forEach((g, name) => vote(g, `${name} gaps`, 'gap-below', (i) => props.get(i)!['gap-below']));
  return [...new Set(out)];
}

/* ---------- compare ---------- */

const COMPARED = ['font-size', 'line-height', 'font-weight', 'color', 'background', 'corners', 'padding', 'border', 'gap-below', 'gap-right'];

export function changes(a: Drawn, b: Drawn, pairs: [Item, Item][], sizes: boolean): { n: number; line: string; what: Props }[] {
  const names = sizes ? [...COMPARED, 'height', 'width', 'left'] : COMPARED;
  return pairs.flatMap(([x, y]) => {
    const [p, q] = [propsOf(a.reader, a, x), propsOf(b.reader, b, y)];
    const parts = names.filter((k) => (k in p || k in q) && differ(p[k], q[k])).map((k) => [k, `${p[k] ?? 'none'} → ${q[k] ?? 'none'}`] as const);
    if (x.kind !== y.kind) parts.unshift(['kind', `${x.kind} → ${y.kind}`]);
    if (x.name !== y.name && x.kind !== 'box') parts.unshift(['words', `"${x.name.slice(0, 40)}" → "${y.name.slice(0, 40)}"`]);
    return parts.length ? [{ n: y.n, line: `  ${ref(y, 32)}: ${parts.map(([k, v]) => `${k} ${v}`).join(' · ')}`, what: Object.fromEntries(parts) }] : [];
  });
}

export async function compare(email: Email, args: Args, before?: Email): Promise<Answer> {
  const lines: string[] = [];
  const data: unknown[] = [];
  if (before) {
    lines.push(`Changes from ${before.id} to ${email.id}`, '');
    for (const client of clientIds(args.clients)) {
      const [a, b] = await Promise.all([draw(before, client, !!args.dark), draw(email, client, !!args.dark)]);
      const { pairs, gone, fresh } = match(a.items, args.section ? pick(email, b, args.section) : b.items);
      const diff = changes(a, b, pairs, true);
      lines.push(viewHead(b), ...diff.map((d) => d.line));
      if (a.page.color !== b.page.color) lines.push(`  page background ${a.page.color} → ${b.page.color}`);
      if (!args.section) gone.forEach((i) => lines.push(`  gone: ${ref(i)}`));
      fresh.forEach((i) => lines.push(`  new: ${ref(i)}`));
      if (Math.abs(a.height - b.height) > 0.6) lines.push(`  height of the email ${a.height} → ${b.height}`);
      if (!diff.length && !gone.length && !fresh.length) lines.push('  No change in what is seen.');
      lines.push('');
      data.push({ client, changes: diff.map(({ n, what }) => ({ n, ...what })), gone: gone.map((i) => i.name), new: fresh.map((i) => i.n) });
    }
    return { text: capped(lines, 'Ask for one client or section.'), data };
  }
  const ids = clientIds(args.clients, ['gmail', ...CLIENTS.map((c) => c.id).filter((c) => c !== 'gmail')]);
  if (ids.length < 2) throw new AskError('Name two or more clients to compare, or "before" with an earlier id.');
  const [base, ...rest] = await Promise.all(ids.map((c) => draw(email, c, !!args.dark)));
  const part = (v: Drawn) => (args.section ? pick(email, v, args.section) : v.items);
  lines.push(`Differences from ${viewHead(base)}`, '(sizes are compared between clients of the same width)', '');
  const said = new Map<string, string>();
  for (const v of rest) {
    const mine = part(v);
    const pairs = part(base).flatMap((x) => {
      const y = mine.find((i) => i.n === x.n);
      return y ? [[x, y] as [Item, Item]] : [];
    });
    const diff = changes(base, v, pairs, v.width === base.width);
    const lost = part(base).filter((x) => !mine.some((i) => i.n === x.n)).map((i) => i.n);
    const extra = mine.filter((x) => !part(base).some((i) => i.n === x.n)).map((i) => i.n);
    const body = [...(lost.length ? [`  not shown: ${ranges(lost)}`] : []), ...(extra.length ? [`  only here: ${ranges(extra)}`] : []), ...diff.map((d) => d.line)].join('\n') || '  The same.';
    const twin = said.get(body);
    lines.push(viewHead(v), twin && body !== '  The same.' ? `  The same differences as ${twin}.` : body, '');
    if (!twin) said.set(body, v.client);
    data.push({ client: v.client, lost, extra, changes: diff.map(({ n, what }) => ({ n, ...what })) });
  }
  return { text: capped(lines.flatMap((l) => l.split('\n')), 'Ask for one section or fewer clients.'), data: { base: base.client, clients: data } };
}

/** The same thing before and after an edit: by its words and kind, then by its place between two that match. */
export function match(before: Item[], after: Item[]): { pairs: [Item, Item][]; gone: Item[]; fresh: Item[] } {
  const pairs: [Item, Item][] = [];
  const left = new Set(before);
  const open = new Set(after);
  const join = (a: Item, b: Item) => {
    pairs.push([a, b]);
    left.delete(a);
    open.delete(b);
  };
  const named = (i: Item) => `${i.kind === 'button' ? 'text' : i.kind}|${i.name}`;
  const called = new Map<string, Item[]>();
  for (const a of before) (called.get(named(a)) ?? called.set(named(a), []).get(named(a))!).push(a);
  for (const b of after) {
    const a = called.get(named(b))?.shift();
    if (a) join(a, b);
  }
  for (const b of [...open]) {
    const at = after.indexOf(b);
    const prev = pairs.find(([, y]) => y === after[at - 1])?.[0];
    const a = before[prev ? before.indexOf(prev) + 1 : 0];
    if (a && left.has(a) && a.kind === b.kind) join(a, b);
  }
  return { pairs: pairs.sort((x, y) => x[1].n - y[1].n), gone: [...left], fresh: [...open] };
}

/* ---------- check ---------- */

export async function check(email: Email, args: Args): Promise<Answer> {
  const rules = args.rules;
  if (!Array.isArray(rules) || !rules.length) throw new AskError('Give "rules": [{ "item": "button", "property": "corners", "equals": 8 }, { "gap": ["#3", "#4"], "min": 16, "max": 24 }].');
  const all = await views(email, args, CLIENTS.map((c) => c.id));
  const results = rules.map((rule) => {
    const isGap = Array.isArray(rule.gap);
    if (isGap ? rule.gap!.length !== 2 : rule.item === undefined || !rule.property) throw new AskError(`A rule needs "gap": [from, to], or "item" and "property": ${JSON.stringify(rule)}`);
    if (rule.equals === undefined && rule.min === undefined && rule.max === undefined && !rule.one_of) throw new AskError(`A rule needs equals, min, max or one_of: ${JSON.stringify(rule)}`);
    const prop = isGap ? 'gap' : propName(rule.property!);
    const want = [rule.equals !== undefined && `= ${rule.equals}`, rule.min !== undefined && `≥ ${rule.min}`, rule.max !== undefined && `≤ ${rule.max}`, rule.one_of && `one of ${rule.one_of.join(', ')}`].filter(Boolean).join(' and ');
    const fits = (v: string | number | null | undefined) => {
      if (v === null || v === undefined) return false;
      const same = (w: string | number) => (typeof v === 'number' && !Number.isNaN(Number(normal(w))) ? Math.abs(v - Number(normal(w))) <= 0.5 : normal(v) === normal(w));
      const n = parseFloat(String(v));
      return (rule.equals === undefined || same(rule.equals)) && (rule.min === undefined || n >= rule.min - 0.05) && (rule.max === undefined || n <= rule.max + 0.05) && (!rule.one_of || rule.one_of.some(same));
    };
    const fails: { client: string; why: string }[] = [];
    for (const v of all) {
      if (isGap) {
        const [a, b] = rule.gap!.map((x) => one(email, v, x));
        const g = a && b && gapBetween(v.reader, a, b, v.items);
        if (!a || !b) fails.push({ client: v.client, why: `${!a ? rule.gap![0] : rule.gap![1]} is not shown` });
        else if (!g) fails.push({ client: v.client, why: apart(a.box, b.box) ? 'no gap' : 'they overlap' });
        else if (!fits(g.px)) fails.push({ client: v.client, why: gapText(g) });
        continue;
      }
      const items = byNumber(pick(email, v, rule.item!));
      if (!items.length) fails.push({ client: v.client, why: `${rule.item} is not shown` });
      const bad = items.map((i) => ({ i, p: propsOf(v.reader, v, i) })).filter(({ p }) => {
        if (!items.some((i) => prop in propsOf(v.reader, v, i))) throw new AskError(`No property "${prop}" on ${rule.item}. Known: ${Object.keys(p).join(', ')}.`);
        return !fits(p[prop]);
      });
      if (bad.length) fails.push({ client: v.client, why: bad.slice(0, 6).map(({ i, p }) => `#${i.n} has ${p[prop] ?? 'none'}${prop === 'corners' && i.hiddenCorners ? ` (set to ${cornersText(i.hiddenCorners.set)}, ${i.hiddenCorners.why})` : ''}`).join(', ') + (bad.length > 6 ? ` and ${bad.length - 6} more` : '') });
    }
    return { rule: `${isGap ? `gap ${rule.gap!.join(' → ')}` : `${prop} of ${rule.item}`} ${want}`, pass: !fails.length, fails };
  });
  const failed = results.filter((r) => !r.pass).length;
  const lines = [`${failed ? 'FAIL' : 'PASS'}: ${results.length - failed} of ${results.length} rules hold in ${all.length} ${all.length === 1 ? 'client' : 'clients'}`, ''];
  for (const r of results) {
    lines.push(`${r.pass ? 'pass' : 'FAIL'}  ${r.rule}`);
    // Clients that fail in the same way, once.
    const by = new Map<string, string[]>();
    r.fails.forEach((x) => by.set(x.why, [...(by.get(x.why) ?? []), x.client]));
    by.forEach((clients, why) => lines.push(`      ${clients.length === all.length ? 'everywhere' : clients.join(', ')}: ${why}`));
  }
  return { text: capped(lines, 'Ask for fewer rules or clients.'), data: { pass: !failed, clients: all.map((v) => v.client), results } };
}

