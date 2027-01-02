/**
 * Emails being X-rayed: prepared (Velocity filled in, .mah compiled, every tag
 * marked with its place in the code), drawn per client in hidden frames, and
 * numbered so that `#12` is the same thing in every client.
 */
import { darkMetaTags, parseDarkCss } from '../darkMode';
import { CLIENT_VARIANTS, type ClientVariant, WIDESCREEN, variantById } from '../clientPreview/clients';
import { drawEmail, missingLabel, settleImages } from '../clientPreview/draw';
import { type Models, loadModels } from '../clientPreview/models';
import { EL_PATH_ATTR, type SourceIndex, recordFor, tagSourceForPreview } from '../htmlTools/devtools/sourceTag';
import { velocityProblems } from '../codeEditor/vmBlocks';
import { resolveAssets, standInImages } from '../library/context';
import { VELOCITY_SYNTAX_RE, scaffoldData, velocity } from '../templating/velocity';
import { parseDataXml, renderCase } from '../testData/dataSet';
import { type Reader, insides, reader, readItems, tagName } from './facts';
import { sectionsOf } from './sections';
import type { Item, Section, View } from './types';

export interface EmailInput {
  kind: 'html' | 'vm' | 'mah';
  /** File name, or '' for HTML given as text. */
  name: string;
  source: string;
  /** A .mah project's files, by path. */
  files?: Record<string, string>;
  /** Pictures the email names (`cid:logo`, `assets/a.png`) as data: addresses. */
  images?: Record<string, string>;
  /** The file is in this encoding, not UTF-8. */
  charset?: string;
  data?: { name: string; text: string };
  /** `derived.vm`: #set lines that run before the template. */
  derived?: string;
  /** Which record of an XML file: its number from 1, or its label. */
  case?: string;
  /** Values that win over the data's, or over the made-up ones. */
  values?: Record<string, unknown>;
}

/** Something the agent can put right itself. */
export class AskError extends Error {}

export interface Email {
  id: string;
  input: EmailInput;
  /** As it would be sent: Gmail's clip counts its bytes. */
  html: string;
  /** Puts every element's place in the code into it, once a client has measured it. */
  mark: (html: string, limit?: number) => string;
  index: SourceIndex;
  /** The code the line numbers are in. */
  linesOf: string;
  notes: string[];
  numbers: Map<string, number>;
  sections: Section[];
  views: Map<string, Promise<Drawn>>;
  /** Made for its pictures (`blob:`): they stay in memory until `dispose`. */
  blobs: string[];
}

export interface Drawn extends View {
  reader: Reader;
}

const PLAIN = 'width:';
/** Velocity that came out as it is written. */
export const LEFT_OVER = /\$!?\{?[A-Za-z_][\w.]*(?:\([^)]*\))?\}?|#(?:if|else|end|foreach|set)\b/;
/** Classic Outlook draws with Word: its model is left out here. */
export const CLIENTS: readonly ClientVariant[] = CLIENT_VARIANTS.filter((v) => v.id !== 'outlook');
export const DEFAULT_CLIENTS = ['gmail', 'gmail-app.iphone'];
/** Gmail on the web leaves emails light: asked for dark without an inbox, these are measured. */
const DARK_CLIENTS = ['gmail-app.iphone', 'apple-mail.iphone'];

