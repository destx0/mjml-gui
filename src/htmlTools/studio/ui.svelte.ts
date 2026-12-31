/**
 * What Studio's page shows. The controllers write it (each in its own
 * `paint…`), the views in `view/` read it, and call `act` for everything a
 * click does. The code, the previews, the file tree and the Inspector draw
 * themselves: their elements are in `els`, or handed over to be put in place.
 */
import { untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import type { Findings } from '../../clientPreview/draw';
import type { CodePaneMode } from '../../codeEditor/codePane';
import type { SummaryInfo } from '../renderCache';
import type { PageSettings } from '../store';
import type { ToolId } from '../toolsInfo';
import type { Pane } from './dataController';
import type { Versions } from '../../versions/controller';
import { type PaneId, clientsDock } from './panes';
import type { DrawerView, Prefs, XrayLayer, XraySet } from './types';

/** Everything a button of the page does. */
export interface StudioActs {
  close: () => void;
  home: () => void;
  appMenu: (anchor: HTMLElement) => void;
  sync: () => void;
  save: () => void;
  send: () => void;
  copyOutput: () => void;
  downloadOutput: () => void;
  shareReview: () => void;
  addMenu: (anchor: HTMLElement) => void;
  addFiles: () => void;
  newFile: () => void;
  example: () => void;
  openFolder: () => void;
  closeFolder: () => void;
  reconnect: () => void;
  branches: (anchor: HTMLElement) => void;
  saveVersion: () => void;
  /** The graph with the versions of one file. */
  showFile: (path: string) => void;
  drawerView: (view: DrawerView) => void;
  codeMode: (mode: CodePaneMode) => void;
  toggleWrap: () => void;
  addMissing: () => void;
  format: () => void;
  backToEmail: () => void;
  view: (view: PageSettings['view']) => void;
  rerender: () => void;
  toggleDark: () => void;
  /** One: this client. All: shown or not. */
  client: (id: string) => void;
  emulatorSettings: (setting?: string) => void;
  checkWorker: () => void;
  toggleRight: () => void;
  /** The inboxes: a card over the preview, or a panel at its right. */
  toggleClientsPlace: () => void;
  toggleLeft: () => void;
  toggleDrawer: () => void;
  zoom: (dir: 1 | -1) => void;
  resetZoom: () => void;
  resetWidth: () => void;
  toolsFold: () => void;
  tool: (id: ToolId) => void;
  allTools: () => void;
  char: (id: keyof PageSettings['chars']) => void;
  stepCase: (dir: 1 | -1) => void;
  revealCase: () => void;
  caseData: () => void;
  findings: () => void;
  scrollSync: () => void;
  widthRuler: () => void;
  xray: () => void;
  xraySet: (set: XraySet) => void;
  xrayLayer: (layer: XrayLayer) => void;
  resize: (what: PaneId, from: number, by: number) => void;
  resized: (what: PaneId, reset?: boolean) => void;
}

export interface ClientRow {
  id: string;
  group: string;
  name: string;
  title: string;
  /** Shown in All. */
  ticked: boolean;
  /** It couldn't be drawn. */
  failed: boolean;
  /** Drawn by the Windows worker. */
  real: boolean;
}

/** Elements the controllers draw into, there once the page is mounted. */
export interface StudioEls {
  root: HTMLElement;
  tree: HTMLElement;
  code: HTMLElement;
  /** The test data panel, in the code's place. */
  caseView: HTMLElement;
  center: HTMLElement;
  stage: HTMLElement;
  slots: HTMLElement;
}

export class StudioUi {
  /** Kept on this computer; changed in place by the controllers. */
  prefs: Prefs;
  settings: PageSettings;
  readonly act: StudioActs;
  readonly els = {} as StudioEls;
  /** Panels and buttons made elsewhere, by where they go. */
  parts = $state.raw<Partial<Record<'outline' | 'search' | 'grips' | 'compat' | 'errors' | 'inspect', HTMLElement>>>({});

  constructor(prefs: Prefs, settings: PageSettings, act: StudioActs) {
    this.prefs = $state(prefs);
    this.settings = $state(settings);
    this.act = act;
    this.mode = prefs.mode;
  }

  /* ---------- the header ---------- */
  file = $state.raw<{ dir: string; name: string; dirty: boolean } | null>(null);
  /** The open folder's name; '' without one. */
  folder = $state('');
  save = $state<'saved' | 'dirty' | 'saving'>('saved');
  syncing = $state(false);
  /** There is an output to copy, download or send. */
  ready = $state(false);
  copied = $state(false);
  canSend = $state(false);

  /* ---------- the drawer ---------- */
  /** Split has little room: it remembers its own. */
  get drawerOn() {
    return this.mode === 'split' ? this.prefs.drawerSplit : this.prefs.drawer;
  }
  set drawerOn(on: boolean) {
    this.mode === 'split' ? (this.prefs.drawerSplit = on) : (this.prefs.drawer = on);
  }
  files = $state.raw({ total: 0, inFolder: 0, unsaved: 0 });
  /** A folder to allow access to again. */
  pending = $state('');
  /** What Changes and Graph show. */
  versions = $state.raw<Versions | null>(null);
  /** null: no versions here. */
  branch = $state<string | null>(null);
  changes = $state(0);

  /* ---------- the code ---------- */
  mode = $state<CodePaneMode>('input');
  pane = $state<Pane>('doc');
  /** Test data or the image map instead of the email: what is open, and what is wrong with it. */
  crumb = $state.raw<{ email: string; file: string; error: string } | null>(null);
  caseShown = $state(false);
  missing = $state.raw({ count: 0, title: '' });
  canFormat = $state(false);

  /* ---------- the preview ---------- */
  /** Nothing is open. */
  empty = $state(true);
  dragging = $state(false);
  clients = $state.raw<ClientRow[]>([]);
  /** The window's width. */
  room = $state(globalThis.innerWidth || 1280);
  /** How wide the inboxes are at the right; null: they aren't there (`panes.ts`). */
  get clientsDock() {
    return this.prefs.codeFull ? null : clientsDock(this, this.room);
  }
  /** Where one was in the inboxes, the same in the card and the panel: a brand looked at, what is unfolded, how far down. */
  clientsAt = $state<{ browsed: { group: string; from: string } | null; chars: boolean; top: number }>({ browsed: null, chars: false, top: 0 });
  summary = $state.raw<SummaryInfo | null>(null);
  findings = $state.raw<{ client: string; found: Findings | null } | null>(null);
  worker = $state.raw({ state: 'unknown', text: '', title: '', busy: false });
  /** Bytes in and out, and what each tool changed. */
  size = $state.raw<{ input: number; output: number | null; steps: Partial<Record<ToolId, string>> } | null>(null);
  /** A file changed on disk under unsaved edits. */
  conflict = $state.raw<{ text: string; theirs?: string; useDisk: () => void; keepMine: () => void } | null>(null);

  /* ---------- the status bar ---------- */
  message = $state.raw<{ text: string; state: '' | 'ok' | 'error' }>({ text: '', state: '' });
  /** The case shown; 'add': Velocity in the email, and no data for it yet. */
  case = $state.raw<{ name: string; at: number; of: number; title: string; failed: boolean } | 'add' | null>(null);
  client = $state.raw<{ text: string; media: string; title: string; own: number | null }>({ text: '', media: '', title: '', own: null });
  gripsOn = $state(false);
  /** The Inspector is open: the code and the preview stay where they are, until Sync is clicked or it closes. */
  syncPaused = $state(false);
  /** Do the code and the preview scroll together right now? */
  get scrollsTogether(): boolean {
    return this.prefs.scrollSync && !this.syncPaused;
  }
  flipSync() {
    this.prefs.scrollSync = !this.scrollsTogether;
    this.syncPaused = false;
  }
  zoom = $state.raw<{ label: string; title: string; fit: boolean; out: boolean; in: boolean } | null>(null);

  /** `{@attach ui.el('stage')}`: this element is that one. */
  el =
    (name: keyof StudioEls): Attachment<HTMLElement> =>
    (node) => {
      this.els[name] = node;
    };
}

/** Puts an element made elsewhere inside this one. */
export const holds =
  (child: HTMLElement | undefined): Attachment<HTMLElement> =>
  (node) => {
    if (child) node.append(child);
  };

/** The inboxes' scroller: as far down as the one before it was (the card, the panel). */
export const keepsPlace =
  (ui: StudioUi): Attachment<HTMLElement> =>
  (node) => {
    node.scrollTop = untrack(() => ui.clientsAt.top);
    const note = () => void (ui.clientsAt.top = node.scrollTop);
    node.addEventListener('scroll', note, { passive: true });
    return () => node.removeEventListener('scroll', note);
  };
