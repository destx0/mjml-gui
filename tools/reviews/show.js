'use strict';

/**
 * What an agent points at, so that the person sees it and needn't look for it:
 * marks in the email (a thing, a distance, an area), with a few words each, or
 * a screenshot of its own. A mark is looked up once, in the test case it is
 * about; the page finds the same thing on the other screens by its name.
 *
 * As kept: `{ round, marks: [{ label, element | gap | area, path?, case?, client?,
 * at: { t, c, client }, hits }], pictures: [{ file, label, marks }] }`.
 */
const fs = require('node:fs');
const path = require('node:path');

const MOST = { marks: 12, hits: 6, bytes: 12 * 1024 * 1024 };
const PICTURE = /\.(png|jpe?g|webp|gif)$/i;
const words = (v, most = 160) => (typeof v === 'string' ? v.trim().slice(0, most) : '');

/** By what is in it, not by what it is called. */
function kindOf(b) {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (/^GIF8[79]a/.test(b.toString('latin1', 0, 6))) return 'gif';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}
const MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

function createShow({ store, Refused }) {
  const areaOf = (v) => {
    const a = Array.isArray(v) && v.length === 4 ? v.map(Number) : [];
    if (a.length !== 4 || !a.every(Number.isFinite) || a[2] <= 0 || a[3] <= 0) throw new Refused('"area" is [left, top, width, height] in px, such as [40, 320, 200, 48].');
    return a.map(Math.round);
  };

  function picture(rv, file) {
    if (typeof file !== 'string' || !path.isAbsolute(file)) throw new Refused('"image" has to be the absolute path of a .png, .jpg, .webp or .gif.');
    let real;
    try {
      real = fs.realpathSync(file);
    } catch {
      throw new Refused(`There is no file ${file}.`);
    }
    const stat = fs.statSync(real);
    if (!stat.isFile() || !PICTURE.test(file) || !PICTURE.test(real)) throw new Refused(`${file} isn't a .png, .jpg, .webp or .gif.`);
    if (stat.size > MOST.bytes) throw new Refused(`${file} is over ${MOST.bytes / 1024 / 1024} MB.`);
    const bytes = fs.readFileSync(real);
    const kind = kindOf(bytes);
    if (!kind) throw new Refused(`${file} isn't a picture a browser shows.`);
    return store.putShown(rv.id, bytes, kind);
  }

  /** What an agent sent, checked; its pictures are kept with the review, as the files may go. */
  function parse(rv, asked) {
    const all = (Array.isArray(asked) ? asked : asked ? [asked] : []).map((s) => (typeof s === 'string' ? { element: s } : s)).filter((s) => s && typeof s === 'object');
    if (!all.length) return undefined;
    if (all.length > MOST.marks) throw new Refused(`At most ${MOST.marks} things to "show" at once: more than that nobody reads.`);
    const out = { marks: [], pictures: [] };
    for (const s of all) {
      const label = words(s.label);
      if (s.image !== undefined) {
        const marks = (Array.isArray(s.marks) ? s.marks : s.area ? [{ area: s.area }] : []).slice(0, MOST.marks).map((m) => ({ area: areaOf(m?.area), label: words(m?.label) }));
        out.pictures.push({ file: picture(rv, s.image), label, marks });
        continue;
      }
      const where = {};
      if (s.path) {
        where.path = path.resolve(String(s.path));
        if (!rv.templates.some((t) => t.path === where.path)) throw new Refused(`"show" names ${s.path}, which isn't in this review.`);
      }
      if (s.case !== undefined) {
        where.case = String(s.case);
        if (!rv.templates.some((t) => (!where.path || t.path === where.path) && t.cases.some((c) => c.label === where.case))) throw new Refused(`"show" names the test case "${s.case}", which isn't in this review.`);
      }
      if (s.client) {
        where.client = String(s.client);
        if (!rv.clients.includes(where.client)) throw new Refused(`"show" names the inbox "${s.client}". This review has ${rv.clients.join(', ')}.`);
      }
      if (Array.isArray(s.gap) && s.gap.length === 2) out.marks.push({ label, gap: s.gap, ...where });
      else if (s.area !== undefined) out.marks.push({ label, area: areaOf(s.area), ...where });
      else if (s.element !== undefined && s.element !== '') out.marks.push({ label, element: s.element, ...where });
      else throw new Refused('Each thing to "show" needs an "element", a "gap", an "area" or an "image".');
    }
    return out;
  }

  /** The screen a mark is about: as it says, else one the problem is on. */
  function placeOf(rv, p, m) {
    const fits = (t, c, client) => (!m.path || rv.templates[t].path === m.path) && (!m.case || rv.templates[t].cases[c]?.label === m.case) && (!m.client || client === m.client);
    const own = p.at.find((a) => fits(a[0], a[1], a[2]));
    if (own) return { t: own[0], c: own[1], client: own[2] };
    for (const [t, one] of rv.templates.entries()) for (const c of one.cases.keys()) for (const client of m.client ? [m.client] : [p.at[0]?.[2] ?? rv.clients[0]]) if (fits(t, c, client)) return { t, c, client };
    return { t: p.at[0]?.[0] ?? 0, c: p.at[0]?.[1] ?? 0, client: m.client ?? p.at[0]?.[2] ?? rv.clients[0] };
  }

  /**
   * Looks the marks up. `jobs`: `[{ p, show }]`; `measure(t, c, elements)` gives per inbox where each element is.
   * Answers with what isn't there, in words for the agent.
   */
  async function point(rv, jobs, measure) {
    const groups = new Map();
    for (const { p, show } of jobs) {
      for (const m of show.marks) {
        m.at = placeOf(rv, p, m);
        if (m.area) continue;
        const key = `${m.at.t},${m.at.c}`;
        (groups.get(key) ?? groups.set(key, []).get(key)).push({ p, m });
      }
    }
    const lost = [];
    await Promise.all(
      [...groups].map(async ([key, list]) => {
        const [t, c] = key.split(',').map(Number);
        const names = list.flatMap(({ m }) => m.gap ?? [m.element]);
        let found = [];
        let why = '';
        try {
          found = await measure(t, c, names);
        } catch (err) {
          why = err.message;
        }
        let i = 0;
        for (const { p, m } of list) {
          m.hits = (m.gap ?? [m.element]).map(() => {
            const hits = new Map();
            for (const s of found) {
              const a = s.asked.find((q) => q.i === i);
              if (a?.problem) why = a.problem;
              for (const it of (a?.at ?? []).slice(0, m.gap ? 1 : MOST.hits)) {
                const id = `${it.kind}|${it.name}|${it.line}`;
                (hits.get(id) ?? hits.set(id, { kind: it.kind, name: it.name, line: it.line ?? null, n: {} }).get(id)).n[s.client] = it.n;
              }
            }
            i++;
            return [...hits.values()];
          });
          // Not in the inbox it was going to be shown in, but in another.
          const seen = m.hits[0][0] && Object.keys(m.hits[0][0].n);
          if (seen?.length && !m.client && !seen.includes(m.at.client)) m.at.client = seen[0];
          if (m.hits.some((h) => !h.length)) lost.push(`${p.id}: ${why || `no ${JSON.stringify(m.gap ?? m.element)} in ${rv.templates[t].name}, "${rv.templates[t].cases[c].label}"`}`);
        }
      }),
    );
    return lost;
  }

  return { parse, point };
}

