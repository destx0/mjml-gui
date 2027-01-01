/**
 * The page behind `/mcp` and `/api/xray`: tools/xray-api.js opens it in a
 * hidden browser and calls `xray(…)`. It keeps the last emails drawn.
 */
import { AskError, CLIENTS, clientIds, type Email, type EmailInput, dispose, prepare } from '../src/xray/engine';
import { format, minify } from '../src/xray/rewrite';
import { casesIn, parcel, scene, screens } from '../src/xray/scene';
import { type Answer, type Args, check, compare, find, gap, inspect, map, xray } from '../src/xray/tools';

const TOOLS: Record<string, (email: Email, args: Args, before?: Email) => Promise<Answer>> = { map, xray, inspect, gap, find, compare, check, scene, screens, parcel };
const KEEP = 6;
const emails = new Map<string, Promise<Email>>();

interface Ask {
  tool: string;
  id: string;
  /** Left out when the page has it already; it answers `{ need: id }` when it hasn't. */
  input?: EmailInput;
  before?: string;
  beforeInput?: EmailInput;
  args: Args & { steps?: string[] };
}

function emailOf(id: string, input?: EmailInput): Promise<Email> | null {
  let e = emails.get(id);
  if (e) emails.delete(id);
  else if (!input) return null;
  else {
    e = prepare(id, input);
    e.catch(() => emails.delete(id));
  }
  emails.set(id, e);
  for (const [old, gone] of [...emails].slice(0, -KEEP)) {
    emails.delete(old);
    void gone.then(dispose, () => undefined);
  }
  return e;
}

/** Puts the picture on the page, for the screenshot; the emails' own drawings under it for the `real` layer. */
async function show(picture: NonNullable<Answer['picture']>) {
  document.querySelectorAll<HTMLElement>('.xray-host').forEach((h) => h.removeAttribute('style'));
  document.getElementById('picture')!.innerHTML = picture.svg;
  for (const { view, x, y, k, crop } of picture.real) {
    const h = view.frame.closest<HTMLElement>('.xray-host')!;
    // The frame is in screen px; the picture in email px.
    const s = k / view.scale;
    const [l, t] = [crop.l * view.scale, crop.t * view.scale];
    const [w, hgt] = [(crop.r - crop.l) * view.scale, (crop.b - crop.t) * view.scale];
    Object.assign(h.style, { visibility: 'visible', transform: `translate(${x - l * s}px, ${y - t * s}px) scale(${s})`, clipPath: `polygon(${l}px ${t}px, ${l + w}px ${t}px, ${l + w}px ${t + hgt}px, ${l}px ${t + hgt}px)` });
  }
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
}

async function ask({ tool, id, input, before, beforeInput, args }: Ask) {
  try {
    // Only its code: nothing is drawn, and nothing kept.
    if (tool === 'minify') return await minify(input!, args.steps ?? []);
    if (tool === 'format') return await format(input!);
    if (tool === 'clients') return { data: clientIds(args.clients).map((id) => ({ id, name: id, width: Number(id.split(':')[1]) || 0, device: 'desktop', dark: false, ...CLIENTS.find((c) => c.id === id) })) };
    if (tool === 'cases') return { data: casesIn(input!.data!) };
    const old = before ? emailOf(before, beforeInput) : null;
    if (before && !old) return { need: before };
    const email = emailOf(id, input);
    if (!email) return { need: id };
    const e = await email;
    const { picture, text, data } = await TOOLS[tool](e, args, (await old) ?? undefined);
    if (picture) await show(picture);
    const head = [`${e.id}${e.input.name ? ` · ${e.input.name}` : ''} · ${e.numbers.size} things in ${e.sections.length} sections · lines are of ${e.linesOf}`, ...e.notes.map((n) => `! ${n}`)];
    return { text: `${head.join('\n')}\n\n${text}`, data, picture: picture && { width: picture.width, height: picture.height, part: picture.part } };
  } catch (err) {
    if (err instanceof AskError) return { error: err.message };
    return { error: `The X-ray failed: ${err instanceof Error ? err.message : String(err)}`, bug: err instanceof Error ? err.stack : undefined };
  }
}

Object.assign(globalThis, { xray: ask });
