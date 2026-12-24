/**
 * One email built by hand: each JSON step is done with a real mouse and
 * keyboard, and written in a diary with what it took and what it changed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openPage, sleep } from './browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** What a browser on a 13-inch laptop at 150% has room for. */
export const LAPTOP = { width: 1280, height: 552 };

/** Where on a block to let go, and how slowly: over its middle or sides the pointer has to rest. */
const SPOTS = {
  before: { x: 0.5, y: 0.06, settle: 200 },
  after: { x: 0.5, y: 0.94, settle: 200 },
  on: { x: 0.5, y: 0.5, settle: 600 },
  left: { x: 0.08, y: 0.5, settle: 600 },
  right: { x: 0.92, y: 0.5, settle: 600 },
  // The empty space next to it: where someone who wants it there lets go.
  'next to': { x: 1, y: 0.5, off: 60, settle: 600 },
};

/** Combined with the target, one way or another. */
const TOGETHER = ['with', 'inside', 'around', 'left', 'right'];

const diff = (before, after) => {
  const was = new Map(before.map((b) => [b.id, b]));
  const is = new Map(after.map((b) => [b.id, b]));
  const changes = [];
  after.forEach((b) => {
    const old = was.get(b.id);
    if (!old) return;
    new Set([...Object.keys(old.attrs), ...Object.keys(b.attrs)]).forEach((name) => old.attrs[name] !== b.attrs[name] && changes.push({ id: b.id, kind: b.kind, name, from: old.attrs[name] ?? '', to: b.attrs[name] ?? '' }));
    if (old.kind !== b.kind) changes.push({ id: b.id, kind: old.kind, name: 'kind', from: old.kind, to: b.kind });
  });
  return { changes, added: after.filter((b) => !was.has(b.id)).map((b) => ({ id: b.id, kind: b.kind, attrs: b.attrs })), removed: before.filter((b) => !is.has(b.id)).map((b) => b.kind) };
};

