/**
 * The Send page's state: the emails that can be sent (the open design, .eml
 * files added, the .eml files of one folder), the one on screen, and sending.
 *
 * Sending goes through `/api/send` (tools/mail-api.js), which always sends
 * from its verified address. A file's own To/Cc never receive the test; they
 * are one-click suggestions and are kept as `X-Original-To`.
 */
import type { Editor } from 'grapesjs';
import { plural } from '../core/dom';
import { buildEml } from '../eml';
import { getMahState } from '../mah/editor/state';
import { formatAddress, readEmlFile } from '../emlParse';
import { openSendingSettings } from '../sendSettings';
import { isEmail, postSend, sendPause, sendPayload, sendStatus, type SendRequest, type SendStatus } from '../sendTest';
import { pref } from '../settings/preferences';
import { confirm } from '../workspace/ui/kit';
import { pageId } from '../core/daemon';
import { daemonDir, onFolderChange, revive } from '../workspace/daemonFs';
import { eachFew } from '../workspace/fsa';
import { MAX_FOLDER_FILES, canRead, isEmlName, scanFolder, uploadedFolder, type FolderFile } from './folder';
import { DESIGN_ID, SendItem } from './item.svelte';
import { kvGet, kvSet, loadLibrary, removeEml, saveEml } from './library';
import { Recipients, sameAddr } from './recipients.svelte';
import { sourcePieces, type HeaderChange } from './source';

const MAX_FILE = 10 * 1024 * 1024;
const FOLDER_KEY = 'folder';

interface FolderMeta {
  sentAt?: number;
  subject?: string;
}
/** What's remembered about the open folder, by path inside it. */
interface SavedFolder {
  handle: FileSystemDirectoryHandle;
  meta: Record<string, FolderMeta>;
}

/** The open folder; `handle` is missing when it came from a plain file input (not remembered). */
export class OpenFolder {
  state = $state<'scanning' | 'ok' | 'locked' | 'error'>('scanning');
  error = $state('');
  /** There were more files than we list. */
  truncated = $state(false);
  constructor(
    readonly name: string,
    readonly handle?: FileSystemDirectoryHandle,
    readonly meta: Record<string, FolderMeta> = {},
  ) {}
}

/** What stays between two openings of the page. */
export interface SendMemory {
  selected: string;
  /** When each design was sent, by its document. */
  designSentAt?: Record<string, number>;
}

