/**
 * What the `.mah` code view says about the thing under the pointer: a tag
 * and what it takes, an attribute and its values, a component's props, a
 * variable's value, a picture. What can be added or changed there is a link
 * that does it (`CodeChange`).
 *
 * From `mah/schema.ts` and the open project, like completions. Pure: HTML
 * for the hover out, no Monaco.
 */
import type { AttrSpec } from '../mah/schema';
import { GLOBAL_ATTRS, TAGS, useful } from '../mah/schema';
import { type CompletionContext, attrsFor } from './completions';
import { type CodeChange, type SourceAttr, type SourceTag, addAttr, attrOf, removeAttr, setAttr, sourceTags, tagAt } from './sourceTags';

export interface HelpCard {
  start: number;
  end: number;
  /** HTML, one per part (the hover draws a line between them). */
  parts: string[];
  /** A picture to show in it. */
  image?: string;
}

/** Makes `text` a link that does `change`. */
export type LinkMaker = (text: string, change: CodeChange, title: string) => string;

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Written on one line: a blank line would end the HTML for Markdown. */
const code = (s: string) => `<code>${escapeHtml(s.replace(/\s+/g, ' '))}</code>`;
const short = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** As many attributes as show before "More". */
const SHOWN = 6;

/** What is around the tag, for `attrsFor`: the names of its parents. */
export function parentsOf(tag: SourceTag): { name: string; attrs: string[] }[] {
  const out: { name: string; attrs: string[] }[] = [];
  for (let t = tag.parent; t; t = t.parent) out.unshift({ name: t.name, attrs: t.attrs.map((a) => a.name) });
  return out;
}

/** A tag's attributes, and which of them it can't do without. */
export const specsOf = (tag: SourceTag, ctx: CompletionContext) => attrsFor(tag.name, ctx, parentsOf(tag));

const px = (v?: string) => /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/.exec(v ?? '')?.[1];

/** The width columns stack at in this file, and who says so. */
export function stackWidth(tags: SourceTag[]): { width: string; from: string } | undefined {
  const body = tags.find((t) => t.name === 'body' && !t.closing);
  if (!body) return undefined;
  const own = px(attrOf(body, 'stack-at')?.value);
  return own ? { width: `${own}px`, from: 'set on <body>' } : { width: '600px', from: 'as <body> sets no other' };
}