export async function startSession({ base = 'http://127.0.0.1:24817', size = LAPTOP, out, start = 'Blank email' } = {}) {
  const browser = await launch();
  let page;
  try {
    page = await openPage(browser.port, base, size);
    await newProject(page, start);
  } catch (error) {
    await browser.close();
    throw error;
  }
  const { call, pointer } = page;
  const diary = { app: base, size, start: await call('outline'), elements: {}, steps: [] };
  await openTab(page, 'Elements');
  diary.elements = await everyView(page);
  await openTab(page, 'Design');

  /** What this step took. */
  let took;
  const go = async (at, o) => {
    took.travel += Math.round(Math.hypot(at.x - pointer.x, at.y - pointer.y));
    took.clicks += o?.count ?? 1;
    await page.click(at, o);
  };
  const tab = async (name) => {
    const at = await call('tab', name);
    if (!at) throw new Error(`No tab “${name}”`);
    if (!at.open) {
      await go(at);
      await sleep(250);
    }
  };
  const block = async (what, edge) => {
    const b = await call('block', what, edge);
    if (!b) throw new Error(`“${what}” isn’t in the email`);
    if (!b.scrolled) return b;
    took.scrolls++;
    // Where it is once the canvas stands still.
    await sleep(350);
    return { ...b, ...(await call('block', `#${b.id}`, -100000)), scrolled: b.scrolled };
  };
  const inside = (b, x, y) => ({ x: b.x + b.w * x, y: b.y + b.h * y });

  /** Click on a block. What lies over it goes first, as anyone would do. */
  const press = async (at, o) => {
    const over = await call('covered', at.x, at.y);
    if (over) {
      took.covered = over;
      took.keys++;
      await page.key('Escape');
      await sleep(200);
      const still = await call('covered', at.x, at.y);
      if (still) throw new Error(`“${still}” lies over it`);
    }
    await go(at, o);
  };

  const actions = {
    /** An element (`block`) or a block of the email (`from`) to a place at `target`. */
    async drop({ block: name, from, target, at = 'after', pick }) {
      const spot = SPOTS[at];
      if (!spot) throw new Error(`Places are ${Object.keys(SPOTS).join(', ')}`);
      let start;
      let place;
      let moved;
      if (name) {
        await tab('Elements');
        place = await call('element', name);
        if (!place) throw new Error(`No “${name}” in Elements`);
        if (place.scrolled) took.scrolls++;
        start = place.at;
      } else if (from === 'selected') {
        start = await call('handle');
        if (!start.x) throw new Error(`No handle to move it by, only: ${start.names.join(', ')}`);
        moved = start.id;
      } else {
        const b = await block(from);
        moved = b.id;
        start = inside(b, Math.min(0.5, 40 / b.w), 0.5);
      }
      // Not by the canvas's edge, where a drag scrolls it.
      const goal = await block(target, 50);
      // That may have moved what is dragged.
      if (goal.scrolled && !name) {
        const now = from === 'selected' ? await call('handle') : await call('block', `#${moved}`, -100000);
        if (!(now?.y > 70 && now.y < 495)) throw new Error('Both don’t fit on the screen at once: too far to drag in one go');
        if (now?.x) start = from === 'selected' ? now : inside(now, Math.min(0.5, 40 / now.w), 0.5);
      }
      const end = inside(goal, spot.x, spot.y);
      end.x += spot.off || 0;
      const known = (await call('snapshot')).map((b) => b.id);
      const got = () => call('landed', goal.id, known, moved);
      took.travel += Math.round(Math.hypot(start.x - pointer.x, start.y - pointer.y) + Math.hypot(end.x - start.x, end.y - start.y));
      took.drags++;
      let offered = [];
      let missing = false;
      const look = async () => {
        offered = await call('bar');
        const right = at === 'on' ? TOGETHER.includes(await got()) : at === 'next to' || (await got()) === at;
        // The preview shows something else: on to where the block is now, as anyone would.
        if (!right && took.corrections < 3) {
          took.corrections++;
          const now = await call('block', `#${goal.id}`, -100000);
          if (now) return inside(now, spot.x, spot.y);
        }
        for (let i = 0; pick && i < offered.length && !(await call('bar')).some((c) => c.on && c.label === pick); i++) {
          await page.key('Tab');
          took.keys++;
        }
        missing = !!pick && !(await call('bar')).some((c) => c.on && c.label === pick);
        if (out) await page.shot(path.join(out, `${String(diary.steps.length + 1).padStart(2, '0')}-drag.png`));
        return null;
      };
      await page.drag(start, end, { settle: spot.settle, look });
      if (missing) throw new Error(`“${pick}” wasn’t offered, only: ${offered.map((c) => c.label).join(', ') || 'nothing'}`);
      const where = await got();
      const wanted = at === 'next to' ? 'right' : at;
      const wrong = at === 'on' ? !TOGETHER.includes(where) && where : where !== wanted && where;
      return { place: place && { panel: 'Elements', group: place.group, row: place.place, order: place.order, below: place.below }, offered: offered.map((c) => c.label), landed: where, ...(wrong ? { wrong } : {}) };
    },
    async select({ target }) {
      const b = await block(target);
      await press(inside(b, Math.min(0.5, 12 / b.w), Math.min(0.5, 8 / b.h)));
      return {};
    },
    /** New words for a text or button. */
    async text({ target, text }) {
      const b = await block(target);
      // On its words: a button's are in its middle.
      await press(inside(b, /button/i.test(b.kind) ? 0.5 : Math.min(0.5, 20 / b.w), 0.5), { count: 2 });
      await sleep(250);
      if (!(await call('typing'))) throw new Error('A double click there doesn’t open a text to type in');
      await page.key('Ctrl+A');
      await page.type(text);
      took.keys += 2;
      took.typed += text.length;
      await page.key('Escape');
      return {};
    },
    /** Mark some words in a text with the mouse: then `click` Bold, Link… */
    async mark({ target, words }) {
      const b = await block(target);
      await press(inside(b, Math.min(0.5, 20 / b.w), Math.min(0.5, 12 / b.h)), { count: 2 });
      await sleep(250);
      const w = await call('wordsAt', target, words);
      if (!w) throw new Error(`“${words}” isn’t in it`);
      await page.drag(w.from, w.to, { settle: 100 });
      took.drags++;
      const got = await call('marked');
      if (got.replace(/\s+/g, ' ').trim() !== words.trim()) throw new Error(`Marked “${got}” instead`);
      return {};
    },
    /** A property of what's selected, by its label in the Design panel. */
    async set({ field, value, part, section }) {
      await tab('Design');
      let unfolded = '';
      let f = await call('field', field, section);
      for (let i = 0; f?.fold && i < 3; i++) {
        unfolded = f.fold;
        if (f.scrolled) took.scrolls++;
        await go(f.at);
        f = await call('field', field, section);
      }
      if (!f || f.fold) throw new Error(`No “${field}” in the panel. There is: ${[...new Set((await call('rows')).map((r) => r.label).filter(Boolean))].join(', ')}`);
      if (f.scrolled) took.scrolls++;
      const c = await call('control', String(value), part);
      if (!c) throw new Error(`“${field}” doesn’t take “${value}”${part ? ` at “${part}”. It has: ${((await call('control', String(value)))?.names || []).join(', ')}` : ''}`);
      if (c.kind === 'input') {
        for (const at of c.at) {
          await go(at, { count: 3 });
          await page.type(String(value));
          await page.key('Enter');
          took.keys++;
          took.typed += String(value).length;
        }
      } else if (c.kind === 'select') {
        took.travel += Math.round(Math.hypot(c.at.x - pointer.x, c.at.y - pointer.y));
        took.clicks += 2;
        await page.hover(c.at);
        if (!(await call('choose', String(value)))) throw new Error(`“${field}” offers ${c.options.join(', ')}`);
      } else if (!c.done) await go(c.at);
      await sleep(250);
      return { place: { panel: 'Design', section: f.section, under: f.under, row: f.row, below: f.below, unfolded }, was: f.value, is: await call('read') };
    },
    /** Outer or inner spacing of what's selected, by its number on the canvas. */
    async space({ side, kind = 'margin', value }) {
      const all = await call('spacings');
      const n = all.find((x) => x.side === side && x.kind === kind);
      if (!n) throw new Error(`No number for the ${side} ${kind} on the canvas, only: ${all.map((x) => `${x.side} ${x.kind} ${x.value}`).join(', ') || 'none'}`);
      const by = (value - n.value) * (await call('scale')) * (side === 'right' ? -1 : 1);
      took.travel += Math.round(Math.hypot(n.at.x - pointer.x, n.at.y - pointer.y) + Math.abs(by));
      took.drags++;
      await page.drag(n.at, /left|right/.test(side) ? { x: n.at.x + by, y: n.at.y } : { x: n.at.x, y: n.at.y + by });
      return { was: String(n.value) };
    },
    /** One of what's offered after a drop. */
    async choose({ option }) {
      const c = (await call('bar')).find((x) => x.label === option);
      if (!c) throw new Error(`“${option}” isn’t offered`);
      await go(c.at);
      await sleep(300);
      return {};
    },
    async menu({ target, item }) {
      const b = await block(target);
      await press(inside(b, Math.min(0.5, 12 / b.w), 0.5), { right: true });
      await sleep(300);
      const on = await call('selectedBlock');
      if (on && on.id !== b.id) throw new Error(`The menu there is for the ${on.kind}${on.text ? ` “${on.text.slice(0, 30)}”` : ''} in it: “Select around it” in that menu has the ${b.kind}`);
      for (const name of item.split(' > ')) {
        const all = await call('menu');
        const m = all.findLast((x) => x.all.toLowerCase().startsWith(name.toLowerCase()));
        if (!m) throw new Error(`The menu has ${all.map((x) => x.label).join(', ')}`);
        await go(m.at);
        await sleep(300);
      }
      return {};
    },
    /** Any button in sight: of a dialog, the toolbar, a picker. */
    async click({ button }) {
      const b = await call('button', button);
      if (!b) throw new Error(`No “${button}” in sight. There is: ${(await call('buttonNames')).join(', ')}`);
      if (b.scrolled) took.scrolls++;
      await go(b.at);
      await sleep(250);
      return {};
    },
    /** Any field in sight that isn't a property: a search, a dialog. */
    async fill({ input, value, enter }) {
      const i = await call('input', input);
      if (!i) throw new Error(`No field “${input}” in sight`);
      if (i.scrolled) took.scrolls++;
      if (i.select) {
        // Opening the list and picking from it.
        took.clicks += 2;
        if (!(await call('choose', String(value)))) throw new Error(`“${input}” doesn’t offer “${value}”`);
        await sleep(250);
        return {};
      }
      await go(i.at, { count: 3 });
      await page.type(String(value));
      took.typed += String(value).length;
      if (enter) {
        await page.key('Enter');
        took.keys++;
      }
      await sleep(250);
      return {};
    },
    async key({ key }) {
      took.keys++;
      await page.key(key);
      await sleep(200);
      return {};
    },
    async undo() {
      took.keys++;
      await page.key('Ctrl+Z');
      await sleep(300);
      return {};
    },
    /** Something wanted that the app has no way for. */
    async blocked() {
      return {};
    },
  };

  async function step(s) {
    if (!actions[s.do]) throw new Error(`Steps are ${Object.keys(actions).join(', ')}`);
    took = { clicks: 0, drags: 0, keys: 0, typed: 0, scrolls: 0, corrections: 0, travel: 0 };
    const before = await call('snapshot');
    const was = await call('source');
    const entry = { n: diary.steps.length + 1, ...s };
    try {
      Object.assign(entry, await actions[s.do](s));
    } catch (error) {
      entry.failed = error.message;
      await page.key('Escape');
    }
    const now = await call('source');
    if (took.covered) entry.covered = took.covered;
    delete took.covered;
    Object.assign(entry, { took }, diff(before, await call('snapshot')), { nothing: now === was && !['select', 'blocked', 'key', 'click', 'fill', 'mark'].includes(s.do) && !/^Select/.test(s.item || '') });
    entry.selected = await call('selected');
    diary.steps.push(entry);
    if (out) {
      entry.picture = path.join(out, `${String(entry.n).padStart(2, '0')}.png`);
      await page.shot(entry.picture);
    }
    return entry;
  }

  return {
    diary,
    page,
    step,
    /** What a person sees now, in words. */
    see: async () => ({ device: await call('device'), email: await call('outline'), selected: await call('selected'), offered: (await call('bar')).map((c) => c.label), dialog: await call('dialog'), tools: await call('tools'), design: await call('rows'), spacing: await call('spacings') }),
    /** The whole email, however long, as on the canvas; then back to the laptop's size. */
    async whole(file) {
      // What is selected stays so: only looking.
      await page.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: Math.min(16000, Math.max(2000, (await call('tall')) + 200)), deviceScaleFactor: 1, mobile: false });
      await sleep(500);
      await page.shot(file);
      await page.send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile: false });
      await sleep(400);
    },
    /** Sizes and gaps of every text and picture, on each device; then back to the one on show. */
    async measure() {
      const out = {};
      const tiers = `[role=radio][data-tier]`;
      const was = await page.evaluate(`document.querySelector('${tiers}[aria-checked=true]')?.dataset.tier`);
      for (const tier of ['desktop', 'tablet', 'mobile', was]) {
        await page.evaluate(`document.querySelector('${tiers}[data-tier=${tier}]').click()`);
        await sleep(500);
        out[tier] ??= await call('measure');
      }
      return out;
    },
    async finish(texts) {
      diary.end = await call('outline');
      diary.source = await call('source');
      if (texts) diary.card = await call('card', texts);
      diary.errors = page.errors;
      return diary;
    },
    close: browser.close,
  };
}

