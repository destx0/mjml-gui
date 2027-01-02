/**
 * The Inspector on an email, for run.mjs to ask: the app's own session, host
 * and drawing, in a page with nothing else. `@app` is the copy of mahMail it
 * is built from, so that two versions can be compared.
 */
import { variantById } from '@app/src/clientPreview/clients';
import { drawEmail } from '@app/src/clientPreview/draw';
import { loadModels } from '@app/src/clientPreview/models';
import { updateInPlace } from '@app/src/clientPreview/updateInPlace';
import type { SourceIndex } from '@app/src/htmlTools/devtools/sourceTag';
import { type Applied, longhands, nodesOf, valid } from '@app/src/inspect/cascade';
import { inspectPrefs } from '@app/src/inspect/prefs';
import { InspectSession } from '@app/src/inspect/session.svelte';
import { studioHost } from '@app/src/inspect/studioHost';
import type { IDecl, INode } from '@app/src/inspect/types';
import { boxOf } from '@app/src/inspect/live';
import { fillIn } from '@app/src/xray/engine';

interface Opened {
  source: string;
  data?: unknown;
  xml?: string;
  width: number;
  /** An inbox to draw it as; none: as a browser does. */
  client?: string;
}

let now: Opened;
let source = '';
let on: { frame: HTMLIFrameElement; index: SourceIndex; html: string } | null = null;
let said: string[] = [];
let past: string[] = [];
let future: string[] = [];
let session: InspectSession;
const blobs: string[] = [];
const made = new Map<string, string>();

const host = () =>
  studioHost({
    source: () => source,
    applyEdits(edits) {
      past.push(source);
      future = [];
      source = [...edits].sort((a, b) => b.start - a.start).reduce((t, e) => t.slice(0, e.start) + e.text + t.slice(e.end), source);
      return true;
    },
    reveal: () => undefined,
    say: (t) => void said.push(t),
    undo: () => past.length && (future.push(source), (source = past.pop()!)),
    redo: () => future.length && (past.push(source), (source = future.pop()!)),
    inbox: () => now.client ?? '',
    frame: () => on,
    picked: () => undefined,
  });

const plain = async (stage: HTMLElement, html: string) => {
  const frame = document.createElement('iframe');
  frame.style.cssText = `width:${now.width}px;height:900px;border:0;display:block`;
  frame.srcdoc = html;
  const loaded = new Promise((ok) => (frame.onload = ok));
  stage.append(frame);
  await loaded;
  return frame;
};

async function draw(inPlace = true) {
  const input = { kind: 'html', name: 'email.vm', text: source, ...(now.xml ? { data: { name: 'data.xml', text: now.xml } } : now.data ? { data: { name: 'data.json', text: JSON.stringify(now.data) } } : {}) } as never;
  const filled = fillIn(source, input, [], blobs, made);
  const stage = document.createElement('div');
  stage.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden';
  document.body.append(stage);
  let frame: HTMLIFrameElement;
  if (now.client) {
    const drawn = await drawEmail(await loadModels(), stage, filled.html, variantById(now.client)!, false, () => false, { mark: filled.mark });
    if (!drawn.frame) throw new Error(`${now.client} didn't draw: ${drawn.findings.error}`);
    frame = drawn.frame;
  } else frame = await plain(stage, filled.mark(filled.html));
  const old = on?.frame;
  if (inPlace && old?.isConnected && updateInPlace(old, frame)) {
    stage.remove();
    on = { frame: old, index: filled.index, html: filled.mark(filled.html) };
  } else {
    old?.parentElement?.remove();
    stage.style.visibility = '';
    on = { frame, index: filled.index, html: filled.mark(filled.html) };
  }
  session.refresh();
  session.redrawn();
}

const markOf = (n: INode | null) => n?.attrs.find((a) => a.name === 'data-m')?.value ?? null;
const ruleOf = (a: Applied) => ({ selector: a.rule.selector, media: a.rule.media, line: a.rule.place?.line, start: a.rule.block?.start, end: a.rule.block?.end, key: a.rule.key });