/** What a row does on phones, as it is written now. */
export function rowFact(row: SourceTag, tags: SourceTag[]): string {
  const on = attrOf(row, 'stack-on');
  if (on) return /\$|\{\{/.test(on.value || '') ? '' : `Stacked on ${(on.value || '').trim().split(/[\s,]+/).filter(Boolean).join(' and ') || 'no device'}.`;
  if (attrOf(row, 'no-stack')) return 'Stays side by side on phones.';
  const own = px(attrOf(row, 'stack-at')?.value);
  const at = own ? { width: `${own}px`, from: 'set here' } : stackWidth(tags);
  const start = attrOf(row, 'fluid') ? 'Stacks where the columns don’t fit' : 'Stacks';
  const last = attrOf(row, 'stack-reverse') ? ' The last column is then on top.' : '';
  return at ? `${start} below ${at.width}, ${at.from}.${last}` : `${start} at the width the email sets.`;
}

/** Attributes in the order of `own`, that aren't there yet. */
const missing = (tag: SourceTag, own: Record<string, AttrSpec>) => Object.entries(own).filter(([n, a]) => !attrOf(tag, n) && useful(a, tag.attrs.map((x) => x.name)));

/** Every required prop it doesn't have, in one go; the cursor goes in the first. */
export function addRequired(src: string, tag: SourceTag, ctx: CompletionContext): CodeChange | null {
  const { required } = specsOf(tag, ctx);
  const names = [...required].filter((n) => !attrOf(tag, n));
  if (!names.length) return null;
  const change = addAttr(src, tag, names[0], '');
  const [first] = change.changes;
  const gap = /^\s+/.exec(first.text)![0];
  return { ...change, changes: [{ ...first, text: first.text + names.slice(1).map((n) => `${gap}${n}=""`).join('') }] };
}

/** Opens the list of what the tag takes. */
export function listAttrs(tag: SourceTag): CodeChange {
  const last = tag.attrs[tag.attrs.length - 1];
  const at = last ? last.to : tag.nameTo;
  return { changes: [{ start: at, end: at, text: ' ' }], select: [at + 1, at + 1], suggest: true };
}

function tagCard(src: string, tag: SourceTag, tags: SourceTag[], ctx: CompletionContext, link: LinkMaker): HelpCard | null {
  const open = tag.closing ? tag.mate : tag;
  const comp = ctx.components?.find((c) => c.name === tag.name);
  const spec = TAGS[tag.name];
  if (!open || (!comp && !spec)) return null;
  const { own, required } = specsOf(open, ctx);
  const about = comp ? comp.about || 'Component' : spec.doc;
  const head = [`<b>&lt;${tag.name}&gt;</b>&nbsp; ${escapeHtml(about)}`];
  if (tag.name === 'row') head.push(escapeHtml(rowFact(open, tags)));
  else if (spec?.writes && !comp) head.push(`Writes: ${escapeHtml(spec.writes)}.`);
  const parts = [head.filter(Boolean).map((l) => `<p>${l}</p>`).join('')];

  const rows: string[] = [];
  const set = open.attrs.filter((a) => own[a.name] || GLOBAL_ATTRS[a.name]);
  if (set.length) {
    const shown = set.slice(0, 8).map((a) => (a.value === undefined ? code(a.name) : `${code(a.name)} ${escapeHtml(short(a.value.replace(/\s+/g, ' '), 28)) || '<i>empty</i>'}`));
    rows.push(`<tr><td>Set&nbsp;</td><td>${shown.join(' &nbsp;·&nbsp; ')}</td></tr>`);
  }
  const free = missing(open, own).sort(([a], [b]) => Number(required.has(b)) - Number(required.has(a)));
  const shown = free.slice(0, SHOWN);
  shown.forEach(([name, a]) => {
    const add = link(`+&nbsp;${name}`, addAttr(src, open, name, a.kind === 'bool' ? undefined : ''), `Add ${name}`);
    const note = required.has(name) ? `<b>Required</b> · ${escapeHtml(a.doc)}` : escapeHtml(a.doc);
    rows.push(`<tr><td>${add}&nbsp;&nbsp;</td><td>${note}</td></tr>`);
  });
  if (rows.length) parts.push(`<table><tbody>${rows.join('')}</tbody></table>`);
  const more: string[] = [];
  const allRequired = [...required].filter((n) => !attrOf(open, n)).length > 1 ? addRequired(src, open, ctx) : null;
  if (allRequired) more.push(link('Add all required', allRequired, 'Add every prop it needs'));
  // A component's attributes are its props: with none left there is nothing more.
  if (!comp || free.length > shown.length) more.push(link(free.length > shown.length ? `${free.length - shown.length} more…` : 'Others…', listAttrs(open), 'List what this tag takes'));
  if (more.length) parts.push(`<p>${more.join(' &nbsp;·&nbsp; ')}</p>`);
  const holds = comp ? [...comp.areas.map((a) => (a ? `into="${a}"` : 'its content')), ...comp.lists.map((l) => (l.name ? `&lt;item into="${l.name}"&gt;` : '<item>'))] : [];
  if (holds.length) parts.push(`<p>Takes ${holds.map((h) => code(h.replace(/&lt;/g, '<').replace(/&gt;/g, '>'))).join(', ')} inside it.</p>`);
  if (spec?.note && !comp) parts.push(`<p>${escapeHtml(spec.note)}</p>`);
  return { start: tag.nameFrom, end: tag.nameTo, parts };
}

function attrCard(src: string, tag: SourceTag, attr: SourceAttr, tags: SourceTag[], ctx: CompletionContext, link: LinkMaker): HelpCard | null {
  const { own, required } = specsOf(tag, ctx);
  const comp = ctx.components?.some((c) => c.name === tag.name);
  const spec = own[attr.name] || (comp ? undefined : GLOBAL_ATTRS[attr.name]);
  if (!spec) return null;
  const head = `<p><b>${escapeHtml(attr.name)}</b>&nbsp; ${escapeHtml(spec.doc)}${required.has(attr.name) ? ' · required' : ''}</p>`;
  let fallback = spec.default;
  if (attr.name === 'stack-at' && tag.name !== 'body') {
    const email = stackWidth(tags);
    if (email) fallback = `${email.width}, ${email.from}`;
  }
  const parts = [head + (fallback ? `<p>Not set: ${escapeHtml(fallback)}</p>` : '')];
  const links: string[] = [];
  const values = new Set(spec.values || []);
  if (!spec.kind && (spec.units || spec.values)) (ctx.used?.(tag.name, attr.name) || []).slice(0, 4).forEach((v) => values.add(v));
  if (spec.kind === 'color') (ctx.colors || []).slice(0, 8).forEach((c) => values.add(c.value));
  values.forEach((v) => links.push(v === attr.value ? `<b>${escapeHtml(v)}</b>` : link(escapeHtml(v), setAttr(src, attr, v), `Set ${attr.name} to ${v}`)));
  if (!required.has(attr.name)) links.push(link(spec.kind === 'bool' ? 'Turn off' : 'Remove', removeAttr(src, attr), `Take ${attr.name} out`));
  if (links.length) parts.push(`<p>${links.join(' &nbsp;·&nbsp; ')}</p>`);
  if (spec.note) parts.push(`<p>${escapeHtml(spec.note)}</p>`);
  return { start: attr.from, end: attr.to, parts };
}

const TOKEN = /\{\{\s*([A-Za-z_][\w-]*)[^{}]*\}\}|\$!?\{([A-Za-z_][\w.]*)\}|\$!?([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)/g;

/** A value as a person reads it. */
function shownValue(v: unknown): string {
  if (Array.isArray(v)) return `a list of ${v.length}`;
  if (v === null) return 'nothing';
  if (typeof v === 'object') return `${Object.keys(v as object).slice(0, 5).map((k) => code(k)).join(', ')}`;
  return v === '' ? 'empty' : code(short(String(v), 120));
}

/** `$lead.city`, `${name}` or `{{prop}}` at `offset`. */
function variableCard(src: string, offset: number, ctx: CompletionContext): HelpCard | null {
  const from = src.lastIndexOf('\n', offset - 1) + 1;
  const lineEnd = src.indexOf('\n', offset);
  const line = src.slice(from, lineEnd < 0 ? src.length : lineEnd);
  for (const m of line.matchAll(TOKEN)) {
    const start = from + m.index!;
    const end = start + m[0].length;
    if (offset < start || offset > end) continue;
    const name = m[1] || m[2] || m[3];
    if (m[1]) {
      const typed = /:\s*([a-z]+)/.exec(m[0].split('|')[0])?.[1];
      const fallback = /\|([^}]*)\}\}/.exec(m[0])?.[1];
      return { start, end, parts: [`<p><b>${escapeHtml(name)}</b>&nbsp; ${typed ? `${escapeHtml(typed)} prop` : 'Prop'} of this component. ${fallback === undefined ? 'Required.' : `Not set: ${shownValue(fallback.trim())}`}</p>`] };
    }
    const found = ctx.testValue?.(name);
    if (!ctx.testValue) return null;
    return { start, end, parts: [`<p><b>$${escapeHtml(name)}</b>&nbsp; ${found ? `${shownValue(found.value)} in “${escapeHtml(found.from)}”` : 'No value in the test data.'}</p>`] };
  }
  return null;
}

