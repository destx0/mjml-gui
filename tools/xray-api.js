'use strict';

/**
 * Emails measured for agents: how an email is drawn in each inbox, as numbers
 * and an X-ray picture (src/xray/), on this computer only.
 *
 *   POST /mcp                MCP over Streamable HTTP, stateless (2026-07-28 and older clients)
 *   GET  /api/xray           what there is to ask
 *   POST /api/xray/<tool>    the same tools as plain JSON: { text, data, image? }
 *
 * The first call opens a hidden browser on this server's own /xray/ page; it
 * closes after a few idle minutes. An agent names files by path, so nobody
 * but this computer may ask: not a page of another site, not through the
 * Cloudflare Tunnel, not another host name.
 * Node built-ins only: part of the portable package.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { isLocalRequest } = require('./mail-api.js');
const { openHidden } = require('./xray-browser.js');

const VERSIONS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
/** The first without a handshake: every request says its version. */
const STATELESS = '2026-07-28';
const MAX_BODY = 24 * 1024 * 1024;
const MAX_FILE = 8 * 1024 * 1024;
const MAX_IMAGES = 16 * 1024 * 1024;
const IDLE = 4 * 60 * 1000;
const KEEP = 40;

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

const TOOLS = [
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
      'A picture and a data sheet of one section (or some items), in up to 3 clients side by side. For every text, button, image and coloured box: size and place, background colour, corner radius, font size, font colour, button colour, border, and the distance to the next thing with what makes it up (margins, padding, spacer rows) and the line in the code. Exact values are in the text: never read them off the picture.',
    props: {
      ...EMAIL,
      ...CLIENTS,
      section: { type: 'string', description: 'S1, S2… from email_map. A short email needs none.' },
      items: { type: 'array', items: { type: ['string', 'number'] }, description: `Only these things. ${REF}` },
      layers: { type: 'array', items: { type: 'string', enum: ['spacing', 'sizes', 'fonts', 'colours', 'corners', 'structure', 'real'] }, description: 'Default: spacing, sizes, fonts, colours, corners. "structure" adds the tables and divs, "real" shows the email itself under the lines.' },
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
      where: { type: 'array', items: { type: 'string' }, description: 'All must hold: "font-size < 14", "corners = 0", "color != #333333", "contrast < 4.5", "alt missing", "gap-below > 40", "href contains example.com".' },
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
    description: `Pass or fail for a list of rules, in every client unless told otherwise. Properties: corners, background, color, font-size, line-height, font-weight, font-family, width, height, left, right, padding, padding-top…, border, contrast, alt, href, gap-below, gap-right. ${REF} A rule about "button" holds for every button.`,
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
const SPECS = TOOLS.map(({ name, title, description, props, required = [] }) => ({
  name,
  title,
  description,
  inputSchema: { type: 'object', properties: props, ...(required.length ? { required } : {}) },
  annotations: { title, readOnlyHint: true, idempotentHint: true, openWorldHint: false },
}));

const INSTRUCTIONS = [
  'mahMail measures how an email is drawn in real inboxes, so you never have to judge distances, sizes or colours from a screenshot.',
  'Work like this: email_map (path of the file) → email_xray of one section → email_gap or email_inspect for one question → edit your file → email_compare with "before" set to the old id → email_check with the rules it has to meet.',
  'Numbers (#12) and sections (S4) mean the same thing in every client, for one version of the email. After an edit they can shift: names such as button "Review plan" are safer.',
  'Lengths are px of the email. Where a phone shrinks the email the answer says by how much. A text is measured with its line height; "letters N apart" is what the eye sees.',
  'It only reads: it never changes your files. Classic Outlook (Word) is not measured. The inboxes are close models, not the real apps.',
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

function createXrayApi({ open = openHidden, isLocal = isLocalRequest, idle = IDLE, version = appVersion() } = {}) {
  /** Every version of an email that was asked about, by its id. */
  const inputs = new Map();
  const newest = new Map();
  let browser = null;
  let known = new Set();
  let timer = null;
  let line = Promise.resolve();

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

  async function page(base) {
    if (browser) {
      const b = await browser.catch(() => null);
      if (b && !b.isGone()) return b;
    }
    known = new Set();
    browser = open(`${base}/xray/`);
    const b = await browser;
    if (!(await b.run('typeof globalThis.xray === "function"'))) {
      await b.close();
      browser = null;
      throw new Error('The X-ray page is not in this build of mahMail: build it again (npm run build:app), or update.');
    }
    return b;
  }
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

  /** One call: `{ text, data?, image? }`, or `{ error }` the agent can act on. */
  async function call(tool, args, base) {
    try {
      const input = args.id ? inputOf(args.id) : readEmail(args);
      const id = args.id ? String(args.id) : remember(input);
      const beforeInput = args.before ? inputOf(args.before) : undefined;
      const b = await page(base);
      const ask = { tool: tool.replace(/^email_/, ''), id, args, ...(args.before ? { before: String(args.before) } : {}) };
      let answer;
      for (let tries = 0; tries < 3; tries++) {
        const full = { ...ask, ...(known.has(id) ? {} : { input }), ...(args.before && !known.has(ask.before) ? { beforeInput } : {}) };
        answer = await b.run(`xray(${JSON.stringify(full).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`)})`);
        if (!answer.need) break;
        known.delete(answer.need);
      }
      if (answer.error) {
        if (answer.bug) console.warn(`mahMail X-ray: ${answer.bug}`);
        return { error: answer.error };
      }
      known.add(id);
      if (ask.before) known.add(ask.before);
      let text = answer.text;
      if (args.path) {
        const was = newest.get(args.path);
        newest.delete(args.path);
        newest.set(args.path, id);
        if (newest.size > 200) newest.delete(newest.keys().next().value);
        if (was && was !== id && tool !== 'email_compare' && inputs.has(was)) text = text.replace('\n', `\n! The file changed since ${was}: email_compare with before "${was}" shows how.\n`);
      }
      const image = answer.picture ? await b.shot(answer.picture.width, answer.picture.height) : undefined;
      return { id, text, data: answer.data, image };
    } catch (err) {
      if (!(err instanceof Refused)) {
        console.warn(`mahMail X-ray: ${err.message}`);
        // A page that hangs is not asked again.
        if (/didn't answer|stopped/.test(err.message)) await close();
      }
      return { error: err.message };
    } finally {
      rest();
    }
  }
  /** One at a time: they share the page the picture is taken of. */
  const queued = (tool, args, base) => {
    const job = line.then(() => call(tool, args, base));
    line = job.catch(() => undefined);
    return job;
  };

  const baseOf = (req) => {
    const at = req.socket.localAddress || '127.0.0.1';
    if (/^(::1|(::ffff:)?127\.0\.0\.1)$/.test(at)) return `http://localhost:${req.socket.localPort}`;
    return `http://${at.includes(':') && !at.startsWith('::ffff:') ? `[${at}]` : at.replace('::ffff:', '')}:${req.socket.localPort}`;
  };
  const info = { name: 'mahmail', title: 'mahMail email X-ray', version };

  async function rpc(m, req) {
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
        const a = await queued(tool.name, args, baseOf(req));
        if (a.error) return result({ content: [{ type: 'text', text: a.error }], isError: true });
        return result({ content: [{ type: 'text', text: a.text }, ...(a.image ? [{ type: 'image', data: a.image.toString('base64'), mimeType: 'image/png' }] : [])] });
      }
      default:
        return fail(modern ? 404 : 200, -32601, `Method not found: ${m.method}`);
    }
  }

  function handle(req, res) {
    const at = (req.url || '').split(/[?#]/)[0].replace(/\/$/, '');
    const mcp = at === '/mcp';
    if (!mcp && at !== '/api/xray' && !at.startsWith('/api/xray/')) return false;
    if (!allowed(req, isLocal)) {
      sendJson(res, 403, { error: 'Only for this computer: use http://localhost, not the public address.' });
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
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) {
      sendJson(res, 415, { error: 'Send JSON (Content-Type: application/json).' });
      return true;
    }
    const name = at.slice('/api/xray/'.length);
    readJson(req)
      .then(async (body) => {
        if (mcp) {
          const { status, body: answer } = await rpc(body, req);
          return sendJson(res, status, answer);
        }
        const tool = TOOLS.find((t) => t.name === name || t.name === `email_${name}`);
        if (!tool) return sendJson(res, 404, { error: `No tool "${name}". Tools: ${TOOLS.map((t) => t.name).join(', ')}.` });
        const a = await queued(tool.name, body && typeof body === 'object' ? body : {}, baseOf(req));
        if (a.error) return sendJson(res, 422, { error: a.error });
        return sendJson(res, 200, { id: a.id, text: a.text, data: a.data, ...(a.image ? { image: { type: 'image/png', base64: a.image.toString('base64') } } : {}) });
      })
      .catch((err) => {
        if (res.headersSent || res.destroyed) return;
        sendJson(res, 400, mcp ? { jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } } : { error: err.message });
      });
    return true;
  }
  return Object.assign(handle, { shutdown: close });
}

function appVersion() {
  try {
    return require('../package.json').version;
  } catch {
    return '0.0.0';
  }
}

module.exports = { createXrayApi, readEmail, TOOLS: SPECS, INSTRUCTIONS };