const api = {
  async open(what: Opened) {
    now = what;
    source = what.source;
    [said, past, future] = [[], [], []];
    session?.dispose();
    inspectPrefs.set({ only: false, tab: 'styles', devtools: false });
    session = new InspectSession(host());
    on?.frame.parentElement?.remove();
    on = null;
    await draw(false);
    return session.doc!.nodes.length;
  },
  /** Every element as the tree has it. */
  tree: () =>
    session.doc!.nodes.map((n) => {
      let up = n.parent;
      while (up && !markOf(up)) up = up.parent;
      return { key: n.key, kind: n.kind, tag: n.tag, m: markOf(n), line: n.line, text: n.text, up: markOf(up), els: n.kind === 'element' ? session.host.els(n).length : 0, full: session.host.textOf?.(n) };
    }),
  /** What the page has: each element with a name, the one it is in, and what the Inspector says it is. */
  shown: () =>
    [...on!.frame.contentDocument!.querySelectorAll('[data-m]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { m: el.getAttribute('data-m'), up: el.parentElement?.closest('[data-m]')?.getAttribute('data-m') ?? null, says: markOf(session.host.nodeOf(el)), text: el.children.length ? null : el.textContent, seen: r.width > 0 && r.height > 0 };
    }),
  /** Picked as a click on it does, and all the panel knows then. */
  pick(m: string) {
    const el = on!.frame.contentDocument!.querySelector(`[data-m="${m}"]`);
    const t = performance.now();
    if (!el || !session.pickEl(el, true)) return null;
    const ms = performance.now() - t;
    return { ...api.look(), ms };
  },
  look() {
    const look = session.look!;
    const winners: Record<string, unknown> = {};
    look.props.forEach((list, name) =>
      longhands(name).forEach((long) => {
        const first = list.find((x) => longhands(x.decl.name).includes(long));
        if (!first || winners[long]) return;
        winners[long] = { name: first.decl.name, value: first.decl.value, important: first.decl.important, attr: first.attr, own: !first.by.rule.selector, inherited: first.by.inherited, of: markOf(first.by.node), line: first.by.rule.place?.line, at: first.decl.at?.valueStart, browser: (first as { browser?: boolean }).browser };
      }),
    );
    return {
      m: markOf(session.node),
      el: session.el?.getAttribute('data-m'),
      connected: !!session.el?.isConnected,
      winners,
      applied: look.applied.map((a) => ({
        ...ruleOf(a),
        of: markOf(a.node),
        inherited: a.inherited,
        on: a.on,
        state: a.state,
        skipped: a.skipped,
        uses: a.uses,
        spec: a.spec,
        decls: a.rule.decls.map((d) => ({ name: d.name, value: d.value, important: d.important, off: d.off, at: d.at, beaten: look.beaten.has(d), wrong: d.final !== undefined && !valid(d.name, d.final) })),
      })),
      changed: [...session.changed].map(([d, shows]) => ({ name: d.name, value: d.value, shows })),
      box: session.box(),
    };
  },
  box: (m: string) => boxOf(on!.frame.contentDocument!.querySelector(`[data-m="${m}"]`)!),
  /** What a browser makes of each property of an element. */
  computed: (m: string, names: string[]) => {
    const s = on!.frame.contentWindow!.getComputedStyle(on!.frame.contentDocument!.querySelector(`[data-m="${m}"]`)!);
    return Object.fromEntries(names.map((n) => [n, s.getPropertyValue(n)]));
  },
  /** One change, made as the panel makes it; `rule` is a place in `look().applied`. */
  async edit(op: { do: string; rule?: number; decl?: number; name?: string; value?: string; important?: boolean; only?: boolean; side?: string; box?: string; text?: string | null }) {
    said = [];
    const t = performance.now();
    inspectPrefs.set({ only: !!op.only });
    const a = op.rule === undefined ? undefined : session.look!.applied[op.rule];
    const d = op.decl === undefined ? undefined : (a!.rule.decls[op.decl] as IDecl);
    if (op.do === 'change') await session.change(a!, d!, { value: op.value, name: op.name, important: op.important });
    else if (op.do === 'add') await session.add(a!, [{ name: op.name!, value: op.value!, important: op.important }], d);
    else if (op.do === 'toggle') await session.toggle(a!, d!);
    else if (op.do === 'remove') await session.remove(a!, d!);
    else if (op.do === 'side') await session.setSide(op.box as 'margin', op.side as 'top', op.value!);
    else if (op.do === 'attr') await session.setAttr(op.name!, op.text!);
    else if (op.do === 'text') await session.setText(op.text!);
    else if (op.do === 'removeNode') await session.removeNode(session.node!);
    else if (op.do === 'undo') session.host.undo();
    else if (op.do === 'redo') session.host.redo();
    inspectPrefs.set({ only: false });
    const ms = performance.now() - t;
    await draw();
    return { source, said, ms, m: markOf(session.node), tag: session.node?.tag, el: session.el?.getAttribute('data-m') ?? null, connected: !!session.el?.isConnected, all: performance.now() - t };
  },
  find(words: string) {
    session.query = words;
    const out = session.rows.map((r) => markOf(r.node));
    session.query = '';
    return out;
  },
  /** One reading of the email, as after every key in the code. */
  read() {
    const t = performance.now();
    source += ' ';
    session.refresh();
    const ms = performance.now() - t;
    source = source.slice(0, -1);
    session.refresh();
    return ms;
  },
  /** What a browser makes of a value on an element; nothing is left of it. */
  valueOf(m: string, name: string, value: string) {
    const el = on!.frame.contentDocument!.querySelector<HTMLElement>(`[data-m="${m}"]`)!;
    const was = el.getAttribute('style');
    el.style.setProperty(name, value, 'important');
    const out = on!.frame.contentWindow!.getComputedStyle(el).getPropertyValue(name);
    was === null ? el.removeAttribute('style') : el.setAttribute('style', was);
    return out;
  },
  /** Every repair offered for what is picked: what it would write, and what the page makes of the value now and then. */
  fixes() {
    const el = session.el as HTMLElement;
    const win = el.ownerDocument.defaultView!;
    return session.look!.applied.flatMap((a) =>
      a.rule.decls.flatMap((d) => {
        if (a.inherited || !a.on || a.state || session.look!.beaten.has(d)) return [];
        const fix = session.fixOf(a, d);
        if (!fix) return [];
        const as = (at: HTMLElement, value: string) => {
          const was = at.getAttribute('style');
          at.style.setProperty(d.name, value, 'important');
          const out = win.getComputedStyle(at).getPropertyValue(d.name);
          at.setAttribute('style', was ?? '');
          if (was === null) at.removeAttribute('style');
          return out;
        };
        // For some of all the elements it is written for.
        const all = (a.rule.selector ? nodesOf(session.doc!, a.rule).flatMap((n) => session.host.els(n)) : [el]) as HTMLElement[];
        const some = all.filter((_, i) => i % Math.ceil(all.length / 5) === 0);
        return [{ decl: `${d.name}: ${d.value}`, name: d.name, value: fix.value, add: fix.add, now: some.map((at) => as(at, d.value)).join(' | '), then: some.map((at) => as(at, fix.value ?? d.value)).join(' | ') }];
      }),
    );
  },
  /** A value tried while it is typed: it shows, and then nothing of it is left. */
  tried(name: string, value: string) {
    const html = () => on!.frame.contentDocument!.documentElement.outerHTML;
    const own = session.look!.applied[0];
    const before = html();
    session.try(own, { [name]: value });
    const shows = session.el!.ownerDocument.defaultView!.getComputedStyle(session.el!).getPropertyValue(name);
    session.endTry();
    return { shows, clean: html() === before };
  },
  widthOf: (client: string) => variantById(client)!.width,
};
export type Api = typeof api;
(window as unknown as { bench: Api }).bench = api;
