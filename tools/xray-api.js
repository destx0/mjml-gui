'use strict';

/**
 * Emails measured for agents: how an email is drawn in each inbox, as numbers
 * and an X-ray picture (src/xray/), on this computer only.
 *
 *   POST /mcp                MCP over Streamable HTTP, stateless (2026-07-28 and older clients)
 *   GET  /api/xray           what there is to ask
 *   POST /api/xray/<tool>    the same tools as plain JSON: { text, data, image? }
 *   /api/review…             reviews of a person and an agent together (tools/reviews/)
 *
 * The first call opens a hidden browser on this server's own /xray/ page. Calls
 * that come together each get a page of their own there, up to `PAGES`; it all
 * closes after a few idle minutes. An agent names files by path, so nobody
 * but this computer may ask: not a page of another site, not through the
 * Cloudflare Tunnel, not another host name.
 * Node built-ins only: part of the portable package.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isLocalRequest } = require('./mail-api.js');
const { openHidden } = require('./xray-browser.js');
const { createReviews, REVIEW_SPECS } = require('./reviews/index.js');
const { agentName } = require('./reviews/group.js');

const VERSIONS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
/** The first without a handshake: every request says its version. */
const STATELESS = '2026-07-28';
const MAX_BODY = 24 * 1024 * 1024;
const MAX_FILE = 8 * 1024 * 1024;
const MAX_IMAGES = 16 * 1024 * 1024;
const IDLE = 4 * 60 * 1000;
const KEEP = 40;
/** Pages that work side by side. Each can keep a processor busy and holds a few emails in memory. */
const PAGES = Math.max(1, Math.min(4, Math.floor((os.availableParallelism?.() ?? os.cpus().length) / 2)));
const MOST_CALLS = 16;
const MOST_FILES = 60;
/** What a batch answers in all, in characters: shared by its calls. */
const BATCH_TEXT = 60000;
/** Code longer than this is saved, not answered. */
const CODE_TEXT = 20000;

/* ---------- the tools ---------- */

const EMAIL = {
  path: { type: 'string', description: 'Absolute path of the email file: .html, .vm (Velocity) or .mah. Read again on every call, so edit and ask again.' },
  html: { type: 'string', description: 'The email itself, instead of a path (HTML, Velocity allowed).' },
  id: { type: 'string', description: 'An id from an earlier answer (such as "e3fa9c1"), instead of a path: that exact version of the email.' },
  data: { type: 'string', description: 'For Velocity: absolute path of a .json or .xml data file. Without it the values are made up.' },
  derived: { type: 'string', description: 'For Velocity: absolute path of a .vm file of #set lines to run before the template.' },
  case: { type: 'string', description: 'Which record of an .xml data file: its number from 1, or its label.' },
};
const CLIENTS = {
  clients: {
    type: 'array',
    items: { type: 'string' },
    description:
      'Inboxes: gmail, gmail.mac, gmail-app (Android), gmail-app.iphone, gmail-app-other, apple-mail, apple-mail.iphone, outlook-com (also new Outlook), outlook-com.mac, outlook-mac, yahoo, yahoo.mac, aol, aol.mac. On a wide screen, the email 1440 px wide: gmail.wide, outlook-com.wide, yahoo.wide, aol.wide. Or "all", "phones", "desktops", "widescreen" (those four), or a plain width such as "width:600".',
  },
  dark: { type: 'boolean', description: 'In dark mode, where the inbox’s dark mode is known.' },
};
const REF = 'Name a thing by its number (12), kind and words (button "Review plan"), words alone ("Review plan"), section (S4), or css:.class.';
const PICTURE = { picture: { type: 'boolean', description: 'false: only the text (fewer tokens). Default true.' } };
const ref = (description) => ({ type: ['string', 'number'], description });

