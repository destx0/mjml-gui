/**
 * The email itself on the review page, drawn as its inbox draws it, with the
 * Inspector on it. What is changed is tried in a draft (drafts.svelte.ts):
 * nothing is written to a file.
 */
import { variantById } from '../../src/clientPreview/clients';
import { drawEmail, grow } from '../../src/clientPreview/draw';
import { loadModels } from '../../src/clientPreview/models';
import { updateInPlace } from '../../src/clientPreview/updateInPlace';
import type { SourceEdit } from '../../src/htmlTools/devtools/sourcePatch';
import type { SourceIndex } from '../../src/htmlTools/devtools/sourceTag';
import { InspectSession } from '../../src/inspect/session.svelte';
import { studioDoc, studioHost } from '../../src/inspect/studioHost';
import type { INode, InspectDoc, InspectHost } from '../../src/inspect/types';
import { type EmailInput, fillIn, htmlOf } from '../../src/xray/engine';
import { get, sceneOf, shotUrl } from '../api';
import { type Version, drafts } from '../drafts.svelte';
import type { At, Inbox, SceneItem } from '../types';
import { diff, without } from './changes';

export interface Shows {
  id: string;
  round: number;
  screen: At;
  inbox: Inbox;
  dark: boolean;
  /** Whose draft it is. */
  key: string;
  /** Picked at first: the number of a thing in that screen. */
  start?: number | null;
}

const wayOf = (el: Element) => {
  const way: number[] = [];
  for (let e: Element | null = el; e && e.tagName !== 'BODY'; e = e.parentElement) way.unshift(Array.from(e.parentElement?.children ?? []).indexOf(e));
  return way.join('/');
};

export class Bench {
  drawing = $state(true);
  error = $state('');
  height = $state(0);
  readonly session: InspectSession;
  /** The page scrolls to what is picked. */
  onpick: () => void = () => undefined;

  #shows: Shows | null = null;
  #input: EmailInput | null = null;
  #on: { frame: HTMLIFrameElement; index: SourceIndex; html: string } | null = null;
  #at = '';
  #host: HTMLElement | null = null;
  #job = 0;
  #base: { code: string; doc: InspectDoc } | null = null;
  #removing: INode | null = null;
  #made = new Map<string, string>();
  #blobs: string[] = [];
  #gone = false;

