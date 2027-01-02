/** What an agent can ask of an email: each answer is text, sometimes with a picture. */
import { AskError, type Drawn, type Email, clientIds, CLIENTS, draw } from './engine';
import { cornersText, height, round, tagName, width } from './facts';
import { gapBetween, insetOf, neighbours } from './gaps';
import { type Picture, drawPicture } from './picture';
import { KINDS, type Props, alike, condition, known, normal, pick, propName, propsOf, propsPerStyle, refHelp, valueOf } from './refs';
import { ruleLine, rulesIn, strength } from './rules';
import { DEFAULT_LAYERS, LAYERS, type Layer, bodyText, briefly, fontText, gapText, itemText, ranges, ref, rhythm, viewHead, warnings } from './sheet';
import type { Gap, Item } from './types';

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
  /** Of a box and what is in it: only this one. */
  side?: string;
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
const views = (email: Email, args: Args, fallback?: string[]) => Promise.all(clientIds(args.clients, fallback, !!args.dark).map((c) => draw(email, c, !!args.dark)));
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
  const data: unknown[] = [];
  const parts: { head: string[]; list: string[] }[] = [];
  let first: string[] | undefined;
  const from = args.section ? email.sections.findIndex((s) => s.id === String(args.section).trim().toUpperCase()) : 0;
  if (from < 0) throw new AskError(`No section ${args.section}: this email has S1 to S${email.sections.length}.`);
  for (const v of all) {
    const head = [viewHead(v), `  ${v.items.length} things · ${v.height} tall · page background ${v.page.color}${v.page.from ? ` (from ${tagName(v.reader, v.page.from)})` : ''}`];
    v.notes.forEach((n) => head.push(`  ! ${n}`));
    const warn = warnings(v, v.items, email);
    briefly(warn).forEach((w) => head.push(`  ! ${w}`));
    const by = new Map(v.items.map((i) => [i.n, i]));
    const sections = email.sections.map((s) => {
      const items = s.items.flatMap((n) => by.get(n) ?? []);
      return { id: s.id, name: s.name, items: s.items, shown: items.length, top: items.length ? round(Math.min(...items.map((i) => i.box.t))) : null, height: items.length ? round(Math.max(...items.map((i) => i.box.b)) - Math.min(...items.map((i) => i.box.t))) : 0, gaps: rhythm(v, items) };
    });
    const gaps = sections.map((s) => (!s.shown ? 'NOT SHOWN' : `${s.shown === s.items.length ? '' : `${s.shown} of ${s.items.length} shown · `}gaps down ${s.gaps || 'none'}`));
    // What the sections are is said once; of the other inboxes only where it isn't the same.
    if (!first) parts.push({ head, list: sections.slice(from).map((s, i) => `  ${s.id} "${s.name}" · ${ranges(s.items)} · ${s.shown ? `${s.height} tall at ${s.top} · ` : ''}${gaps[from + i]}`) });
    else {
      const other: string[] = [];
      for (let i = from; i < gaps.length; i++) {
        if (gaps[i] === first[i]) continue;
        let end = i;
        while (gaps[i] === 'NOT SHOWN' && gaps[end + 1] === 'NOT SHOWN' && first[end + 1] !== 'NOT SHOWN') end++;
        other.push(`  ${sections[i].id}${end > i ? ` to ${sections[end].id}` : ''} ${gaps[i]}`);
        i = end;
      }
      parts.push({ head: [...head, other.length ? `  Other than in ${all[0].client}:` : `  Gaps as in ${all[0].client}.`], list: other });
    }
    first ??= gaps;
    data.push({ client: v.client, width: v.width, height: v.height, scale: v.scale, background: v.page.color, warnings: [...v.notes, ...warn], sections });
  }
  /* A very long email: what the sections are counts most, and whatever is left out says how to get it. */
  const length = (l: string[]) => l.reduce((n, s) => n + s.length + 1, 0);
  const cut = (list: string[], room: number, more: (left: number) => string) => {
    let [n, size] = [0, 0];
    while (n < list.length && (size += list[n].length + 1) <= room) n++;
    return n === list.length ? list : [...list.slice(0, n), more(n)];
  };
  let room = LIMIT - parts.reduce((n, p) => n + length(p.head), 0);
  const lines: string[] = [];
  const [main, ...others] = parts;
  const lists = others.map((p, i) => cut(p.list, Math.max(600, (room * 0.4) / others.length), (n) => `  … and ${p.list.length - n} more: ask for ${all[i + 1].client} alone.`));
  room -= lists.reduce((n, l) => n + length(l), 0);
  const last = email.sections[email.sections.length - 1]?.id;
  [cut(main.list, Math.max(2000, room), (n) => `  … ${email.sections[from + n].id} to ${last} are left out: email_map with "section": "${email.sections[from + n].id}" goes on from there.`), ...lists].forEach((l, i) => lines.push(...parts[i].head, ...l, ''));
  lines.push('Next: email_xray with a section, such as section "S1".');
  return { text: lines.join('\n'), data };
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
    if (!items.length) lines.push(view.clip?.cut ? '  Nothing of it is shown here: Gmail cuts the email off before it.' : '  Nothing of it is shown here.');
    view.notes.filter((n) => n.startsWith('Cut off by')).forEach((n) => lines.push(`! ${n}`));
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

