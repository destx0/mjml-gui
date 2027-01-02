/**
 * The Inspector, for the editor and Studio alike: the email as it is written
 * (its tags, conditions and stylesheets), with the elements on screen that
 * come from it. What is on screen is never read for a value that is in the
 * code, only for what an inbox made of it.
 */
import type { SourceEdit } from '../htmlTools/devtools/sourcePatch';

export type { SourceEdit };

export interface INode {
  /** The same through edits, as long as it is the same tag. */
  key: string;
  /** `code`: Velocity (`#if($vip)`) or an Outlook condition, as written. */
  kind: 'element' | 'code';
  /** `td`, `Card`, `#if($vip)`. */
  tag: string;
  attrs: INodeAttr[];
  /** Its words, when it holds nothing but text. */
  text: string;
  parent: INode | null;
  children: INode[];
  /** Why it can't be changed here. */
  locked?: string;
  /** The email has no element for it (a component where it is used): attributes, but no style of its own. */
  bare?: boolean;
  /** 1-based, in the file it is in. */
  line?: number;
  /** The adapter's own. */
  ref: unknown;
}

export interface INodeAttr {
  name: string;
  /** null: a name alone (`no-stack`). */
  value: string | null;
}

export interface Span {
  start: number;
  end: number;
}

/** A declaration as written. */
export interface IDecl {
  name: string;
  /** As written: `var(--navy)`. */
  value: string;
  important: boolean;
  /** Turned off (in a comment). */
  off: boolean;
  /** What the browser gets: `#303940`. Undefined: nothing (turned off). */
  final?: string;
  /** In its block's text. Undefined: another place writes it (`@include`), shown only. */
  at?: Span & { valueStart: number; valueEnd: number };
  /** Where it comes from, if not from this rule. */
  from?: Place;
}

export interface Place {
  path: string;
  start: number;
  end: number;
  line: number;
}

export interface IRule {
  key: string;
  /** Empty for an element's own style. */
  selector: string;
  /** `@media (max-width: 600px)`, outermost first. */
  media: string[];
  /** The file and where in it; '' is the email itself. Undefined for an element's own style. */
  place?: Place;
  /** What is between its brackets. Undefined: written by a loop or a tool, shown only. */
  block?: Span & { path: string };
  decls: IDecl[];
  order: number;
}

/** The email as a browser builds it (pageTree.ts). */
export interface PageTree {
  /** The `nth` element of a node (a loop makes several). */
  of(n: INode, nth?: number): Element | null;
  nodeOf(el: Element): INode | undefined;
  /** Every node `selector` is for; undefined: it can't be read. */
  named(selector: string): Set<INode | undefined> | undefined;
  /** Every element `selector` is for; undefined: it can't be read. */
  all(selector: string): Set<Element> | undefined;
  has(n: INode): boolean;
  /** A stylesheet of the page has this rule: the condition around it let it through. */
  writes(selector: string, body: string): boolean;
}

export interface InspectDoc {
  roots: INode[];
  /** In reading order. */
  nodes: INode[];
  byKey: Map<string, INode>;
  rules: IRule[];
  /** A rule in `@media` wins over an element's own style (.mah says so when it compiles). */
  mediaWins: boolean;
  /** Whether `selector` (one, no list) is for a node; `at`: for that element of it in `page`. */
  test(selector: string): (n: INode, at?: Element | null) => boolean;
  /** As a browser builds it. */
  page?: PageTree;
  /** What was open or picked in the reading before, by its key there. */
  carry?(before: InspectDoc): (key: string) => string | undefined;
  /** A file of `rules`, as it was read. */
  file(path: string): string;
}

export interface InspectHost {
  /** Asked again after every change; null: nothing to inspect. */
  read(): InspectDoc | null;
  /** What is on screen of a node (a loop makes several; a branch not taken none). */
  els(n: INode): Element[];
  nodeOf(el: Element | null): INode | null;
  win(): (Window & typeof globalThis) | null;
  /** An element's own style as written. */
  styleOf(n: INode): string;
  /** Each is one undo step; resolves with why it wasn't written. */
  writeStyle(n: INode, css: string): Promise<string | void>;
  writeAttr(n: INode, name: string, value: string | null): Promise<string | void>;
  writeFile(path: string, edits: SourceEdit[]): Promise<string | void>;
  /** All its words, to type in: `text` is cut short. Undefined: not here. */
  textOf?(n: INode): string | undefined;
  /** Its words can be typed here. */
  writeText?(n: INode, text: string): Promise<string | void>;
  remove(n: INode): Promise<string | void>;
  undo(): void;
  redo(): void;
  /** Shows it in the code. */
  openNode(n: INode): void;
  openPlace(at: Place): void;
  /** Chosen here: the page follows. */
  picked(n: INode | null, el: Element | null): void;
  /** How the inbox on screen is called; '' where the email is shown as it is. */
  inbox(): string;
  /** `.mah` is compiled first: what the compiler sees to isn't an inbox's trouble. */
  mah: boolean;
  /** Beside no code and no DevTools (Review): a place in the code is only named. */
  apart?: boolean;
  /** The page is drawn again a moment after a change: until then it shows what was tried. */
  settles?: boolean;
  /** The project's colours and fonts, for the lists. `path`: a stylesheet, which can name its variables. */
  colors(path?: string): { name?: string; value: string }[];
  fonts(): string[];
  /** Opens Compatibility at a feature. */
  guide?(slug: string): void;
  say(text: string): void;
}