export function clientIds(asked: unknown, fallback: string[] = DEFAULT_CLIENTS, dark = false): string[] {
  const list = (Array.isArray(asked) ? asked : typeof asked === 'string' ? asked.split(',') : []).map((s) => String(s).trim()).filter(Boolean);
  if (!list.length) {
    if (!dark) return fallback;
    const known = fallback.filter((id) => variantById(id)?.dark);
    return known.length && fallback !== DEFAULT_CLIENTS ? known : DARK_CLIENTS;
  }
  const out = list.flatMap((id) => {
    if (id === 'all') return CLIENTS.map((c) => c.id);
    if (id === 'phones') return CLIENTS.filter((c) => c.device === 'phone').map((c) => c.id);
    if (id === 'desktops') return CLIENTS.filter((c) => c.device === 'desktop').map((c) => c.id);
    if (id === 'widescreen') return CLIENTS.filter((c) => c.width === WIDESCREEN).map((c) => c.id);
    const w = /^(?:width:)?(\d+)(?:px)?$/.exec(id);
    if (w) {
      if (+w[1] < 200 || +w[1] > 2000) throw new AskError(`A width goes from 200 to 2000, not ${w[1]}.`);
      return [`${PLAIN}${+w[1]}`];
    }
    if (id === 'outlook') throw new AskError('Classic Outlook is not X-rayed. For new Outlook and Outlook.com use "outlook-com".');
    if (!CLIENTS.some((c) => c.id === id)) throw new AskError(`No client "${id}". Clients: ${CLIENTS.map((c) => c.id).join(', ')}; or "all", "phones", "desktops", "widescreen", "width:600".`);
    return [id];
  });
  return [...new Set(out)];
}

/* ---------- preparing ---------- */

/** The email's HTML, Velocity and all: a .mah file is compiled. */
export async function htmlOf(input: EmailInput, notes: string[]): Promise<string> {
  if (input.kind !== 'mah') return input.source;
  const files = input.files ?? {};
  const { compileMah } = await import('../mah/compile');
  const res = compileMah(input.name, { readFile: (p) => files[p.replace(/^\.?\/+/, '')] });
  const errors = res.diagnostics.filter((d) => d.level === 'error');
  if (!res.html) throw new AskError(`${input.name} doesn't compile: ${errors.map((d) => `${d.line ? `line ${d.line}: ` : ''}${d.message}`).join('; ')}`);
  // A warning is often something left out of the email, such as content its component has no place for.
  [...errors, ...res.diagnostics.filter((d) => d.level === 'warning')].slice(0, 8).forEach((d) => notes.push(`${d.file || input.name}${d.line ? `:${d.line}` : ''}: ${d.message}`));
  return darkMetaTags(res.html, parseDarkCss(input.source));
}

export type Filled = Pick<Email, 'html' | 'mark' | 'index' | 'notes'>;

/**
 * The email as it is sent, its values filled in, every tag marked with its
 * place in `code` (what `htmlOf` gives). `made`: pictures already given an
 * address, for one that is drawn again and again.
 */
export function fillIn(code: string, input: EmailInput, notes: string[], blobs: string[], made?: Map<string, string>): Filled {
  const { taggedHtml, index } = tagSourceForPreview(code);
  let html = taggedHtml;
  const broken = VELOCITY_SYNTAX_RE.test(code) ? velocityProblems(code) : [];
  broken.slice(0, 5).forEach((d) => notes.push(`Velocity, line ${code.slice(0, d.start).split('\n').length}: ${d.message}. What is drawn can't be relied on.`));
  if (VELOCITY_SYNTAX_RE.test(code)) html = fill(html, code, input, notes);
  for (const [ref, url] of Object.entries(input.images ?? {})) for (const q of ['"', "'"]) html = html.split(`${q}${ref}${q}`).join(`${q}${url}${q}`);
  for (const [ref, url] of Object.entries(input.images ?? {})) html = html.split(`url(${ref})`).join(`url(${url})`);
  html = lightImages(standInImages(resolveAssets(html)), code, blobs, made);
  if (!/<html[\s>]/i.test(html)) html = `<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`;
  return { ...unmark(html), index, notes };
}

export async function prepare(id: string, input: EmailInput): Promise<Email> {
  const notes: string[] = [];
  if (input.charset) notes.push(`The file is not UTF-8: read as ${input.charset}.`);
  const blobs: string[] = [];
  const filled = fillIn(await htmlOf(input, notes), input, notes, blobs);
  const linesOf = input.kind === 'mah' ? 'the HTML compiled from it' : input.name || 'the HTML';
  const email: Email = { id, input, ...filled, linesOf, numbers: new Map(), sections: [], views: new Map(), blobs };
  try {
    await number(email);
  } catch (err) {
    dispose(email);
    throw err;
  }
  return email;
}