const MEASURE = [
  {
    name: 'email_map',
    title: 'Map of an email',
    description: 'Start here. The email cut into sections (S1, S2…), with what is in each, the gaps between things, and warnings: clipped by Gmail, rounded corners that don’t show, images without alt text, things too wide for the screen. Default clients: gmail and gmail-app.iphone.',
    props: { ...EMAIL, ...CLIENTS },
  },
  {
    name: 'email_xray',
    title: 'X-ray of a section',
    description:
      'A picture and a data sheet of one section (or some items), in up to 3 clients side by side. For every text, button, image and coloured box: size and place, background colour, corner radius, font size, font colour, button colour, border, the distance to the left and right edge of the whole email (all padding around it added up), and the distance to the next thing with what makes it up (margins, padding, spacer rows) and the line in the code. Exact values are in the text: never read them off the picture.',
    props: {
      ...EMAIL,
      ...CLIENTS,
      section: { type: 'string', description: 'S1, S2… from email_map. A short email needs none.' },
      items: { type: 'array', items: { type: ['string', 'number'] }, description: `Only these things. ${REF}` },
      layers: { type: 'array', items: { type: 'string', enum: ['spacing', 'edges', 'sizes', 'fonts', 'colours', 'corners', 'structure', 'real'] }, description: 'Default: spacing, edges, sizes, fonts, colours, corners. "edges": from each thing to the left and right side of the whole email. "structure" adds the tables and divs, and what the edges are made of; "real" shows the email itself under the lines.' },
      ...PICTURE,
    },
  },
  {
    name: 'email_gap',
    title: 'Distance between two things',
    description: `The distance between two things in px, down or across, and every margin, padding, border, spacer or free height it is made of, with code lines: what to edit to change it. For a box and something in it: the distance to each side. ${REF}`,
    props: { ...EMAIL, ...CLIENTS, from: ref('The first thing.'), to: ref('The second thing.'), ...PICTURE },
    required: ['from', 'to'],
  },
  {
    name: 'email_inspect',
    title: 'One thing in full',
    description: `Everything about one thing, what the inbox changed of it, and its code. Give "properties" to ask for some only: each comes with the rule, style or attribute that sets it. ${REF}`,
    props: { ...EMAIL, ...CLIENTS, item: ref('The thing.'), properties: { type: 'array', items: { type: 'string' }, description: 'Groups (spacing, sizes, fonts, colours, borders) or names (corners, line-height, letter-spacing, any CSS property).' } },
    required: ['item'],
  },
  {
    name: 'email_find',
    title: 'Find things',
    description: 'Things by kind, words and conditions, or with odd: true the ones that differ from their likes (five buttons have corners 8, one has 0; gaps of 16 and one of 22). Default client: gmail.',
    props: {
      ...EMAIL,
      ...CLIENTS,
      kind: { type: 'string', enum: ['text', 'button', 'image', 'box', 'line'] },
      text: { type: 'string', description: 'Words in it.' },
      where: { type: 'array', items: { type: 'string' }, description: 'All must hold: "font-size < 14", "corners = 0", "color != #333333", "contrast < 4.5", "alt missing", "gap-below > 40", "edge-left != 24", "href contains example.com".' },
      section: { type: 'string', description: 'Only in this section.' },
      odd: { type: 'boolean', description: 'Only what stands out from the rest.' },
    },
  },
  {
    name: 'email_compare',
    title: 'Compare inboxes, or before and after',
    description: 'Only the differences. Between clients: the first named is the one the others are compared with (default: all of them with gmail). With "before": what an edit changed, moved, removed or added.',
    props: { ...EMAIL, ...CLIENTS, section: { type: 'string', description: 'Only this section.' }, before: { type: 'string', description: 'The id of an earlier version, from the first line of any answer about it.' } },
  },
  {
    name: 'email_check',
    title: 'Check rules',
    description: `Pass or fail for a list of rules, in every client unless told otherwise. Properties: corners, background, color, font-size, line-height, font-weight, font-family, width, height, left, right, padding, padding-top…, border, contrast, alt, href, gap-below, gap-right, edge-left, edge-right (from the thing to the side of the whole email: total side padding). ${REF} A rule about "button" holds for every button.`,
    props: {
      ...EMAIL,
      ...CLIENTS,
      rules: {
        type: 'array',
        description: 'Such as { "item": "button", "property": "corners", "equals": 8 } or { "gap": ["Your plan is ready", "button \\"Review plan\\""], "min": 16, "max": 24 }.',
        items: {
          type: 'object',
          properties: {
            item: ref('The thing or things.'),
            property: { type: 'string' },
            gap: { type: 'array', items: { type: ['string', 'number'] }, minItems: 2, maxItems: 2, description: 'Instead of item and property: the distance between two things.' },
            equals: { type: ['string', 'number'] },
            min: { type: 'number' },
            max: { type: 'number' },
            one_of: { type: 'array', items: { type: ['string', 'number'] } },
          },
        },
      },
    },
    required: ['rules'],
  },
];
/** What minify can do, in the order it is done (`TOOLS` in src/htmlTools/toolsInfo.ts), and what it does unasked. */
const STEPS = ['mso', 'brackets', 'velocity', 'links', 'chars', 'widows', 'inline', 'unused', 'names', 'markers', 'minify'];
const DEFAULT_STEPS = ['mso', 'brackets', 'velocity', 'links', 'chars', 'unused', 'markers', 'minify'];
const FILES = {
  path: EMAIL.path,
  html: EMAIL.html,
  id: EMAIL.id,
  paths: { type: 'array', items: { type: 'string' }, maxItems: MOST_FILES, description: 'Several emails, as absolute paths, instead of one.' },
};
const SAVING = {
  save_to: { type: 'string', description: 'Where to write it, absolute: a file, or a folder that exists (always a folder with "paths"; files keep their names).' },
  overwrite: { type: 'boolean', description: 'true: a file that is there already may be replaced. Without "save_to" that is the original itself. Default false.' },
};
const TOOLS = [
  ...MEASURE,
  {
    name: 'email_batch',
    title: 'Several at once',
    description: `Up to ${MOST_CALLS} of the measuring tools in one request, worked on side by side: X-rays of several sections, several emails, or one email with several test cases. Faster than one after the other. What the calls share (path, data, clients, picture…) goes beside "calls"; a call's own values win. One that fails doesn't stop the others.`,
    props: {
      calls: {
        type: 'array',
        minItems: 1,
        maxItems: MOST_CALLS,
        description: 'Such as [{ "tool": "email_xray", "section": "S1" }, { "tool": "email_xray", "section": "S2" }, { "tool": "email_map", "path": "/emails/other.vm" }]. Each takes what its tool takes.',
        items: { type: 'object', properties: { tool: { type: 'string', enum: MEASURE.map((t) => t.name) } }, required: ['tool'], additionalProperties: true },
      },
      ...EMAIL,
      ...CLIENTS,
      ...PICTURE,
    },
    required: ['calls'],
  },
  {
    name: 'email_minify',
    title: 'Minify',
    description: `An email made ready to send: small mistakes repaired, what nobody needs taken out, and indentation and line breaks removed. Takes one email, or up to ${MOST_FILES} with "paths", side by side. Says the size before and after each step. Without "save_to" or "overwrite" nothing is written: you get the sizes, and the code when it is short. A .mah email is compiled first and saved as .html.`,
    props: {
      ...FILES,
      steps: {
        type: 'array',
        items: { type: 'string', enum: STEPS },
        description: `Only these steps. Default: ${DEFAULT_STEPS.join(', ')}. mso: repair broken Outlook comments; brackets: remove a second > after a tag; velocity: repair small Velocity mistakes with one clear fix; links: encode spaces, line breaks and accents in addresses; chars: repair entities, curly quotes and dashes, special characters as entities; unused: CSS, classes and ids nothing uses; markers: comments that mark sections; minify: indentation and line breaks. Not done unless named: widows (no lone last word in headings), inline (CSS into style=""), names (shorter class names). For whitespace alone: ["minify"].`,
      },
      ...SAVING,
    },
    writes: true,
  },
  {
    name: 'email_format',
    title: 'Format',
    description: `The code laid out to read: one tag a line, indented. Only spaces and lines move, never where they would show; Velocity stays as it is, broken Outlook comments and a second > after a tag are repaired. For .html, .vm and .mah; one email, or up to ${MOST_FILES} with "paths", side by side. Without "save_to" or "overwrite" nothing is written: you get what would change, and the code when it is short.`,
    props: { ...FILES, ...SAVING },
    writes: true,
  },
  ...REVIEW_SPECS({ ...CLIENTS.clients, description: `${CLIENTS.clients.description} Default: gmail, gmail-app.iphone, apple-mail.iphone, outlook-com. Here "outlook" is real Classic Outlook: a picture, where this computer has one.` }),
];
const SPECS = TOOLS.map(({ name, title, description, props, required = [], writes = false }) => ({
  name,
  title,
  description,
  inputSchema: { type: 'object', properties: props, ...(required.length ? { required } : {}) },
  annotations: { title, readOnlyHint: !writes, ...(writes ? { destructiveHint: true } : {}), idempotentHint: true, openWorldHint: false },
}));