/** A list of selectors, one by one. */
const selectorsOf = (list: string) => list.split(/,(?![^([]*[)\]])/).map((s) => s.trim());

/** Who says so: the rules and attributes that set `prop` on `el`, or on what it inherits it from. The one that wins is first. */
function setters(view: Drawn, el: Element, prop: string, source: string): string[] {
  const cssProp = { corners: 'border-radius', background: 'background-color', 'border-width': 'border' }[prop] ?? prop;
  const out: { text: string; important: boolean; strength: number }[] = [];
  const win = view.doc.defaultView!;
  const code = rulesIn(source);
  // The same selector twice: the second here is the second there.
  const had = new Map<string, number>();
  const count = (rule: CSSStyleRule, nested: boolean) => {
    const key = `${nested}|${rule.selectorText}`;
    const nth = had.get(key) ?? 0;
    had.set(key, nth + 1);
    return nth;
  };
  const inherits = /^(color|font|line-height|text-align|letter-spacing|text-transform)/.test(cssProp);
  for (let e: Element | null = el; e && e.tagName !== 'HTML' && !out.length; e = inherits ? e.parentElement : null) {
    had.clear();
    const own = (e as HTMLElement).style;
    if (own?.getPropertyValue(cssProp)) {
      const important = !!own.getPropertyPriority(cssProp);
      out.push({ text: `style of ${tagName(view.reader, e)}: ${cssProp}: ${own.getPropertyValue(cssProp)}${important ? ' !important' : ''}`, important, strength: Infinity });
    }
    const attr = { 'background-color': 'bgcolor', width: 'width', height: 'height', 'text-align': 'align', color: 'color' }[cssProp];
    if (attr && e.getAttribute(attr)) out.push({ text: `${attr}="${e.getAttribute(attr)}" of ${tagName(view.reader, e)}`, important: false, strength: -1 });
    const visit = (rules: CSSRuleList, media: string) => {
      for (const rule of Array.from(rules)) {
        const group = rule as CSSMediaRule;
        if (group.media && group.cssRules) {
          if (win.matchMedia(group.media.mediaText).matches) visit(group.cssRules, `@media ${group.media.mediaText} `);
          continue;
        }
        const r = rule as CSSStyleRule;
        if (!r.selectorText || !r.style?.getPropertyValue(cssProp)) continue;
        const nth = count(r, !!media);
        // Of a list, the strongest one that is meant.
        const hits = selectorsOf(r.selectorText).filter((one) => {
          try {
            return e!.matches(one);
          } catch {
            return false; // a selector of the client's own
          }
        });
        const hit = hits.length > 0;
        const line = hit && ruleLine(code, r.selectorText, !!media, cssProp, nth);
        const important = !!r.style.getPropertyPriority(cssProp);
        if (hit) out.push({ text: `${media}${r.selectorText}${line ? ` line ${line}` : ''}: ${cssProp}: ${r.style.getPropertyValue(cssProp)}${important ? ' !important' : ''}`, important, strength: Math.max(...hits.map(strength)) });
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
  // As the cascade goes: !important, then the stronger one, then the later one.
  return out
    .reverse()
    .sort((a, b) => Number(b.important) - Number(a.important) || (a.strength === b.strength ? 0 : b.strength - a.strength))
    .map((s) => s.text);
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
  conditions.forEach((c) => known(c.prop));
  const kind = args.kind && String(args.kind).toLowerCase().replace(/s$/, '').replace(/^boxe$/, 'box');
  if (kind && !KINDS.includes(kind)) throw new AskError(`No kind "${args.kind}". Kinds: ${KINDS.join(', ')}.`);
  const lines: string[] = [];
  const data: unknown[] = [];
  for (const v of all) {
    lines.push(viewHead(v));
    let items = byNumber(args.section ? pick(email, v, args.section) : v.items);
    if (kind) items = items.filter((i) => i.kind === kind);
    const words = new Map<Item, string>();
    if (args.text) items = items.filter((i) => i.name.toLowerCase().includes(args.text!.toLowerCase()));
    if (conditions.length) {
      items = items.filter((i) => {
        const hit = propsPerStyle(v.reader, v, i).find(({ props }) =>
          conditions.every((c) => {
            const value = valueOf(v, i, props, c.prop);
            return value !== undefined && c.test(value);
          }));
        if (hit?.words) words.set(i, hit.words);
        return !!hit;
      });
    }
    if (args.odd) {
      const odd = oddOnes(v, items);
      odd.forEach((o) => lines.push(`  ${o}`));
      if (!odd.length) lines.push('  Nothing stands out.');
      data.push({ client: v.client, odd });
    } else {
      items.forEach((i) => lines.push(`  ${itemText(v, i, ['sizes', 'fonts', 'colours', 'corners']).replace(/\n\s+/g, ' · ')}${words.has(i) ? ` · HERE: "${words.get(i)!.slice(0, 40)}"` : ''}`));
      lines.push(`  ${items.length} found`);
      data.push({ client: v.client, items: items.map((i) => ({ n: i.n, kind: i.kind, name: i.name, line: i.line, ...propsOf(v.reader, v, i), ...(words.has(i) ? { here: words.get(i) } : {}) })) });
    }
    lines.push('');
  }
  return { text: capped(lines, 'Narrow it with kind, text, where or section.'), data };
}

/** Its tag, which child it is, and the tags around it. */
function placeOf(el: Element): string {
  const up: string[] = [];
  for (let e: Element | null = el.parentElement; e && e.tagName !== 'BODY' && up.length < 8; e = e.parentElement) up.push(e.tagName);
  return `${el.tagName}${Array.from(el.parentElement?.children ?? []).indexOf(el)} ${up.join(' ')}`;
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
      // The same place in rows that are alike: a 14px one among the 15px ones, however many headings there are.
      const byPlace = new Map<string, Item[]>();
      group.forEach((i) => byPlace.set(placeOf(i.el), [...(byPlace.get(placeOf(i.el)) ?? []), i]));
      const had = out.length;
      byPlace.forEach((g) => vote(g, 'texts in such a place', 'font-size', p('font-size'), 2.5));
      if (out.length === had) vote(group, what, 'font-size', p('font-size'), 2.5);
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

/** Of two versions in one inbox; between inboxes these differ by design, or can't. */
const EDITED = ['font-family', 'font-style', 'text-align', 'text-decoration', 'text-transform', 'letter-spacing', 'shadow', 'alt', 'src'];
const links = (i: Item) => [...new Set([i.href, ...i.runs.map((r) => r.href)].filter(Boolean))].join(', ') || 'none';
/** The other looks in a text, after its first. */
const styles = (i: Item) =>
  i.runs
    .slice(1)
    .map((r) => `"${r.text.slice(0, 24)}" ${[fontText(r), r.color, r.on !== i.runs[0].on && r.on && `on ${r.on}`, r.decoration, r.transform, r.spacing && `spaced ${r.spacing}`].filter(Boolean).join(' ')}`)
    .join('; ') || 'none';
/** Words and looks apart: new words are not a new look. */
const looksOf = (i: Item) => styles(i).replace(/"[^"]*" /g, '');

/** Which of these stand elsewhere in the order than before: as few as explain it. Each with what it comes after now and before. */
function movedIn(pairs: [Item, Item][]): Map<Item, string> {
  const own = pairs.filter(([, y]) => y.kind !== 'box');
  const was = [...own].sort((p, q) => p[0].n - q[0].n);
  const at = new Map(was.map((p, i) => [p, i]));
  // The longest run that kept its order stays; the rest moved.
  const best: number[] = [];
  const back: number[] = [];
  let end = -1;
  own.forEach((p, i) => {
    [best[i], back[i]] = [1, -1];
    for (let j = 0; j < i; j++) if (at.get(own[j])! < at.get(p)! && best[j] + 1 > best[i]) [best[i], back[i]] = [best[j] + 1, j];
    if (end < 0 || best[i] > best[end]) end = i;
  });
  const kept = new Set<number>();
  for (let i = end; i >= 0; i = back[i]) kept.add(i);
  const after = (i?: Item) => (i ? `after "${i.name.slice(0, 30)}"` : 'first');
  return new Map(own.flatMap((p, i) => (kept.has(i) ? [] : [[p[1], `${after(was[at.get(p)! - 1]?.[0])} → ${after(own[i - 1]?.[1])}`] as const])));
}

const COMPARED = ['font-size', 'line-height', 'font-weight', 'color', 'background', 'corners', 'padding', 'border', 'gap-below', 'gap-right'];

export function changes(a: Drawn, b: Drawn, pairs: [Item, Item][], sizes: boolean, edit = false): { n: number; line: string; what: Props }[] {
  const names = [...COMPARED, ...(edit ? EDITED : []), ...(sizes ? ['height', 'width', 'left'] : [])];
  const moved = edit ? movedIn(pairs) : null;
  return pairs.flatMap(([x, y]) => {
    const [p, q] = [propsOf(a.reader, a, x), propsOf(b.reader, b, y)];
    const parts: (readonly [string, string])[] = names.filter((k) => (k in p || k in q) && differ(p[k], q[k])).map((k) => [k, `${p[k] ?? 'none'} → ${q[k] ?? 'none'}`] as const);
    if (edit) {
      if (links(x) !== links(y)) parts.push(['href', `${links(x)} → ${links(y)}`]);
      if (looksOf(x) !== looksOf(y)) parts.push(['styles', `${styles(x)} → ${styles(y)}`]);
      if (x.file && y.file && x.file !== y.file && x.src === y.src) parts.push(['src', `${x.src} → another picture in the same file`]);
      if (moved!.has(y)) parts.unshift(['place', moved!.get(y)!]);
    }
    if (x.kind !== y.kind) parts.unshift(['kind', `${x.kind} → ${y.kind}`]);
    if (x.name !== y.name && x.kind !== 'box' && x.kind !== 'line' && !parts.some(([k]) => k === 'alt' || (k === 'src' && y.kind === 'image'))) parts.unshift(['words', `"${x.name.slice(0, 40)}" → "${y.name.slice(0, 40)}"`]);
    return parts.length ? [{ n: y.n, line: `  ${ref(y, 32)}: ${parts.map(([k, v]) => `${k} ${v}`).join(' · ')}`, what: Object.fromEntries(parts) }] : [];
  });
}

export async function compare(email: Email, args: Args, before?: Email): Promise<Answer> {
  const lines: string[] = [];
  const data: unknown[] = [];
  if (before) {
    lines.push(`Changes from ${before.id} to ${email.id}`, '');
    for (const client of clientIds(args.clients, undefined, !!args.dark)) {
      const [a, b] = await Promise.all([draw(before, client, !!args.dark), draw(email, client, !!args.dark)]);
      const { pairs, gone, fresh } = match(a.items, args.section ? pick(email, b, args.section) : b.items);
      const diff = changes(a, b, pairs, true, true);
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
  const ids = clientIds(args.clients, ['gmail', ...CLIENTS.map((c) => c.id).filter((c) => c !== 'gmail')], !!args.dark);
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

/**
 * The longest run of things with the same words both have in the same order, as
 * pairs of places. Of several that fit, one that stands where it stood: the
 * same icon three times in a row is three things.
 */
function inOrder(a: Item[], b: Item[], named: (i: Item) => string): [number, number][] {
  const [x, y] = [a.map(named), b.map(named)];
  const stays = (i: number, j: number) => Math.abs(a[i].box.l - b[j].box.l) < 1 && Math.abs(a[i].box.r - b[j].box.r) < 1;
  // Without alt text a picture goes by its file: another size of it is another picture.
  const fits = (i: number, j: number) => x[i] === y[j] && (a[i].kind !== 'image' || !!a[i].alt || (Math.abs(width(a[i].box) - width(b[j].box)) < 1 && Math.abs(height(a[i].box) - height(b[j].box)) < 1));
  const out: [number, number][] = [];
  let [from, endA, endB] = [0, a.length, b.length];
  const same = (i: number, j: number) => fits(i, j) && stays(i, j);
  while (from < endA && from < endB && same(from, from)) out.push([from, from++]);
  const tail: [number, number][] = [];
  while (endA > from && endB > from && same(endA - 1, endB - 1)) tail.push([--endA, --endB]);
  const [n, m] = [endA - from, endB - from];
  // Two emails that have little in common: not worth the memory.
  if (n && m && n * m <= 2e7) {
    const row = m + 1;
    const best = new Uint16Array((n + 1) * row);
    const worth = (i: number, j: number) => (fits(from + i, from + j) ? (stays(from + i, from + j) ? 4 : 3) : 0);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--) {
        const w = worth(i, j);
        best[i * row + j] = Math.max(best[(i + 1) * row + j], best[i * row + j + 1], w && w + best[(i + 1) * row + j + 1]);
      }
    for (let i = 0, j = 0; i < n && j < m; ) {
      const w = worth(i, j);
      if (w && best[i * row + j] === w + best[(i + 1) * row + j + 1]) out.push([from + i++, from + j++]);
      else if (best[(i + 1) * row + j] >= best[i * row + j + 1]) i++;
      else j++;
    }
  }
  return [...out, ...tail];
}

/**
 * The same thing before and after an edit: by its words and kind, in the order
 * they come (ten "Learn more" are ten things); then by its place between two
 * that match; what is left and has the same words was moved.
 */
export function match(before: Item[], after: Item[]): { pairs: [Item, Item][]; gone: Item[]; fresh: Item[] } {
  const pairs: [Item, Item][] = [];
  const left = new Set(before);
  const open = new Set(after);
  const was = new Map<Item, Item>();
  const join = (a: Item, b: Item) => {
    pairs.push([a, b]);
    was.set(b, a);
    left.delete(a);
    open.delete(b);
  };
  const named = (i: Item) => `${i.kind === 'button' ? 'text' : i.kind}|${i.name}`;
  inOrder(before, after, named).forEach(([i, j]) => join(before[i], after[j]));
  const place = new Map(before.map((i, n) => [i, n]));
  const beside = (only: (a: Item, b: Item) => boolean) => {
    for (const b of [...open]) {
      const prev = was.get(after[after.indexOf(b) - 1]);
      const a = before[prev ? place.get(prev)! + 1 : 0];
      if (a && left.has(a) && a.kind === b.kind && only(a, b)) join(a, b);
    }
  };
  const count = (list: Iterable<Item>) => {
    const by = new Map<string, number>();
    for (const i of list) by.set(named(i), (by.get(named(i)) ?? 0) + 1);
    return by;
  };
  // Words that are in one place only, before and now, are the same thing wherever they went.
  const [once, still] = [count(before), count(after)];
  const moved = (i: Item) => once.get(named(i)) === 1 && still.get(named(i)) === 1;
  beside((a, b) => !moved(a) && !moved(b));
  const called = new Map<string, Item[]>();
  for (const a of left) (called.get(named(a)) ?? called.set(named(a), []).get(named(a))!).push(a);
  for (const b of [...open]) {
    const a = called.get(named(b))?.shift();
    if (a) join(a, b);
  }
  beside(() => true);
  return { pairs: pairs.sort((x, y) => x[1].n - y[1].n), gone: [...left], fresh: [...open] };
}

/* ---------- check ---------- */

const COLOURED = ['color', 'background', 'contrast', 'border', 'shadow'];
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
type Limit = 'min' | 'max';

export async function check(email: Email, args: Args): Promise<Answer> {
  const rules = args.rules;
  if (!Array.isArray(rules) || !rules.length) throw new AskError('Give "rules": [{ "item": "button", "property": "corners", "equals": 8 }, { "gap": ["#3", "#4"], "min": 16, "max": 24 }].');
  const all = await views(email, args, CLIENTS.map((c) => c.id));
  const results = rules.map((rule) => {
    const isGap = Array.isArray(rule.gap);
    if (isGap ? rule.gap!.length !== 2 : rule.item === undefined || !rule.property) throw new AskError(`A rule needs "gap": [from, to], or "item" and "property": ${JSON.stringify(rule)}`);
    if (rule.equals === undefined && rule.min === undefined && rule.max === undefined && !rule.one_of) throw new AskError(`A rule needs equals, min, max or one_of: ${JSON.stringify(rule)}`);
    if (rule.side !== undefined && !SIDES.includes(rule.side as (typeof SIDES)[number])) throw new AskError(`"side" can be ${SIDES.join(', ')}, not "${rule.side}".`);
    const limit = (k: Limit) => {
      if (rule[k] === undefined) return undefined;
      const n = parseFloat(String(rule[k]));
      if (Number.isNaN(n)) throw new AskError(`"${k}" has to be a number, not "${rule[k]}".`);
      return n;
    };
    const [min, max] = [limit('min'), limit('max')];
    const prop = isGap ? 'gap' : propName(rule.property!);
    if (!isGap) known(prop);
    const want = [rule.equals !== undefined && `= ${rule.equals}`, min !== undefined && `≥ ${min}`, max !== undefined && `≤ ${max}`, rule.one_of && `one of ${rule.one_of.join(', ')}`].filter(Boolean).join(' and ');
    const fits = (v: string | number | null | undefined) => {
      if (v === null || v === undefined) return false;
      const n = parseFloat(String(v));
      return (rule.equals === undefined || alike(v, rule.equals)) && (min === undefined || n >= min - 0.05) && (max === undefined || n <= max + 0.05) && (!rule.one_of || rule.one_of.some((w) => alike(v, w)));
    };
    const fails: { client: string; why: string }[] = [];
    // Light colours say nothing of dark ones.
    const unknown = COLOURED.includes(prop) ? all.filter((v) => v.light) : [];
    for (const v of all) {
      if (unknown.includes(v)) continue;
      if (isGap) {
        const [a, b] = rule.gap!.map((x) => one(email, v, x));
        if (!a || !b) {
          fails.push({ client: v.client, why: `${!a ? rule.gap![0] : rule.gap![1]} is not shown` });
          continue;
        }
        const [box, inner] = a.el.contains(b.el) ? [a, b] : [b, a];
        let wrong: string[];
        if (a !== b && box.kind === 'box' && box.el.contains(inner.el)) wrong = SIDES.filter((s) => !rule.side || s === rule.side).map((s) => [s, insetOf(v.reader, box, inner, s, v.items)] as [string, Gap]).filter(([, g]) => !fits(g.px)).map(([s, g]) => `${s} ${gapText(g)}`);
        else {
          const g = gapBetween(v.reader, a, b, v.items);
          wrong = !g ? ['they overlap'] : fits(g.px) ? [] : [gapText(g)];
        }
        if (wrong.length) fails.push({ client: v.client, why: wrong.join(' | ') });
        continue;
      }
      const items = byNumber(pick(email, v, rule.item!));
      if (!items.length) {
        fails.push({ client: v.client, why: `${rule.item} is not shown` });
        continue;
      }
      const values = items.map((i) => ({ i, each: propsPerStyle(v.reader, v, i).map(({ words, props }) => ({ words, value: valueOf(v, i, props, prop) })) }));
      // A link in the middle of a text: only its words have an address.
      values.forEach((q) => q.each.some((e) => e.value !== undefined) && (q.each = q.each.filter((e) => e.value !== undefined)));
      if (values.every(({ each }) => each[0].value === undefined)) throw new AskError(`No property "${prop}" on ${rule.item}: it is ${[...new Set(items.map((i) => i.kind))].join(', ')}.`);
      const bad = values.flatMap(({ i, each }) => each.filter(({ value }) => !fits(value)).slice(0, 2).map((e) => ({ i, ...e })));
      if (bad.length) fails.push({ client: v.client, why: bad.slice(0, 6).map(({ i, words, value }) => `#${i.n}${words ? ` "${words.slice(0, 24)}"` : ''} has ${value ?? 'none'}${prop === 'corners' && i.hiddenCorners ? ` (set to ${cornersText(i.hiddenCorners.set)}, ${i.hiddenCorners.why})` : ''}`).join(', ') + (bad.length > 6 ? ` and ${bad.length - 6} more` : '') });
    }
    return { rule: `${isGap ? `gap ${rule.gap!.join(' → ')}${rule.side ? ` (${rule.side})` : ''}` : `${prop} of ${rule.item}`} ${want}`, pass: !fails.length && unknown.length < all.length, fails, ...(unknown.length ? { unknown: unknown.map((v) => v.client) } : {}) };
  });
  const failed = results.filter((r) => r.fails.length).length;
  const open = results.filter((r) => !r.pass && !r.fails.length).length;
  const lines = [`${failed ? 'FAIL' : open ? 'NOT KNOWN' : 'PASS'}: ${results.length - failed - open} of ${results.length} rules hold in ${all.length} ${all.length === 1 ? 'client' : 'clients'}`, ''];
  for (const r of results) {
    lines.push(`${r.pass ? 'pass' : r.fails.length ? 'FAIL' : '?   '}  ${r.rule}`);
    // Clients that fail in the same way, once.
    const by = new Map<string, string[]>();
    r.fails.forEach((x) => by.set(x.why, [...(by.get(x.why) ?? []), x.client]));
    by.forEach((clients, why) => lines.push(`      ${clients.length === all.length ? 'everywhere' : clients.join(', ')}: ${why}`));
    if (r.unknown) lines.push(`      not checked in ${r.unknown.join(', ')}: how it does dark mode is not known`);
  }
  return { text: capped(lines, 'Ask for fewer rules or clients.'), data: { pass: !failed && !open, clients: all.map((v) => v.client), results } };
}