/** `html` without its marks, and what puts them back. */
export function unmark(html: string): Pick<Email, 'html' | 'mark'> {
  // A clip counts UTF-8 bytes: `byte` is where the mark is in those.
  const marks: { at: number; byte: number; text: string }[] = [];
  const bytes = new TextEncoder();
  let shift = 0;
  let [seen, byte] = [0, 0];
  const clean = html.replace(new RegExp(` ${EL_PATH_ATTR}="s\\d+"`, 'g'), (text, at: number) => {
    byte += bytes.encode(html.slice(seen, at)).length;
    seen = at + text.length;
    marks.push({ at: at - shift, byte, text });
    shift += text.length;
    return '';
  });
  const mark = (text: string, limit = Infinity) => {
    const out: string[] = [];
    let from = 0;
    for (const m of marks) {
      // Inside the tag a clip cut through: nothing to name.
      if (m.byte >= limit || m.at > text.length) break;
      out.push(text.slice(from, m.at), m.text);
      from = m.at;
    }
    return out.join('') + text.slice(from);
  };
  return { html: clean, mark };
}

/** Pictures put in here (files, stand-ins) by a short address: their bytes are not the email's. */
function lightImages(html: string, code: string, blobs: string[], made = new Map<string, string>()): string {
  return html.replace(/data:image\/([a-z+]+)(;base64|;[a-z=-]+)?,[^"'\s)]+/gi, (url, type: string, how = '') => {
    if (code.includes(url.slice(0, 120))) return url;
    let at = made.get(url);
    if (!at) {
      const body = url.slice(url.indexOf(',') + 1);
      try {
        const bytes = how === ';base64' ? Uint8Array.from(atob(body), (c) => c.charCodeAt(0)) : decodeURIComponent(body);
        at = URL.createObjectURL(new Blob([bytes], { type: `image/${type}` }));
        blobs.push(at);
      } catch {
        at = url;
      }
      made.set(url, at);
    }
    return at;
  });
}

function fill(html: string, code: string, input: EmailInput, notes: string[]): string {
  try {
    let values: Record<string, unknown>;
    if (input.data && /\.xml$/i.test(input.data.name)) {
      const set = parseDataXml(input.data.text, input.data.name);
      const at = !input.case ? 0 : /^\d+$/.test(input.case) && +input.case <= set.cases.length ? +input.case - 1 : set.cases.findIndex((c) => c.label === input.case);
      if (!set.cases[at]) throw new AskError(`No case "${input.case}" in ${input.data.name}: it has ${set.cases.length} (1 is "${set.cases[0]?.label}").`);
      values = set.cases[at].values;
      if (set.cases.length > 1) notes.push(`Data: case ${at + 1} of ${set.cases.length} ("${set.cases[at].label}"); pick another with "case".`);
    } else if (input.data) {
      values = JSON.parse(input.data.text);
      if (!values || typeof values !== 'object' || Array.isArray(values)) throw new AskError(`${input.data.name} has to be an object of values: { "name": "Ann" }.`);
    }
    else {
      values = scaffoldData(velocity.variables(code));
      notes.push('No data was given: the Velocity values are made up. Pass "data" (.json or .xml) for real ones.');
    }
    // null: there is no such value in this case.
    const own = Object.fromEntries(Object.entries({ ...values, ...input.values }).filter(([k, v]) => v !== null || input.values?.[k] !== null));
    return renderCase(html, { label: '', title: '', values: own }, input.derived ?? '');
  } catch (err) {
    if (err instanceof AskError) throw err;
    throw new AskError(`The Velocity code or its data doesn't run: ${String(err instanceof Error ? err.message : err).split('\n')[0].slice(0, 300)}`);
  }
}