const INSTRUCTIONS = [
  'mahMail measures how an email is drawn in real inboxes, so you never have to judge distances, sizes or colours from a screenshot.',
  'Work like this: email_map (path of the file) → email_xray of one section → email_gap or email_inspect for one question → edit your file → email_compare with "before" set to the old id → email_check with the rules it has to meet.',
  'Numbers (#12) and sections (S4) mean the same thing in every client, for one version of the email. After an edit they can shift: names such as button "Review plan" are safer.',
  'Lengths are px of the email. Where a phone shrinks the email the answer says by how much. A text is measured with its line height; "letters N apart" is what the eye sees.',
  'More than one thing to ask? Send them together with email_batch, or as calls side by side: they run at the same time.',
  'The user has one review session with every agent. email_review_tasks adds a task to it or takes one back; email_review_read without "review" shows what is open and what nobody has picked up. When the user wants old problems gone, the history cleared, or to start over: email_review_clear, and never on your own.',
  'To go through emails with the user: email_review_create (give them its link) → email_review_read with "wait" → edit the files → email_review_update, until they approve. Use it when they want to look and decide themselves, or for many templates and test cases at once.',
  'email_minify makes an email ready to send and email_format makes its code readable. They write a file only with "save_to" or "overwrite"; every other tool only reads. Classic Outlook (Word) is not measured. The inboxes are close models, not the real apps.',
].join('\n');

/* ---------- reading what an agent names ---------- */

class Refused extends Error {}
const EMAIL_FILE = /\.(html?|vm|mah)$/i;
const PICTURES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', avif: 'image/avif' };
const extOf = (file) => path.extname(file).slice(1).toLowerCase();

/** A file of a kind an email is made of, and no other. */
function readText(file, kinds, what) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) throw new Refused(`"${what}" has to be an absolute path, such as ${process.platform === 'win32' ? 'C:\\emails\\welcome.html' : '/home/me/emails/welcome.html'}.`);
  let real;
  try {
    real = fs.realpathSync(file);
  } catch {
    throw new Refused(`There is no file ${file}.`);
  }
  if (!kinds.test(file) || !kinds.test(real)) throw new Refused(`"${what}" can't be a ${path.extname(real) || 'file without an ending'}: it takes ${String(kinds).replace(/^\/\\\.\(|\)\$\/i$/g, '').replace('html?', 'html|htm').split('|').map((k) => `.${k}`).join(', ')}.`);
  const stat = fs.statSync(real);
  if (!stat.isFile()) throw new Refused(`${file} is not a file.`);
  if (stat.size > MAX_FILE) throw new Refused(`${file} is over ${MAX_FILE / 1024 / 1024} MB.`);
  return fs.readFileSync(real, 'utf8').replace(/^\ufeff/, '');
}