/** What to say about `offset`, or null. */
export function helpAt(src: string, offset: number, ctx: CompletionContext, link: LinkMaker): HelpCard | null {
  const comment = src.lastIndexOf('<!--', offset);
  if (comment >= 0 && src.indexOf('-->', comment) >= offset) return null;
  const tags = sourceTags(src);
  const tag = tagAt(tags, offset);
  const variable = variableCard(src, offset, ctx);
  if (variable) return variable;
  if (!tag) return null;
  if (offset >= tag.nameFrom && offset <= tag.nameTo) return tagCard(src, tag, tags, ctx, link);
  const attr = tag.attrs.find((a) => offset >= a.from && offset <= a.to);
  if (!attr) return null;
  const inValue = attr.valueFrom !== undefined && offset >= attr.valueFrom && offset <= attr.valueTo!;
  if (inValue) {
    // Classes and CSS have hovers of their own.
    if (attr.name === 'class' || attr.name === 'style') return null;
    const spec = specsOf(tag, ctx).own[attr.name];
    if (spec?.kind === 'image' && attr.value && ctx.imageUrl) {
      const url = ctx.imageUrl(attr.value);
      return { start: attr.valueFrom!, end: attr.valueTo!, parts: url ? [] : [`<p>No picture called ${code(attr.value)} in this project.</p>`], ...(url ? { image: url } : {}) };
    }
  }
  return attrCard(src, tag, attr, tags, ctx, link);
}