/* ---------- drawing ---------- */

let models: Promise<Models> | null = null;

const host = () => {
  const el = document.createElement('div');
  el.className = 'xray-host';
  document.body.append(el);
  return el;
};

const viewKey = (client: string, dark: boolean) => (dark ? `${client}|dark` : client);

export function draw(email: Email, client: string, dark = false): Promise<Drawn> {
  const key = viewKey(client, dark);
  let job = email.views.get(key);
  if (!job) {
    job = drawNow(email, client, dark).then((view) => {
      if (email.numbers.size) give(email, view);
      return view;
    });
    email.views.set(key, job);
    job.catch(() => email.views.delete(key));
  }
  return job;
}

async function drawNow(email: Email, client: string, dark: boolean): Promise<Drawn> {
  const at = host();
  const notes: string[] = [];
  let light = dark;
  let frame: HTMLIFrameElement;
  let label: string;
  let width: number;
  let clip: View['clip'];
  if (client.startsWith(PLAIN)) {
    width = Number(client.slice(PLAIN.length));
    label = `As written, ${width}px`;
    frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.style.width = `${width}px`;
    frame.style.height = '900px';
    const loaded = new Promise((ok) => frame.addEventListener('load', ok, { once: true }));
    frame.srcdoc = email.mark(email.html);
    at.append(frame);
    await loaded;
    const missing = await settleImages(frame.contentDocument!, performance.now() + 8000);
    if (missing.length) notes.push(...missing.slice(0, 5).map((src) => `Image didn't load: ${src.slice(0, 120)}`));
  } else {
    const variant = variantById(client)!;
    ({ width } = variant);
    label = `${variant.name}${dark && variant.dark ? (variant.simulated ? ', dark (simulated)' : ', dark') : ''}`;
    light = dark && !variant.dark;
    const drawn = await drawEmail(await (models ??= loadModels()), at, email.html, variant, dark, undefined, { mark: email.mark });
    if (!drawn.frame || drawn.findings.ready === 'error') {
      at.remove();
      throw new Error(`${variant.name} didn't draw: ${drawn.findings.error}`);
    }
    frame = drawn.frame;
    clip = drawn.findings.clip;
    drawn.findings.diagnostics.filter((d) => d.severity !== 'info' || d.code === 'email/size').slice(0, 6).forEach((d) => notes.push(d.message));
    if (drawn.findings.removed.length) notes.push(`Removed or changed by the client: ${drawn.findings.removed.map((x) => `${x.what} ×${x.count}`).join(', ')}`);
    drawn.findings.missing.filter((m) => m.kind === 'image' || m.kind === 'author-font').slice(0, 5).forEach((m) => notes.push(missingLabel(m).slice(0, 160)));
  }
  const doc = frame.contentDocument!;
  await doc.fonts.ready;
  const tall = Math.ceil(Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0));
  frame.style.height = `${tall}px`;
  const rd = reader(doc, (el) => recordFor(email.index, el.getAttribute(EL_PATH_ATTR))?.line ?? null, true);
  const { items, page, height, cut } = readItems(rd);
  cut.slice(0, 5).forEach((c) => notes.push(`Cut off by ${tagName(rd, c.by)}, which is too small and hides what is over its edge: "${c.text.slice(0, 60)}"`));
  if (cut.length > 5) notes.push(`and ${cut.length - 5} more texts cut off`);
  const small = Math.round(rd.scale * 1000) / 1000;
  return { client, label, width, height: Math.round(height), scale: small, page, items, doc, frame, notes, clip, reader: rd, ...(light ? { light } : {}) };
}

/**
 * Numbers for everything, in reading order: as the email is written on a
 * desktop, with what only a phone shows put where the phone shows it.
 */