const AREA = { type: 'array', items: { type: 'number' }, description: '[left, top, width, height] in px, of the email in that inbox, or of the image.' };
const SHOW = {
  type: 'array',
  description: 'Where it is, for the user to see: without it they only get words. Marks in the email, each with a few words: { "element": "button \\"Review plan\\"", "label": "Too close to the text" }, { "gap": ["Retirement age", "button"], "label": "56 px here" }, or { "area": [20, 300, 335, 80], "client": "gmail" }. Or a screenshot of yours: { "image": "/tmp/shot.png", "label": "As it looks in the app", "marks": [{ "area": [40, 320, 200, 48], "label": "Cut off" }] }.',
  items: {
    type: 'object',
    properties: {
      element: { type: ['string', 'number'] },
      gap: { type: 'array', items: { type: ['string', 'number'] }, description: 'The distance between these two.' },
      area: AREA,
      image: { type: 'string', description: 'Absolute path of a .png, .jpg, .webp or .gif.' },
      marks: { type: 'array', items: { type: 'object', properties: { area: AREA, label: { type: 'string' } }, required: ['area'] }, description: 'On the image.' },
      label: { type: 'string', description: 'What to see there, in a few words.' },
      path: { type: 'string', description: 'In this template.' },
      case: { type: 'string', description: 'In this test case.' },
      client: { type: 'string', description: 'In this inbox.' },
    },
  },
};

module.exports = { createShow, kindOf, MIME, SHOW };
