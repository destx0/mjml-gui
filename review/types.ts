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

export interface Problem {
  id: string;
  key: string;
  title: string;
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
  how?: 'good' | 'fine' | 'gone' | 'old';
  note?: string;
  scope: Scope;
  sync: boolean;
  from?: { t: number; c: number };
  thread: { who: 'you' | 'agent' | 'mahmail'; text: string; at: number; round: number; show?: Show; /** What it says it did. */ answer?: boolean }[];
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
  message: string;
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

export interface Brief {
  id: string;
  title: string;
  status: string;
  round: number;
  updated: number;
  templates: number;
  waiting: number;
}