async function number(email: Email): Promise<void> {
  const [wide, narrow] = await Promise.all([draw(email, `${PLAIN}820`), draw(email, `${PLAIN}375`)]);
  const keys = wide.items.map((i) => i.key);
  let at = -1;
  for (const i of narrow.items) {
    const known = keys.indexOf(i.key);
    if (known >= 0) at = known;
    else keys.splice(++at, 0, i.key);
  }
  keys.forEach((k, i) => email.numbers.set(k, i + 1));
  [wide, narrow].forEach((v) => give(email, v));
  if (VELOCITY_SYNTAX_RE.test(email.index.source)) {
    const left = [...new Set([...wide.items, ...narrow.items].flatMap((i) => i.runs.flatMap((q) => LEFT_OVER.exec(q.text)?.[0] ?? [])))];
    if (left.length) email.notes.push(`Velocity code shows in the email: ${left.slice(0, 6).join(', ')}${left.length > 6 ? ` and ${left.length - 6} more` : ''}. ${left.some((c) => c.startsWith('$')) ? 'The data has no value for it.' : ''}`.trim());
  }
  email.sections = sectionsOf(wide.items.length ? wide : narrow);
  const shown = new Set(email.sections.flatMap((s) => s.items));
  for (let n = 1; n <= keys.length; n++) {
    if (shown.has(n) || !email.sections.length) continue;
    const s = email.sections.find((q) => q.items.includes(n - 1)) ?? email.sections[0];
    s.items.splice(s.items.indexOf(n - 1) + 1, 0, n);
  }
}

/** The view's things get their numbers; one no width showed gets the next free one. */
function give(email: Email, view: View): void {
  for (const it of view.items) {
    let n = email.numbers.get(it.key);
    if (!n) {
      n = email.numbers.size + 1;
      email.numbers.set(it.key, n);
      const before = view.items[view.items.indexOf(it) - 1]?.n;
      (email.sections.find((s) => s.items.includes(before)) ?? email.sections[email.sections.length - 1])?.items.push(n);
    }
    it.n = n;
  }
  for (const it of view.items) {
    if (it.kind !== 'image') continue;
    const raw = recordFor(email.index, it.el.getAttribute(EL_PATH_ATTR))?.attrs.src?.rawValue ?? '';
    const drawn = it.el.getAttribute('data-email-client-missing') || it.el.getAttribute('src') || '';
    // Filled in by Velocity: as it came out, unless it is an address made here.
    it.src = raw && (!VELOCITY_SYNTAX_RE.test(raw) || /^blob:/.test(drawn)) ? raw : drawn;
    it.file = email.input.images?.[it.src];
  }
  // A picture without alt text goes by the name the code gives it, not by the address it was drawn from.
  for (const it of view.items) {
    if (it.kind !== 'image' || it.name !== 'image') continue;
    const src = recordFor(email.index, it.el.getAttribute(EL_PATH_ATTR))?.attrs.src?.rawValue ?? '';
    if (src && !/^data:/i.test(src)) it.name = src.split(/[?#]/)[0].replace(/^cid:/i, '').split('/').pop()!.slice(0, 60) || 'image';
  }
  nameBoxes(view.items);
}

function nameBoxes(items: Item[]) {
  const inside = insides(items);
  for (const it of items) {
    if (it.kind !== 'box' && it.kind !== 'line') continue;
    const held = inside.get(it.el)!.filter((i) => i !== it && i.kind !== 'box' && i.kind !== 'line');
    const first = held.find((i) => i.kind !== 'image' && /\p{L}{2}/u.test(i.name)) ?? held[0];
    it.name = first ? `around "${first.name.slice(0, 28)}"` : '';
  }
}

export function dispose(email: Email): void {
  const views = [...email.views.values()].map((v) => v.then((d) => d.frame.closest('.xray-host')?.remove(), () => undefined));
  email.views.clear();
  // One still being drawn needs its pictures.
  const blobs = email.blobs.splice(0);
  if (blobs.length) void Promise.all(views).then(() => blobs.forEach((url) => URL.revokeObjectURL(url)));
}
