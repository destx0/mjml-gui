/**
 * The page of the benchmark: one email compiled, then drawn as a browser, as
 * an inbox (`src/clientPreview`) or on the editor's canvas, and measured. It
 * only says where things are; what is right is in `cases.mjs`.
 */
import grapesjs, { type Editor } from 'grapesjs';
import plugin from '@app/src';
import { variantById } from '@app/src/clientPreview/clients';
import { drawEmail } from '@app/src/clientPreview/draw';
import { loadModels } from '@app/src/clientPreview/models';
import { compileMahSource } from '@app/src/mah';
import { loadMahSource } from '@app/src/mah/editor';
import { setShowHidden } from '@app/src/mah/editor/canvas';
import { velocity } from '@app/src/templating/velocity';

interface Rect { x: number; y: number; w: number; h: number }
type Rgb = [number, number, number, number];

const rectOf = (r: DOMRect): Rect => ({ x: r.x, y: r.y, w: r.width, h: r.height });
const rgb = (c: string): Rgb => {
  const [r, g, b, a = 1] = (c.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);
  return [r, g, b, a];
};
const luminance = (c: Rgb) => {
  const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

/** Every word and picture one can see, by its words or its file's name. */
function measure(doc: Document) {
  const win = doc.defaultView!;
  const look = (el: Element) => win.getComputedStyle(el);
  const seen = (el: Element) => {
    for (let n: Element | null = el; n; n = n.parentElement) {
      const s = look(n);
      if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
      if (s.overflowY !== 'visible' && s.maxHeight === '0px') return false;
    }
    return true;
  };
  /** What cuts it off, if anything does. */
  const cut = (el: Element, r: Rect) => {
    for (let n = el.parentElement; n && n !== doc.body; n = n.parentElement) {
      const s = look(n);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const b = n.getBoundingClientRect();
      if (r.x < b.left - 1 || r.x + r.w > b.right + 1 || r.y < b.top - 1 || r.y + r.h > b.bottom + 1) return n.tagName.toLowerCase();
    }
    return undefined;
  };
  const texts: Record<string, unknown[]> = {};
  const walk = doc.createTreeWalker(doc.body, 4);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const words = n.nodeValue!.replace(/[\u034f\u200c\u00a0\s]+/g, ' ').trim();
    const el = n.parentElement!;
    if (!words || /^(STYLE|SCRIPT|TITLE)$/.test(el.tagName) || !seen(el)) continue;
    const range = doc.createRange();
    range.selectNodeContents(n);
    const text = rectOf(range.getBoundingClientRect());
    if (!text.w || !text.h) continue;
    let block = el;
    while (look(block).display === 'inline' && block.parentElement) block = block.parentElement;
    let paint: Element | null = el;
    while (paint && rgb(look(paint).backgroundColor)[3] === 0) paint = paint.parentElement;
    const own = paint && paint !== doc.body && paint !== doc.documentElement && !paint.hasAttribute('data-mah-root');
    (texts[words] ||= []).push({
      text,
      block: rectOf(block.getBoundingClientRect()),
      paint: own ? rectOf(paint!.getBoundingClientRect()) : null,
      contrast: contrast(rgb(look(el).color), paint ? rgb(look(paint).backgroundColor) : [255, 255, 255, 1]),
      colors: `${look(el).color} on ${paint ? look(paint).backgroundColor : 'nothing'}`,
      link: !!el.closest('a'),
      cut: cut(el, text),
    });
  }
  const pictures: Record<string, unknown[]> = {};
  for (const img of Array.from(doc.images)) {
    // (The canvas and the previews put a picture of their own in where one is missing.)
    const from = [img.getAttribute('data-email-client-missing'), img.getAttribute('src'), img.getAttribute('originalsrc')].join(' ');
    const name = /pic\/([\w-]+?)-\d+x\d+/.exec(decodeURIComponent(from))?.[1];
    const r = rectOf(img.getBoundingClientRect());
    if (name && seen(img) && r.w && r.h) (pictures[name] ||= []).push({ ...r, cut: cut(img, r), alt: img.alt, loaded: img.naturalWidth > 0 });
  }
  const page = doc.documentElement;
  return { texts, pictures, width: page.clientWidth, over: Math.max(page.scrollWidth, doc.body.scrollWidth) - page.clientWidth };
}

const settled = async (doc: Document) => {
  await Promise.all(Array.from(doc.images, (img) => img.decode().catch(() => undefined)));
  await doc.fonts.ready;
};

function compiled(source: string, data: unknown) {
  const { html, diagnostics } = compileMahSource(source, { path: 'emails/bench.mah', host: { readFile: () => undefined } });
  return { html: velocity.render(html, data as never), diagnostics: diagnostics.map((d) => `${d.level} ${d.code}: ${d.message}`) };
}

function newStage() {
  const stage = document.createElement('div');
  stage.style.cssText = 'position:absolute;left:0;top:0';
  document.body.append(stage);
  return stage;
}

let editor: Editor | undefined;
async function canvas() {
  if (editor) return editor;
  const box = document.createElement('div');
  document.body.append(box);
  editor = grapesjs.init({ container: box, height: '1200px', storageManager: false, plugins: [(ed) => plugin(ed, {})] });
  await new Promise<void>((ok) => editor!.onReady(() => ok()));
  return editor;
}

const api = {
  /** What the compiler had to say. */
  said: (source: string, data: unknown) => compiled(source, data).diagnostics,
  html: (source: string, data: unknown) => compiled(source, data).html,
  async plain(source: string, data: unknown, width: number) {
    const stage = newStage();
    const frame = document.createElement('iframe');
    frame.style.cssText = `width:${width}px;height:900px;border:0;display:block`;
    frame.srcdoc = compiled(source, data).html;
    const loaded = new Promise((ok) => (frame.onload = ok));
    stage.append(frame);
    await loaded;
    await settled(frame.contentDocument!);
    const out = measure(frame.contentDocument!);
    stage.remove();
    return out;
  },
  async inbox(source: string, data: unknown, v: { client: string; dark?: string; width?: number; noPictures?: boolean }) {
    const known = variantById(v.client);
    if (!known) throw new Error(`No inbox “${v.client}”`);
    const variant = v.width ? { ...known, width: v.width } : known;
    const stage = newStage();
    const { frame, findings } = await drawEmail(await loadModels(), stage, compiled(source, data).html, variant, !!v.dark, () => false, { noPictures: v.noPictures });
    if (!frame || findings.ready === 'error') throw new Error(`${v.client} didn't draw: ${findings.error}`);
    if (v.dark && !findings.dark) throw new Error(`${v.client} has no dark mode`);
    const out = measure(frame.contentDocument!);
    stage.remove();
    return out;
  },
  async canvas(source: string, width: number) {
    const ed = await canvas();
    setShowHidden(ed, false);
    loadMahSource(ed, { path: 'emails/bench.mah', src: source, files: {} });
    const frame = ed.Canvas.getFrameEl();
    for (const el of [frame.parentElement!, frame]) el.style.setProperty('width', `${width}px`, 'important');
    for (const [name, value] of [['min-width', '0'], ['max-width', 'none'], ['transition', 'none']]) frame.style.setProperty(name, value, 'important');
    await new Promise((ok) => setTimeout(ok, 150));
    await settled(frame.contentDocument!);
    return measure(frame.contentDocument!);
  },
};
(window as unknown as { bench: typeof api }).bench = api;