  constructor(say: (text: string) => void) {
    const host = studioHost({
      source: () => this.#draft()?.code ?? null,
      applyEdits: (edits) => this.#apply(edits),
      reveal: () => undefined,
      say,
      undo: () => this.#step('past', 'future'),
      redo: () => this.#step('future', 'past'),
      inbox: () => this.#shows?.inbox.name ?? '',
      frame: () => this.#on,
      picked: () => this.onpick(),
    });
    const { remove } = host;
    const apart: Partial<InspectHost> = {
      apart: true,
      openNode: () => undefined,
      // Which elements go with it: counted before they are gone.
      remove: (n) => {
        this.#removing = n;
        return remove.call(host, n).finally(() => (this.#removing = null));
      },
    };
    this.session = new InspectSession(Object.assign(host, apart));
  }

  attach = (el: HTMLElement) => {
    this.#host = el;
    if (this.#shows) void this.#open();
    return () => {
      this.#host = null;
    };
  };
  show(what: Shows) {
    const was = this.#shows;
    const same = was && was.key === what.key && was.dark === what.dark && was.id === what.id && was.round === what.round && JSON.stringify(was.screen) === JSON.stringify(what.screen);
    this.#shows = what;
    if (!same && this.#host) void this.#open();
  }
  dispose() {
    this.#gone = true;
    this.#job++;
    this.session.dispose();
    this.#blobs.forEach((url) => URL.revokeObjectURL(url));
  }

  #draft = () => (this.#shows ? drafts.get(this.#shows.key) : undefined);

  async #open() {
    const s = this.#shows!;
    const my = ++this.#job;
    this.drawing = true;
    this.error = '';
    try {
      const { t, c, client } = s.screen;
      const input = await get<EmailInput>(`/${s.id}/email/${s.round}/${t}/${c}`);
      const code = await htmlOf(input, []);
      if (my !== this.#job) return;
      this.#input = input;
      if (this.#base?.code !== code) this.#base = { code, doc: studioDoc(code) };
      if (drafts.get(s.key)?.base !== code) drafts.set(s.key, { base: code, code, gone: new Set(), changes: [], past: [], future: [] });
      await this.#draw();
      if (this.#job !== my + 1 || this.#gone || !this.#on) return;
      if (!this.session.picking) this.session.setPicking(true);
      if (s.start && !this.session.node) {
        const el = this.#find((await sceneOf(shotUrl(s.id, s.round, { t, c, client }, s.dark && s.inbox.dark, 'json'))).items.find((i) => i.n === s.start));
        if (el && this.#shows === s) this.session.pickEl(el);
      }
    } catch (err) {
      if (!this.#gone && this.#shows === s) ((this.error = (err as Error).message), (this.drawing = false));
    }
  }

  /** As the draft is now. What is on screen stays until the new one is ready, and changes only where it differs. */
  async #draw() {
    const [s, input, draft, host] = [this.#shows, this.#input, this.#draft(), this.#host];
    if (!s || !input || !draft || !host) return;
    const my = ++this.#job;
    const at = `${s.key}|${s.screen.c}|${s.screen.client}|${s.dark}`;
    const stage = document.createElement('div');
    stage.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden';
    try {
      const filled = fillIn(draft.code, input, [], this.#blobs, this.#made);
      const variant = variantById(s.screen.client);
      if (!variant) throw new Error('This inbox is a picture only: choose another one to inspect.');
      const models = await loadModels();
      if (my !== this.#job || !host.isConnected) return;
      host.append(stage);
      const { frame, findings } = await drawEmail(models, stage, filled.html, variant, s.dark, () => my !== this.#job, { mark: filled.mark });
      if (my !== this.#job || this.#gone) return stage.remove();
      if (!frame || findings.ready === 'error') throw new Error(`${variant.name} didn’t draw: ${findings.error}`);
      const old = this.#on?.frame;
      if (old && this.#at === at && old.isConnected && updateInPlace(old, frame)) {
        stage.remove();
        this.#on = { frame: old, index: filled.index, html: filled.mark(filled.html) };
      } else {
        for (const c of [...host.children]) if (c !== stage) c.remove();
        stage.removeAttribute('style');
        frame.style.display = 'block';
        frame.style.border = '0';
        this.#on = { frame, index: filled.index, html: filled.mark(filled.html) };
      }
      this.#at = at;
      // As tall as the email, not as the window it was drawn in.
      this.#on.frame.style.height = '50px';
      grow(this.#on.frame);
      this.height = this.#on.frame.offsetHeight;
      this.error = '';
      this.session.refresh();
      this.session.redrawn();
      this.session.rebind();
    } catch (err) {
      stage.remove();
      if (my !== this.#job) return;
      this.error = (err as Error).message;
    }
    this.drawing = false;
  }

  /* ---------- the draft ---------- */

  #apply(edits: SourceEdit[]): boolean {
    const [s, d, base] = [this.#shows, this.#draft(), this.#base];
    if (!s || !d || !base) return false;
    const code = [...edits].sort((a, b) => b.start - a.start).reduce((t, e) => t.slice(0, e.start) + e.text + t.slice(e.end), d.code);
    const gone = this.#removing ? without(base.doc, studioDoc(d.code), d.gone, this.#removing) : d.gone;
    this.#set({ code, gone, changes: diff(base.doc, studioDoc(code), gone) }, [...d.past, d].slice(-200).map(versionOf), []);
    return true;
  }
  #set(v: Version, past: Version[], future: Version[]) {
    drafts.set(this.#shows!.key, { base: this.#base!.code, ...v, past, future });
    void this.#draw();
  }
  #step(from: 'past' | 'future', to: 'past' | 'future') {
    const d = this.#draft();
    const v = d?.[from].at(-1);
    if (!d || !v) return;
    const lists = { past: d.past, future: d.future };
    lists[from] = d[from].slice(0, -1);
    lists[to] = [...d[to], versionOf(d)];
    this.#set(v, lists.past, lists.future);
    this.session.refresh();
  }
  reset() {
    const d = this.#draft();
    if (!d?.changes.length) return;
    this.#set({ code: d.base, gone: new Set(), changes: [] }, [...d.past, versionOf(d)], []);
    this.session.refresh();
  }

  /* ---------- places ---------- */

  #find(item?: SceneItem): Element | null {
    let el: Element | null | undefined = this.#on?.frame.contentDocument?.body;
    for (const i of item?.path?.split('/') ?? []) el = el?.children[Number(i)];
    return (item && el) || null;
  }
  /** What is picked, in px of the email. */
  place(): [number, number, number, number] | null {
    const el = this.session.el;
    if (!el?.isConnected || el.ownerDocument !== this.#on?.frame.contentDocument) return null;
    const r = el.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height];
  }
  /** The thing of the review's own map that is picked, or the nearest around it: what a comment is pinned to. */
  async item(): Promise<SceneItem | undefined> {
    const [s, el] = [this.#shows, this.session.el];
    if (!s || !el) return undefined;
    const { items } = await sceneOf(shotUrl(s.id, s.round, s.screen, s.dark && s.inbox.dark, 'json'));
    const way = wayOf(el);
    return items.filter((i) => i.path !== undefined && (i.path === way || way.startsWith(`${i.path}/`) || i.path.startsWith(`${way}/`))).sort((a, b) => Math.abs(a.path!.length - way.length) - Math.abs(b.path!.length - way.length))[0];
  }
}
const versionOf = ({ code, gone, changes }: Version): Version => ({ code, gone, changes });