/** Through the app's own first screens: an email in browser storage. */
export async function newProject(page, start) {
  const button = async (label) => {
    for (let i = 0; i < 160; i++) {
      const at = await page.evaluate(`(() => {
        const b = [...document.querySelectorAll('button,label,[role=radio]')].filter((b) => b.textContent.trim().startsWith(${JSON.stringify(label)}) && b.getBoundingClientRect().width).pop();
        if (!b) return null;
        const r = b.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`);
      if (at) return page.click(at);
      await sleep(150);
    }
    throw new Error(`The app didn’t show “${label}”`);
  };
  await button('Use browser storage');
  await button('New project');
  await button(start);
  await button('Create');
  const helpers = fs.readFileSync(path.join(HERE, 'page.js'), 'utf8');
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    if (!/\/projects\/.+\.mah/.test(await page.evaluate('location.pathname'))) continue;
    await page.evaluate(`${helpers};1`);
    if (await page.call('ready')) {
      await sleep(1200);
      return;
    }
  }
  throw new Error('The new email didn’t open');
}

async function openTab(page, name) {
  const at = await page.call('tab', name);
  if (at && !at.open) await page.click(at);
  await sleep(300);
}

/** Where every element is in each view of the Elements panel; Compact again after. */
async function everyView(page) {
  const out = {};
  for (const view of ['Pictures', 'Shelf', 'Compact']) {
    const at = await page.evaluate(`(() => { const r = document.querySelector('[data-view][aria-haspopup=menu]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await page.click(at);
    const item = (await page.call('menu')).find((m) => m.all.startsWith(view));
    if (!item) throw new Error(`No “${view}” view`);
    await page.click(item.at);
    await sleep(350);
    out[view] = await page.call('elements');
  }
  return out;
}
