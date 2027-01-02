/** What tools/reviews/ answers, as the page reads it. */
import type { Item } from '../src/xray/types';

/** `[template, case, inbox, number, line, detail, number before]` */
export type Place = [number, number, string, number | null, number | null, number, (number | null)?];

export type ProblemState = 'new' | 'queued' | 'sent' | 'working' | 'check' | 'settled';
export type Scope = 'all' | 'template' | 'case';

/** A thing in the email an agent points at, and its number in each inbox of the case it was looked up in. */
export interface ShownItem {
  kind: string;
  name: string;
  line: number | null;
  n: Record<string, number>;
}
export type Area = [number, number, number, number];
export interface ShownMark {
  label: string;
  /** One of these three. A gap has the hits of both its ends. */
  element?: string | number;
  gap?: [string | number, string | number];
  area?: Area;
  at: At;
  hits?: ShownItem[][];
}
export interface ShownPicture {
  file: string;
  label: string;
  marks: { area: Area; label: string }[];
}
/** What an agent shows, in the version (`round`) it was said about. */
export interface Show {
  round: number;
  marks: ShownMark[];
  pictures: ShownPicture[];
}

/** One exact change, as tried in the Inspector. null: it wasn't there, or isn't any more. */
export interface Edit {
  what: 'style' | 'class' | 'attribute' | 'text' | 'removed' | 'code';
  element: string;
  media?: string;
  line?: number;
  property?: string;
  from: string | null;
  to: string | null;
}

/** What words are about: picked by its name after an `@`, or clicked in an email. */
export interface ElementTag extends At {
  kind: 'element';
  round: number;
  n: number | null;
  line: number | null;
  /** `button`, `text`, … */
  what: string;
  name: string;
  html_id?: string;
  box: Area;
}
export type Tag = { kind: 'template'; t: number } | { kind: 'case'; label: string } | { kind: 'inbox'; client: string } | { kind: 'problem'; id: string } | ElementTag;
/** One message of the conversation about the whole review. */
export interface Message {
  id: string;
  who: 'you' | 'agent';
  text: string;
  at: number;
  round: number;
  tags: Tag[];
  /** Their names, for shownUrl. */
  pictures: string[];
  show?: Show;
  from?: At;
  read?: number;
  unread?: boolean;
}

export interface Problem {
  id: string;
  key: string;
  title: string;
  /** Alike ones, in any template or review, have the same name here. */
  group?: string;
  detail?: string;
  rule: string;
  who: 'mahmail' | 'agent' | 'you';
  severity: 'high' | 'medium' | 'low';
  kind: string;
  names: string[];
  details: string[];
  at: Place[];
  /** Where it was when it was sent. */
  before?: Place[];
  /** Where it still is after the fix. */
  left?: Place[];
  state: ProblemState;
  decision: 'fix' | 'fine' | null;
  how?: 'good' | 'fine' | 'gone' | 'old' | 'back';
  created?: number;
  /** When it was settled the last time. */
  settled?: number;
  /** The agent that added it later. */
  by?: string;
  note?: string;
  scope: Scope;
  sync: boolean;
  from?: { t: number; c: number };
  thread: { who: 'you' | 'agent' | 'mahmail'; text: string; at: number; round: number; show?: Show; /** What it says it did. */ answer?: boolean; edits?: Edit[]; tags?: Tag[]; pictures?: string[] }[];
  /** Tried in the Inspector: what is to be changed, exactly. */
  edits?: Edit[];
  tags?: Tag[];
  pictures?: string[];
  /** In a list of reviews, which has no places: on how many it is. */
  screens?: number;
  /** In such a list: the templates it is in, a few. */
  on?: string[];
  /** With the finding itself. */
  show?: Show;
  verdict?: { kind: 'fixed' | 'partly' | 'not' | 'changed' | 'unchanged'; left: number; total: number };
  changed?: { what: string; at: Place[] }[];
  /** Nobody asked for it: it is different since the last fixes. */
  change?: boolean;
  /** By how many px at most; null: not a matter of px. */
  small?: number | null;
  /** New or back since the last fixes. */
  broke?: boolean;
  /** What its rule is about: `gap-below`, `font-size`. */
  prop?: string;
  unread: boolean;
  /** Put off: when it comes back; true: when the person says so. */
  snoozed?: number | true;
  round: number;
  updated: number;
  pin?: { client: string; dark: boolean; x: number; y: number; about?: string };
}

export interface Inbox {
  id: string;
  name: string;
  width: number;
  device: string;
  dark: boolean;
  /** Gmail, Outlook…, and what it is called within that. */
  group?: string;
  short?: string;
}

/** A case's screens: `[look, height, KB in bytes, where Gmail cuts]` per inbox. */
export interface Cell {
  pending?: boolean;
  error?: string;
  same?: boolean;
  s?: Record<string, [string, number, number, number]>;
}

export interface Review {
  id: string;
  project: string;
  agent?: string;
  session?: string;
  closed?: { at: number; /** A newer review of the same emails. */ by?: string };
  rev: number;
  title: string;
  status: 'reviewing' | 'sent' | 'approved';
  round: number;
  rounds: { at: number; summary?: string }[];
  inboxes: Inbox[];
  templates: { name: string; path: string; cases: string[] }[];
  problems: Problem[];
  cells: Record<string, Cell>;
  progress: { done: number; total: number } | null;
  drawing?: boolean;
  approved: number[];
  changesCut?: number;
  talk?: Message[];
  example?: boolean;
  error?: string;
  findings: { title: string; problem?: string }[];
  options: { autoSettle?: boolean };
}

export type Sheet = Pick<Item, 'box' | 'runs' | 'fill' | 'corners' | 'hiddenCorners' | 'border' | 'borderColor'>;
export interface SceneItem {
  n: number;
  kind: string;
  name: string;
  line: number | null;
  html_id?: string;
  box: [number, number, number, number];
  facts: string;
  sheet: Sheet;
  /** Its way down from the body. */
  path?: string;
}
export interface Scene {
  client: string;
  label: string;
  width: number;
  height: number;
  /** A long one comes in pieces this tall. */
  part?: number;
  items: SceneItem[];
  gaps: { from: number; to: number; px: number; axis: 'x' | 'y'; box: [number, number, number, number]; why: string }[];
  /** To the email's two sides. Reviews drawn before v2.11.0 have none. */
  edges?: { n: number; sides: { px: number; side: 'left' | 'right'; quiet: boolean; box: [number, number, number, number] }[] }[];
  notes: string[];
  about?: boolean;
  clip?: { size: number; cut: number | null; rest?: number };
}

/** One screen. */
export interface At {
  t: number;
  c: number;
  client: string;
}

/** A review in short. Its problems have no places, only how many screens (`screens`). */
export interface Brief {
  id: string;
  title: string;
  project: string;
  branch?: string;
  session?: string;
  agent?: string;
  status: Review['status'];
  drawing: boolean;
  closed?: Review['closed'];
  /** Archived, and not through: to send, with its agent. */
  left?: { queued: number; agent: number; sent: number };
  round: number;
  updated: number;
  created: number;
  progress: Review['progress'];
  templates: string[];
  cases: number;
  inboxes: number;
  example?: boolean;
  /** Messages of the agent that weren't seen. */
  news: number;
  talk?: Message[];
  rounds?: { at: number; n: number; summary?: string }[];
  problems: Problem[];
  /** Its agent waits for the person right now, and when it last asked anything. */
  waits: boolean;
  seen: number;
}