/** A .mah project's own files: emails, components and stylesheets. */
function projectFiles(root) {
  const files = {};
  let bytes = 0;
  const visit = (dir, depth) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < 4) visit(full, depth + 1);
      } else if (entry.isFile() && /\.(mah|s?css)$/i.test(entry.name)) {
        bytes += fs.statSync(full).size;
        if (bytes > MAX_FILE || Object.keys(files).length > 600) return;
        files[path.relative(root, full).split(path.sep).join('/')] = fs.readFileSync(full, 'utf8');
      }
    }
  };
  visit(root, 0);
  return files;
}

/** The pictures the code names that are files beside it (`assets/a.png`, `cid:logo`), as data: addresses. */
function picturesOf(texts, dirs) {
  const refs = new Set();
  for (const text of texts) {
    for (const m of text.matchAll(/\s(?:src|background)\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) refs.add(m[1] ?? m[2]);
    for (const m of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) refs.add(m[1]);
  }
  const images = {};
  let bytes = 0;
  const places = dirs.flatMap((d) => [d, path.join(d, 'assets'), path.join(d, 'images')]);
  for (const name of refs) {
    if (/^(https?:|data:|blob:|\/\/|#)/i.test(name) || /[$#]\{?[a-z]/i.test(name)) continue;
    const cid = /^cid:/i.test(name);
    const bare = decodeSafe(name.replace(/^cid:/i, '').split(/[?#]/)[0]);
    const names = cid ? [bare, bare.split('@')[0]].flatMap((n) => [n, ...Object.keys(PICTURES).map((e) => `${n}.${e}`)]) : [bare];
    const file = (cid ? places : dirs).flatMap((d) => names.map((n) => path.resolve(d, n.replace(/^\/+/, '')))).find((f) => PICTURES[extOf(f)] && fs.existsSync(f) && PICTURES[extOf(fs.realpathSync(f))] && fs.statSync(f).isFile());
    if (!file) continue;
    bytes += fs.statSync(file).size;
    if (bytes > MAX_IMAGES) break;
    images[name] = `data:${PICTURES[extOf(file)]};base64,${fs.readFileSync(file).toString('base64')}`;
  }
  return images;
}
const decodeSafe = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** What the page needs to draw an email (`EmailInput` in src/xray/engine.ts). */
function readEmail(args) {
  const input = { kind: 'html', name: '', source: '' };
  if (typeof args.path === 'string' && args.path) {
    input.source = readText(args.path, EMAIL_FILE, 'path');
    const dir = path.dirname(path.resolve(args.path));
    const root = ['emails', 'components'].includes(path.basename(dir)) ? path.dirname(dir) : dir;
    const kind = extOf(args.path);
    input.name = path.basename(args.path);
    input.kind = kind === 'vm' || kind === 'mah' ? kind : 'html';
    if (kind === 'mah') {
      input.files = projectFiles(root);
      input.name = path.relative(root, path.resolve(args.path)).split(path.sep).join('/');
    }
    input.images = picturesOf(kind === 'mah' ? Object.values(input.files) : [input.source], [...new Set([dir, root])]);
  } else if (typeof args.html === 'string' && args.html.trim()) input.source = args.html;
  else throw new Refused('Say which email: "path" (an absolute path), "html" (the code) or "id" (from an earlier answer).');
  if (args.data) input.data = { name: path.basename(String(args.data)), text: readText(args.data, /\.(json|xml)$/i, 'data') };
  if (args.derived) input.derived = readText(args.derived, /\.(vm)$/i, 'derived');
  if (args.case !== undefined && args.case !== '') input.case = String(args.case);
  return input;
}

/* ---------- writing what an agent asks for ---------- */

/** Where an email goes, or why it can't. Nothing is written yet. `kinds`: the endings it may have. */
function targetOf(saveTo, name, overwrite, folder, kinds) {
  const ends = new RegExp(`\\.(${kinds.join('|')})$`, 'i');
  if (typeof saveTo !== 'string' || !path.isAbsolute(saveTo)) throw new Refused('"save_to" has to be an absolute path.');
  const isDir = fs.statSync(saveTo, { throwIfNoEntry: false })?.isDirectory() ?? false;
  if (folder && !isDir) throw new Refused(`With "paths", "save_to" has to be a folder that exists: ${saveTo} isn't.`);
  const file = isDir ? path.join(saveTo, kinds.includes('mah') ? name : (name || 'email.html').replace(/\.mah$/i, '.html')) : path.resolve(saveTo);
  if (!ends.test(file)) throw new Refused(`This has to be saved as ${kinds.map((k) => `.${k}`).join(', ')}, or in a folder that exists: not as ${path.basename(file)}.`);
  if (!fs.existsSync(path.dirname(file))) throw new Refused(`There is no folder ${path.dirname(file)}.`);
  if (!fs.lstatSync(file, { throwIfNoEntry: false })) return { file, fresh: true };
  if (!overwrite) throw new Refused(`${file} is there already: give another "save_to", or "overwrite": true to replace it.`);
  let real;
  try {
    real = fs.realpathSync(file);
  } catch {
    throw new Refused(`${file} points at a file that is gone.`);
  }
  if (!ends.test(real) || !fs.statSync(real).isFile()) throw new Refused(`${file} is not an email file.`);
  return { file: real, fresh: false };
}

/** Whole or not at all: a file that is replaced is never half written. */
function save({ file, fresh }, text) {
  if (fresh) return fs.writeFileSync(file, text, { flag: 'wx' });
  const beside = path.join(path.dirname(file), `.${path.basename(file)}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(beside, text, { flag: 'wx', mode: fs.statSync(file).mode });
    fs.renameSync(beside, file);
  } catch (err) {
    fs.rmSync(beside, { force: true });
    throw err;
  }
}
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

/* ---------- the server's side ---------- */

function sendJson(res, status, data, headers = {}) {
  const body = data === undefined ? '' : JSON.stringify(data);
  res.writeHead(status, { ...(body ? { 'Content-Type': 'application/json; charset=utf-8' } : {}), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Length': Buffer.byteLength(body), ...headers });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        req.destroy();
        reject(new Error('Too large'));
      } else chunks.push(c);
    });
    req.on('error', reject);
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Not JSON'));
      }
    });
  });
}

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
/** This computer, by its own name, and no page of another site. */
function allowed(req, isLocal) {
  if (!isLocal(req) || !LOCAL_HOST.test(String(req.headers.host || ''))) return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return LOCAL_HOST.test(new URL(origin).host);
  } catch {
    return false;
  }
}

function createXrayApi({ open = openHidden, isLocal = isLocalRequest, idle = IDLE, pages = PAGES, version = appVersion(), dataDir = process.env.MAHMAIL_DATA || path.join(__dirname, '..', 'data'), classic } = {}) {
  /** Every version of an email that was asked about, by its id. */
  const inputs = new Map();
  const newest = new Map();
  let browser = null;
  let timer = null;
  /** The pages, each with one call at a time (they share the picture it takes) and the emails it has drawn. */
  const slots = [];
  const waiting = [];

  const remember = (input) => {
    const id = `e${crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex').slice(0, 7)}`;
    inputs.delete(id);
    inputs.set(id, input);
    for (const old of [...inputs.keys()].slice(0, -KEEP)) inputs.delete(old);
    return id;
  };
  const inputOf = (id) => {
    const input = inputs.get(String(id));
    if (!input) throw new Refused(`No email "${id}" here any more: give its path again.`);
    return input;
  };

  async function hidden(base) {
    if (browser) {
      const b = await browser.catch(() => null);
      if (b && !b.isGone()) return b;
    }
    // Another call may have opened one while this one waited.
    if (!browser || (await browser.then((b) => b.isGone(), () => true))) browser = open(`${base}/xray/`);
    return browser;
  }
  async function pageOf(slot, base) {
    const b = await hidden(base);
    if (slot.page && slot.of === b) return slot.page;
    slot.known.clear();
    slot.page = null;
    const page = await b.page();
    if (!(await page.run('typeof globalThis.xray === "function"'))) {
      await page.close();
      throw new Error('The X-ray page is not in this build of mahMail: build it again (npm run build:app), or update.');
    }
    Object.assign(slot, { page, of: b });
    return page;
  }
  /** A page with nothing to do: one that has this email, else any, else a new one, else the first that is done. */
  function take(id) {
    const free = slots.filter((s) => !s.busy);
    let slot = free.find((s) => s.known.has(id)) ?? free[0];
    if (!slot && slots.length < pages) slots.push((slot = { page: null, of: null, known: new Set(), busy: false }));
    if (!slot) return new Promise((ok) => waiting.push(ok));
    slot.busy = true;
    return Promise.resolve(slot);
  }
  /** `work` with a page to itself. */
  async function onPage(id, base, work) {
    const slot = await take(id);
    clearTimeout(timer);
    try {
      return await work(await pageOf(slot, base), slot.known);
    } catch (err) {
      // A page that hangs is not asked again; the others go on.
      if (/didn't answer|stopped/.test(err.message)) {
        const { page } = slot;
        slot.page = null;
        void page?.close();
      }
      throw err;
    } finally {
      const next = waiting.shift();
      if (next) next(slot);
      else slot.busy = false;
      if (slots.every((s) => !s.busy)) rest();
    }
  }
  const script = (ask) => `xray(${JSON.stringify(ask).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`)})`;
  const rest = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void close(), idle);
    timer.unref();
  };
  const close = async () => {
    clearTimeout(timer);
    const b = browser;
    browser = null;
    if (b) await b.then((q) => q.close(), () => undefined);
  };

  const failed = (err) => {
    if (!(err instanceof Refused)) console.warn(`mahMail X-ray: ${err.message}`);
    return { error: err.message };
  };
  const told = (answer) => {
    if (answer.bug) console.warn(`mahMail X-ray: ${answer.bug}`);
    return answer.error;
  };

  /** One question to a hidden page about one email: what it answers, and its picture. */
  async function work(ask, input, beforeInput, base) {
    const { id } = ask;
    return onPage(id, base, async (page, known) => {
      let answer;
      for (let tries = 0; tries < 3; tries++) {
        answer = await page.run(script({ ...ask, ...(known.has(id) ? {} : { input }), ...(ask.before && !known.has(ask.before) ? { beforeInput } : {}) }));
        if (!answer.need) break;
        known.delete(answer.need);
      }
      if (answer.error) return { answer };
      if (input) known.add(id);
      if (ask.before) known.add(ask.before);
      const images = [];
      if (answer.picture) {
        const { width, height, part = height } = answer.picture;
        for (let y = 0; y < height; y += part) images.push(await page.shot(width, Math.min(part, height - y), y));
      }
      return { answer, image: images[0], images };
    });
  }
  const idOf = (input) => `e${crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex').slice(0, 15)}`;
  const reviews = createReviews({
    dir: path.join(path.resolve(dataDir), 'reviews'),
    pages,
    readEmail,
    readText,
    Refused,
    classic: () => classic?.() ?? null,
    async ask(tool, { input, before, args }, base) {
      const { answer, image, images } = await work({ tool, id: input ? idOf(input) : '', args, ...(before ? { before: idOf(before) } : {}) }, input, before, base);
      if (answer.error) throw new Refused(told(answer));
      return { data: answer.data, image, images };
    },
  });

  /** One measuring call: `{ text, data?, image? }`, or `{ error }` the agent can act on. */
  async function measure(tool, args, base) {
    try {
      const input = args.id ? inputOf(args.id) : readEmail(args);
      const id = args.id ? String(args.id) : remember(input);
      const beforeInput = args.before ? inputOf(args.before) : undefined;
      const ask = { tool: tool.replace(/^email_/, ''), id, args, ...(args.before ? { before: String(args.before) } : {}) };
      const { answer, image } = await work(ask, input, beforeInput, base);
      if (answer.error) return { error: told(answer) };
      let text = answer.text;
      if (args.path) {
        const was = newest.get(args.path);
        newest.delete(args.path);
        newest.set(args.path, id);
        if (newest.size > 200) newest.delete(newest.keys().next().value);
        if (was && was !== id && tool !== 'email_compare' && inputs.has(was)) text = text.replace('\n', `\n! The file changed since ${was}: email_compare with before "${was}" shows how.\n`);
      }
      return { id, text, data: answer.data, image };
    } catch (err) {
      return failed(err);
    }
  }

  /** Several measuring calls side by side: `{ results }`, in the order asked. */
  async function batch({ calls, ...shared }, base) {
    if (!Array.isArray(calls) || !calls.length) return { error: 'Give "calls": [{ "tool": "email_xray", "section": "S1" }, …].' };
    if (calls.length > MOST_CALLS) return { error: `At most ${MOST_CALLS} calls in one batch, not ${calls.length}.` };
    const room = Math.floor(BATCH_TEXT / calls.length);
    const results = await Promise.all(
      calls.map(async (c) => {
        const { tool, ...own } = c && typeof c === 'object' ? c : {};
        const name = MEASURE.find((t) => t.name === tool || t.name === `email_${tool}`)?.name;
        if (!name) return { tool: String(tool), error: `No tool "${tool}" in a batch. Tools: ${MEASURE.map((t) => t.name).join(', ')}.` };
        // Another email: the data that goes with the shared one is not its.
        const { path: _path, html: _html, id: _id, data: _data, derived: _derived, case: _case, ...rest } = shared;
        const a = await measure(name, own.path || own.html || own.id ? { ...rest, ...own } : { ...shared, ...own }, base);
        if (a.text?.length > room) a.text = `${a.text.slice(0, a.text.lastIndexOf('\n', room))}\n… cut here: ask for this one alone to read all of it.`;
        return { tool: name, asked: own, ...a };
      }),
    );
    return { results };
  }

  /** email_minify and email_format: the code of one email or many, written anew. */
  async function rewrite(tool, args, base) {
    const shrink = tool === 'email_minify';
    const many = args.paths !== undefined;
    try {
      const paths = many ? args.paths : [args.path];
      if (!Array.isArray(paths) || !paths.length) throw new Refused('"paths" has to be a list of absolute paths.');
      if (paths.length > MOST_FILES) throw new Refused(`At most ${MOST_FILES} emails at once, not ${paths.length}.`);
      const steps = args.steps === undefined ? DEFAULT_STEPS : [].concat(args.steps);
      const wrong = steps.find((s) => !STEPS.includes(s));
      if (!steps.length || wrong !== undefined) throw new Refused(`"steps" can be ${STEPS.join(', ')}${wrong === undefined ? '' : `, not "${wrong}"`}.`);
      const taken = new Set();
      const results = await Promise.all(
        paths.map(async (file) => {
          try {
            const input = !many && args.id ? inputOf(args.id) : readEmail({ path: file, html: many ? undefined : args.html });
            const over = args.overwrite === true;
            const to = args.save_to || (over && file);
            if (over && !to) throw new Refused('Say where to write it: "save_to".');
            const target = to ? targetOf(to, path.basename(input.name), over, many && !!args.save_to, !shrink && input.kind === 'mah' ? ['mah'] : ['html', 'htm', 'vm']) : null;
            if (target && taken.has(target.file)) throw new Refused(`Another of these emails is saved as ${target.file} too.`);
            if (target) taken.add(target.file);
            if (target && input.source.includes('\uFFFD')) throw new Refused('The file is not UTF-8, so some characters would be lost: save it as UTF-8 first.');
            const id = remember(input);
            const { images: _images, ...code } = input;
            const answer = await onPage(id, base, (page) => page.run(script({ tool: tool.replace('email_', ''), id, input: code, args: { steps } })));
            if (answer.error) return { path: file, error: told(answer) };
            const same = answer.html === input.source;
            if (target && !(same && !target.fresh && target.file === fs.realpathSync(file ?? target.file))) save(target, answer.html);
            return { path: file, id, same, ...answer, ...(target ? { saved: target.file } : {}) };
          } catch (err) {
            return { path: file, ...failed(err) };
          }
        }),
      );
      if (!many && results[0].error) return { error: results[0].error };
      const lines = results.flatMap((r) => {
        const name = r.path ?? 'The email';
        if (r.error) return [`${name}: NOT DONE: ${r.error}`];
        const less = r.before - r.after;
        return [
          `${name}: ${r.same ? `${shrink ? 'nothing to do' : 'already formatted'}, ${kb(r.after)}` : `${kb(r.before)} → ${kb(r.after)}${shrink && less > 0 ? ` (${((less / r.before) * 100).toFixed(1)}% smaller)` : ''}`}${r.saved ? ` · saved as ${r.saved}` : ''}`,
          ...(r.steps.length > 1 ? [`  ${r.steps.map((s) => `${s.id} ${!s.changed ? 'nothing' : `${s.before - s.after >= 0 ? '−' : '+'}${Math.abs(s.before - s.after)} B`}`).join(' · ')}`] : []),
          ...r.notes.map((n) => `  ! ${n}`),
        ];
      });
      const done = results.filter((r) => !r.error);
      if (many) lines.unshift(`${done.length} of ${results.length} done · ${kb(done.reduce((n, r) => n + r.before, 0))} → ${kb(done.reduce((n, r) => n + r.after, 0))}`, '');
      const [only] = results;
      let code;
      if (!args.save_to && args.overwrite !== true) {
        if (!many && only.html.length <= CODE_TEXT) code = only.html;
        else lines.push('', 'Nothing was written: give "save_to", or "overwrite": true to replace the original.');
      } else if (done.length) lines.push('', `To see that it looks the same: email_compare with the saved file as path and before "${done[0].id}"${many ? ' (the first one’s)' : ''}.`);
      return { text: lines.join('\n'), code, data: results.map(({ html: _html, ...r }) => r), failed: !done.length };
    } catch (err) {
      return failed(err);
    }
  }

  /** Any tool: MCP's `content`, and the same as plain JSON. */
  async function call(tool, args, base, gone, who) {
    if (Object.hasOwn(reviews.tools, tool)) {
      try {
        const json = await reviews.tools[tool]({ ...args, example: undefined, gone, who }, base);
        return { content: [{ type: 'text', text: JSON.stringify(json, null, 1) }], json };
      } catch (err) {
        return failed(err);
      }
    }
    if (tool === 'email_batch') {
      const { results, error } = await batch(args, base);
      if (error) return { error };
      const content = results.flatMap((r, i) => {
        const about = ['section', 'item', 'from', 'to', 'case', 'path'].filter((k) => r.asked?.[k] !== undefined).map((k) => `${k} ${r.asked[k]}`).join(', ');
        return [{ type: 'text', text: `=== ${i + 1} of ${results.length}: ${r.tool}${about ? ` (${about})` : ''} ===\n${r.error ? `NOT DONE: ${r.error}` : r.text}` }, ...pictureOf(r)];
      });
      return { content, isError: results.every((r) => r.error), json: { results: results.map((r) => (r.error ? { tool: r.tool, error: r.error } : { tool: r.tool, ...plain(r) })) } };
    }
    const a = tool === 'email_minify' || tool === 'email_format' ? await rewrite(tool, args, base) : await measure(tool, args, base);
    if (a.error) return { error: a.error };
    return { content: [{ type: 'text', text: a.text }, ...(a.code === undefined ? [] : [{ type: 'text', text: a.code }]), ...pictureOf(a)], isError: !!a.failed, json: plain(a) };
  }
  const pictureOf = (a) => (a.image ? [{ type: 'image', data: a.image.toString('base64'), mimeType: 'image/png' }] : []);
  const plain = (a) => ({ id: a.id, text: a.text, data: a.data, ...(a.code === undefined ? {} : { code: a.code }), ...(a.image ? { image: { type: 'image/png', base64: a.image.toString('base64') } } : {}) });

  const baseOf = (req) => {
    const at = req.socket.localAddress || '127.0.0.1';
    if (/^(::1|(::ffff:)?127\.0\.0\.1)$/.test(at)) return `http://localhost:${req.socket.localPort}`;
    return `http://${at.includes(':') && !at.startsWith('::ffff:') ? `[${at}]` : at.replace('::ffff:', '')}:${req.socket.localPort}`;
  };
  /** The program that asks, as it calls itself. */
  const whoIs = (req, params) => agentName(params?._meta?.['io.modelcontextprotocol/clientInfo']?.name) ?? agentName(req.headers['user-agent']);
  const info = { name: 'mahmail', title: 'mahMail email X-ray', version };

  async function rpc(m, req, gone) {
    const id = m.id;
    const fail = (status, code, message, data) => ({ status, body: { jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } } });
    if (!m || typeof m !== 'object' || Array.isArray(m) || m.jsonrpc !== '2.0') return fail(400, -32600, 'Invalid Request');
    // A notification, or an answer to something never asked.
    if (typeof m.method !== 'string' || id === undefined || id === null) return { status: 202 };
    const params = m.params && typeof m.params === 'object' ? m.params : {};
    const said = params._meta?.['io.modelcontextprotocol/protocolVersion'];
    const header = req.headers['mcp-protocol-version'];
    const modern = said !== undefined;
    if (modern) {
      if (header !== said) return fail(400, -32020, `Header mismatch: MCP-Protocol-Version '${header ?? ''}' does not match body value '${said}'`);
      if (!VERSIONS.includes(said)) return fail(400, -32022, 'Unsupported protocol version', { supported: VERSIONS, requested: said });
      const [method, name] = [req.headers['mcp-method'], req.headers['mcp-name']];
      if (method !== undefined && method !== m.method) return fail(400, -32020, `Header mismatch: Mcp-Method header value '${method}' does not match body value '${m.method}'`);
      if (name !== undefined && m.method === 'tools/call' && name !== params.name) return fail(400, -32020, `Header mismatch: Mcp-Name header value '${name}' does not match body value '${params.name}'`);
    } else if (header && !VERSIONS.includes(header)) return fail(400, -32022, 'Unsupported protocol version', { supported: VERSIONS, requested: header });
    const result = (r) => ({ status: 200, body: { jsonrpc: '2.0', id, result: modern ? { resultType: 'complete', ...r, _meta: { 'io.modelcontextprotocol/serverInfo': info } } : r } });
    const cached = { ttlMs: 300000, cacheScope: 'public' };
    switch (m.method) {
      case 'initialize': {
        const asked = params.protocolVersion;
        return result({ protocolVersion: VERSIONS.includes(asked) && asked !== STATELESS ? asked : VERSIONS[1], capabilities: { tools: {} }, serverInfo: info, instructions: INSTRUCTIONS });
      }
      case 'server/discover':
        return result({ supportedVersions: VERSIONS, capabilities: { tools: {} }, serverInfo: info, instructions: INSTRUCTIONS, ...cached });
      case 'ping':
        return result({});
      case 'tools/list':
        return result({ tools: SPECS, ...(modern ? cached : {}) });
      case 'tools/call': {
        const tool = TOOLS.find((t) => t.name === params.name);
        if (!tool) return fail(modern ? 400 : 200, -32602, `Unknown tool: ${params.name}`);
        const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        const a = await call(tool.name, args, baseOf(req), gone, whoIs(req, params));
        if (a.error) return result({ content: [{ type: 'text', text: a.error }], isError: true });
        return result({ content: a.content, ...(a.isError ? { isError: true } : {}) });
      }
      default:
        return fail(modern ? 404 : 200, -32601, `Method not found: ${m.method}`);
    }
  }

  function handle(req, res) {
    const at = (req.url || '').split(/[?#]/)[0].replace(/\/$/, '');
    const mcp = at === '/mcp';
    const review = at === '/api/review' || at.startsWith('/api/review/');
    if (!mcp && !review && at !== '/api/xray' && !at.startsWith('/api/xray/')) return false;
    if (!allowed(req, isLocal)) {
      sendJson(res, 403, { error: 'Only for this computer: use http://localhost, not the public address.' });
      return true;
    }
    const isJson = /^application\/json\b/i.test(String(req.headers['content-type'] || ''));
    if (review && (req.method === 'GET' || (req.method === 'POST' && isJson))) {
      reviews.handle(req, res, { url: new URL(req.url, 'http://localhost'), base: baseOf(req), sendJson, readJson }).catch((err) => {
        if (!(err instanceof Refused)) console.warn(`mahMail review: ${err.stack}`);
        if (!res.headersSent && !res.destroyed) sendJson(res, err instanceof Refused ? 422 : 500, { error: err.message });
      });
      return true;
    }
    if (!mcp && at === '/api/xray' && req.method === 'GET') {
      sendJson(res, 200, { about: INSTRUCTIONS, mcp: '/mcp', use: 'POST /api/xray/<tool> with a JSON body', tools: SPECS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      return true;
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'POST only' }, { Allow: 'POST' });
      return true;
    }
    // A form of another site can't send this type without asking first, which is never allowed.
    if (!isJson) {
      sendJson(res, 415, { error: 'Send JSON (Content-Type: application/json).' });
      return true;
    }
    const name = at.slice('/api/xray/'.length);
    readJson(req)
      .then(async (body) => {
        if (mcp) {
          const { status, body: answer } = await rpc(body, req, () => res.destroyed);
          return sendJson(res, status, answer);
        }
        const tool = TOOLS.find((t) => t.name === name || t.name === `email_${name}`);
        if (!tool) return sendJson(res, 404, { error: `No tool "${name}". Tools: ${TOOLS.map((t) => t.name).join(', ')}.` });
        const a = await call(tool.name, body && typeof body === 'object' ? body : {}, baseOf(req), () => res.destroyed, whoIs(req));
        if (a.error) return sendJson(res, 422, { error: a.error });
        return sendJson(res, 200, a.json);
      })
      .catch((err) => {
        if (res.headersSent || res.destroyed) return;
        sendJson(res, 400, mcp ? { jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } } : { error: err.message });
      });
    return true;
  }
  return Object.assign(handle, { shutdown: close, reviews });
}

function appVersion() {
  try {
    return require('../package.json').version;
  } catch {
    return '0.0.0';
  }
}

module.exports = { createXrayApi, readEmail, TOOLS: SPECS, INSTRUCTIONS };