const addressOf = (from: string) => (from.match(/<([^>]+)>/)?.[1] || from).trim();
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export class Sender {
  readonly recipients = new Recipients();
  readonly design: SendItem;
  readonly #openedAt = new Date();
  #editor: Editor;
  #memory: SendMemory;
  #closed = false;
  /** The document `design` stands for. */
  #doc = '';

  server = $state.raw<SendStatus>({ enabled: true, from: '' });
  /** Files added, newest first. */
  library = $state.raw<SendItem[]>([]);
  folder = $state.raw<OpenFolder | null>(null);
  inFolder = $state.raw<SendItem[]>([]);
  readonly items = $derived.by(() => [this.design, ...this.library, ...this.inFolder]);

  selected = $state.raw<SendItem>(undefined as unknown as SendItem);
  view = $state<'source' | 'preview'>('preview');
  readonly ticked = $derived(this.items.filter((it) => it.ticked));
  /** What Send sends: the ticked emails in list order, or the open one. */
  readonly batch = $derived(this.ticked.length ? this.ticked : [this.selected]);
  readonly ready = $derived(this.batch.filter((it) => it.sendable));
  readonly canSend = $derived(this.recipients.valid && this.ready.length > 0);

  /** `n` of `total` is on its way. */
  progress = $state.raw<{ n: number; total: number } | null>(null);
  /** Just sent: the button says so for a moment. */
  done = $state(false);
  note = $state.raw<{ text: string; kind: 'ok' | 'error' } | null>(null);
  /** The server has no key (the portable package ships without one). */
  needsSetup = $state(false);
  #busy = false;

  /** The open email as it will go out. */
  readonly source = $derived.by(() => {
    const it = this.selected;
    const c = it.compiled;
    if (!c) return [];
    if (!it.isDesign) return sourcePieces(it.source, this.#changesFor(it));
    const to = this.recipients.to.join(', ') || '(add an address)';
    return sourcePieces(buildEml(c.html, { from: this.server.from || 'sender', to, subject: it.subjectLine, text: c.text }, this.#openedAt, c.inline as any));
  });

  constructor(editor: Editor, memory: SendMemory) {
    this.#editor = editor;
    this.#memory = memory;
    this.#doc = this.#openDoc();
    this.design = new SendItem({ id: DESIGN_ID, name: 'This design', size: 0, addedAt: 0, raw: null, sentAt: memory.designSentAt?.[this.#doc] });
    this.selected = this.design;
  }

  /** Read what's there: the server, the library, the folder from last time. */
  async start() {
    const wanted = this.#memory.selected;
    const [server, stored] = await Promise.all([sendStatus(), loadLibrary()]);
    if (this.#closed) return;
    this.server = server;
    this.needsSetup = !server.enabled;
    this.library = [...this.library, ...stored.filter((r) => !this.library.some((it) => it.id === r.id)).map((r) => this.#item(new SendItem(r)))];
    const compiled = this.#compileDesign();
    if (this.selected === this.design) this.select(this.items.find((it) => it.id === wanted) ?? this.design);
    // Listed again if the browser still allows it, else one click to reconnect.
    const saved = await kvGet<SavedFolder>(FOLDER_KEY);
    if (this.#closed) return;
    if (saved) saved.handle = revive(saved.handle) ?? (undefined as never);
    if (saved?.handle && !this.folder) await this.#reopen(saved, wanted);
    await compiled;
  }
  async #reopen(saved: SavedFolder, wanted: string) {
    this.folder = new OpenFolder(saved.handle.name, saved.handle, saved.meta || {});
    await this.rescan();
    const last = this.selected === this.design && wanted !== DESIGN_ID ? this.inFolder.find((it) => it.id === wanted) : undefined;
    last && !this.#closed && this.select(last);
  }
  stop() {
    this.#closed = true;
    this.#follow();
  }

  say(text = '', kind: 'ok' | 'error' = 'error') {
    this.note = text ? { text, kind } : null;
  }

  async setUp() {
    if (!(await openSendingSettings()) || this.#closed) return;
    this.server = await sendStatus();
    this.needsSetup = !this.server.enabled;
    this.server.enabled && this.say(`Sending from ${this.server.from}.`, 'ok');
  }

  /* ---------- the emails ---------- */

  #item(item: SendItem) {
    item.parse();
    this.recipients.learn(item.people);
    return item;
  }

  #openDoc() {
    return getMahState(this.#editor)?.doc ?? '';
  }

  #compiling: Promise<void> | null = null;
  /** The open design, subject and body from the same document: again when another one was opened since. */
  async #compileDesign(): Promise<void> {
    const doc = this.#openDoc();
    if (doc !== this.#doc) {
      this.#doc = doc;
      this.#compiling = null;
      this.design.subject = this.design.compiled = this.design.error = this.design.sendError = undefined;
      this.design.sentAt = this.#memory.designSentAt?.[doc];
    }
    await (this.#compiling ??= sendPayload(this.#editor, []).then(
      ({ subject, html, text, inline }) => {
        if (this.#doc !== doc || this.#openDoc() !== doc) return;
        this.design.compiled = { subject, html, text, inline, attachments: [], from: null, to: [], cc: [], replyTo: [] };
      },
      () => {
        if (this.#doc === doc) this.design.error = 'This design couldn’t be compiled.';
      },
    ));
    if (!this.#closed && this.#openDoc() !== this.#doc) await this.#compileDesign();
  }

  select(item: SendItem) {
    this.selected = item;
    this.#memory.selected = item.id;
    this.#busy || this.say();
  }

  async addFiles(files: File[]) {
    const skipped: string[] = [];
    const added: SendItem[] = [];
    for (const file of files) {
      if (!isEmlName(file.name) && file.type !== 'message/rfc822') {
        skipped.push(`${file.name} isn’t an .eml file`);
        continue;
      }
      if (file.size > MAX_FILE) {
        skipped.push(`${file.name} is over 10 MB`);
        continue;
      }
      const item = this.#item(new SendItem({ id: newId(), name: file.name, raw: await readEmlFile(file), size: file.size, addedAt: Date.now() }));
      await saveEml(item.stored());
      this.library = [item, ...this.library];
      added.push(item);
    }
    // Several at once: ticked, ready to send together.
    if (added.length > 1) added.forEach((it) => (it.ticked = true));
    added[0] && this.select(added[0]);
    skipped.length && this.say(`${skipped.join('. ')}.`);
  }

  async removeFile(item: SendItem) {
    await removeEml(item.id);
    this.library = this.library.filter((it) => it !== item);
    item === this.selected && this.select(this.design);
  }

  setSubject(item: SendItem, text: string | undefined) {
    const line = text?.replace(/\s+/g, ' ').trim();
    item.subject = line === item.original ? undefined : line;
    this.#persist(item);
  }

  /** Keep a subject change or send time: in the library, or in the folder's notes. */
  #persist(item: SendItem) {
    if (item.isDesign) {
      if (item.sentAt) this.#memory.designSentAt = { ...this.#memory.designSentAt, [this.#doc]: item.sentAt };
      return;
    }
    if (item.path === undefined) return void saveEml(item.stored());
    const f = this.folder;
    if (!f) return;
    const { sentAt, subject } = item;
    if (sentAt || subject !== undefined) f.meta[item.path] = { sentAt, subject };
    else delete f.meta[item.path];
    this.#saveFolder(f);
  }

  /* ---------- ticking ---------- */

  #anchor?: SendItem;
  tick(items: SendItem[], on: boolean) {
    items.forEach((it) => (it.ticked = on));
  }
  /** Tick or untick; `range` (Shift) does the run from the last one ticked. */
  toggle(item: SendItem, range = false) {
    const on = !item.ticked;
    const all = this.items;
    if (range && this.#anchor && all.includes(this.#anchor)) {
      const [a, b] = [all.indexOf(this.#anchor), all.indexOf(item)].sort((x, y) => x - y);
      this.tick(all.slice(a, b + 1), on);
    } else item.ticked = on;
    this.#anchor = item;
  }

  /* ---------- the folder ---------- */

  #saveFolder(f: OpenFolder) {
    return f.handle && kvSet(FOLDER_KEY, { handle: f.handle, meta: f.meta } satisfies SavedFolder);
  }

  /** Swap in a fresh listing, keeping ticks (and anything parsed) for files that didn't change. */
  async #applyScan(f: OpenFolder, found: FolderFile[]) {
    const old = new Map(this.inFolder.map((it) => [it.path!, it]));
    const next: SendItem[] = new Array(found.length);
    await eachFew(found.entries(), async ([at, { path, size, modified, file }]) => {
      const prev = old.get(path);
      if (prev && prev.modified === modified && prev.size === size) {
        next[at] = prev;
        return;
      }
      const big = size > MAX_FILE;
      const item = new SendItem({ id: `dir:${path}`, name: path, raw: big ? '' : await readEmlFile(await file()), size, addedAt: modified, ...f.meta[path] });
      item.path = path;
      item.modified = modified;
      item.ticked = !!prev?.ticked;
      if (big) item.error = 'Over 10 MB.';
      next[at] = this.#item(item);
    });
    if (this.folder !== f) return;
    f.truncated = found.length >= MAX_FOLDER_FILES;
    f.state = 'ok';
    this.inFolder = next;
    if (!this.items.includes(this.selected)) this.select(next.find((it) => it.path === this.selected.path) ?? this.design);
  }

  #followed?: FileSystemDirectoryHandle;
  #unfollow = () => undefined as void;
  /** The app's server tells when something in the folder changes. */
  #follow(handle?: FileSystemDirectoryHandle) {
    if (handle === this.#followed) return;
    this.#followed = handle;
    this.#unfollow();
    this.#unfollow = onFolderChange(handle ?? null, pageId, ({ paths, git }) => {
      if (git || (paths.length && !paths.some((p) => isEmlName(p) || !/\.\w+$/.test(p)))) return;
      // While emails go out the list stays as it is.
      if (this.#busy) this.#missed = true;
      else void this.rescan();
    });
  }
  #missed = false;

  #scanning: Promise<void> | null = null;
  /** List the folder again; `ask` (from a click) may bring up the browser's permission prompt. */
  rescan(ask = false) {
    return (this.#scanning ??= this.#scan(ask).finally(() => (this.#scanning = null)));
  }
  async #scan(ask: boolean) {
    const f = this.folder;
    if (!f?.handle) return;
    this.#follow(f.handle);
    try {
      if (!(await canRead(f.handle, ask))) {
        f.state = 'locked';
        return;
      }
      f.state = 'scanning';
      await this.#applyScan(f, await scanFolder(f.handle));
    } catch (err: any) {
      f.state = 'error';
      f.error = `Couldn’t read the folder: ${err?.message || err}`;
    }
    // Another folder was opened meanwhile.
    if (this.folder !== f) await this.#scan(ask);
  }
  /** Back from the file manager: pick up new and changed files. */
  onFocus() {
    if (this.folder?.handle && !daemonDir(this.folder.handle) && this.folder.state === 'ok' && !this.#busy) void this.rescan();
  }

  async openFolder(handle: FileSystemDirectoryHandle) {
    const same = this.folder?.handle && (await (this.folder.handle as any).isSameEntry?.(handle));
    if (!same) {
      this.closeFolder();
      this.folder = new OpenFolder(handle.name, handle);
      await this.#saveFolder(this.folder);
    }
    await this.rescan(true);
  }
  /** A folder upload (browsers without the folder picker): read once. */
  async uploadFolder(files: File[]) {
    if (!files.length) return;
    const { name, found } = uploadedFolder(files);
    this.closeFolder();
    this.folder = new OpenFolder(name);
    await this.#applyScan(this.folder, found);
  }
  /** Take it off the list; the files stay on disk. */
  closeFolder() {
    this.#follow();
    this.folder = null;
    this.inFolder = [];
    void kvSet(FOLDER_KEY, undefined);
    this.selected.path !== undefined && this.select(this.design);
  }

  /* ---------- sending ---------- */

  /** Header lines this send rewrites in the file. */
  #changesFor(item: SendItem): HeaderChange[] {
    const c = item.compiled!;
    const to = this.recipients.to;
    const out: HeaderChange[] = [];
    const from = addressOf(this.server.from);
    if (from && c.from && !sameAddr(c.from.address, from)) out.push({ name: 'From', value: formatAddress({ name: c.from.name, address: from }) });
    const fileTo = c.to.map((a) => a.address);
    const same = fileTo.length === to.length && fileTo.every((a, n) => sameAddr(a, to[n]));
    if (!same) out.push({ name: 'To', value: to.length ? to.join(', ') : undefined });
    c.cc.length && out.push({ name: 'Cc' });
    out.push({ name: 'Bcc' });
    item.changed && out.push({ name: 'Subject', value: item.subject });
    !same && fileTo.length && out.push({ name: 'X-Original-To', value: item.people.map((a) => a.address).join(', ') });
    return out;
  }

  #payload(item: SendItem): SendRequest {
    const c = item.compiled!;
    const payload: SendRequest = { to: this.recipients.to, subject: item.subjectLine || '(no subject)', html: c.html, text: c.text || undefined, inline: c.inline };
    if (item.isDesign) return payload;
    return {
      ...payload,
      attachments: c.attachments,
      replyTo: c.replyTo.map((a) => a.address),
      fromName: c.from?.name || undefined,
      originalTo: item.people.map((a) => a.address),
    };
  }

  /** Every email of the batch, in turn, to everyone in To. */
  async send() {
    const r = this.recipients;
    r.commit();
    if (this.#busy || !r.valid) return;
    this.#busy = true;
    try {
      if (this.batch.includes(this.design)) await this.#compileDesign();
      const ready = this.ready;
      if (ready.length && (await this.#agreed(ready.length))) await this.#sendAll(ready);
    } finally {
      this.#busy = false;
      this.progress = null;
      if (this.#missed) void this.rescan();
      this.#missed = false;
    }
  }

  async #agreed(emails: number) {
    const people = this.recipients.to.length;
    const over = pref('sendAskOver');
    if (!over || emails * people <= over) return true;
    return confirm('Send them all?', `${plural(emails, 'email')} to ${plural(people, 'address', 'addresses')}: ${emails * people} messages.`, 'Send');
  }

  async #sendAll(ready: SendItem[]) {
    this.done = false;
    this.say();
    const total = ready.length;
    const many = total > 1;
    const id = many ? `b${newId()}` : '';
    const sent: SendItem[] = [];
    const failed: SendItem[] = [];
    let stopped = '';
    let delivered = this.recipients.to;
    for (let n = 0; n < total; n++) {
      const item = ready[n];
      this.progress = { n: n + 1, total };
      if (n) await sendPause();
      const res = await postSend(this.#payload(item), id);
      if (res.ok) {
        delivered = res.to;
        item.sentAt = Date.now();
        item.sendError = undefined;
        this.#persist(item);
        sent.push(item);
        continue;
      }
      item.sendError = res.error;
      failed.push(item);
      // Limits, setup and network problems fail the rest too; a bad email only fails itself.
      if (res.status !== 400 && res.status !== 413) {
        stopped = res.error;
        break;
      }
    }
    if (sent.length) this.recipients.remember(delivered);
    // What failed stays ticked to retry; when all went, the ticks stay for the next address.
    if (failed.length && many) this.items.forEach((it) => (it.ticked = ready.includes(it) && !sent.includes(it)));
    const who = delivered.length > 2 ? `${delivered.length} people` : delivered.join(' and ');
    if (!sent.length) this.say(many ? `Nothing sent. ${failed[0].sendError}` : failed[0].sendError);
    else if (!failed.length) this.say(many ? `Sent ${sent.length} emails to ${who}` : `Sent to ${who}`, 'ok');
    else if (stopped) this.say(`Sent ${sent.length} of ${total}, then stopped: ${stopped}`);
    else this.say(`Sent ${sent.length} of ${total}. ${failed.map((it) => `${it.name}: ${it.sendError}`).join(' ')}`);
    if (failed.length) return;
    this.done = true;
    setTimeout(() => (this.done = false), 1600);
  }

  /** Why Send does nothing, or what it will do. */
  readonly sendTitle = $derived.by(() => {
    const r = this.recipients;
    if (!this.ready.length) return this.batch[0]?.error || 'Nothing to send';
    if (!r.all.length) return 'Add an address first';
    if (!r.valid) return `Fix ${r.all.filter((a) => !isEmail(a)).join(', ')}: not an address`;
    const left = this.batch.length - this.ready.length;
    const what = this.batch.length > 1 ? `${this.ready.length} emails${left ? ` (${left} can’t be sent)` : ''} ` : '';
    return `Send ${what}to ${r.all.join(', ')} from ${this.server.from}  (Ctrl+Enter)`;
  });
}
