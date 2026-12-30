/**
 * Template languages (Velocity today; Handlebars, Liquid… later) plug into the
 * editor through this interface: how to find their syntax in the source, how to
 * describe a directive on the canvas, and how to render with sample data.
 */

/** The text of a file a template asks for (`#parse`, `#include`), or undefined when it isn't there. */
export type IncludeFiles = (path: string) => string | undefined;

export type TokenKind =
  /** `#if(…)`, `#end`, `#set(…)`, `#myMacro(…)` */
  | 'directive'
  /** `## …`, `#* … *#` */
  | 'comment'
  /** `$name`, `${name}`, `$!name.method(…)` */
  | 'reference'
  /** `{{name}}`: a component's prop, or another tool's code (never filled in) */
  | 'token'
  /** Unparsed block, e.g. `#[[ … ]]#` */
  | 'literal'
  /** Anything else */
  | 'text';

export interface TemplateToken {
  kind: TokenKind;
  text: string;
  start: number;
  end: number;
  /** Directive name (`if`, `foreach`, a macro name…). */
  name?: string;
}

/** What a block-level directive does, for labels, colors and pairing. */
export type MarkerRole =
  | 'open' // #if, #foreach, #macro, #define
  | 'branch' // #elseif, #else
  | 'close' // #end
  | 'statement' // #set, #parse, #stop, macro calls…
  | 'comment'
  | 'output'; // a reference or text printed between elements

export interface MarkerInfo {
  role: MarkerRole;
  /** Short keyword shown on the chip, e.g. `#if`, `#foreach`, `$`. */
  keyword: string;
  /** The rest, e.g. `$lead.Country == "US"`. */
  detail: string;
  /** Kind used for coloring: if | loop | set | macro | comment | output | other. */
  family: 'if' | 'loop' | 'set' | 'macro' | 'comment' | 'output' | 'other';
}

export interface TemplateSnippet {
  id: string;
  label: string;
  /** Markers, in order, that the snippet inserts. */
  markers: string[];
  /** Index of the marker to select after inserting. */
  select?: number;
}

/** Operators of the visual condition builder. */
export type ConditionOp = 'equalsIgnoreCase' | '==' | '!=' | 'truthy' | 'falsy' | '>' | '<' | 'contains';

/** One row of a visual condition: `variable op value`, joined to the row before by `join`. */
export interface ConditionRow {
  /** Data path without the sigil, e.g. `lead.Country`. */
  variable: string;
  op: ConditionOp;
  /** Ignored for `truthy` and `falsy`. */
  value: string;
  /** How this row joins the one before it (ignored on the first row). */
  join: 'and' | 'or';
}

/** A loop the builder can edit: `item` over the list at `list`. */
export interface LoopSpec {
  item: string;
  list: string;
}

/**
 * Directives the visual builders understand. `parse*` returns null for code
 * a builder can't show exactly (that stays editable as code).
 */
export interface TemplateGrammar {
  /** The condition of an `#if` / `#elseif` directive, as rows. */
  parseCondition(code: string): ConditionRow[] | null;
  /** `code` (an `#if` / `#elseif` directive) with its condition replaced. */
  formatCondition(code: string, rows: ConditionRow[]): string;
  parseLoop(code: string): LoopSpec | null;
  formatLoop(code: string, loop: LoopSpec): string;
}

export interface TemplateLanguage {
  id: string;
  label: string;
  /** Fast pre-check: whether `src` may contain template syntax (avoids false hits on hex colors, etc.). */
  hasSyntax?(src: string): boolean;
  /** Split source text into template tokens (never throws). */
  lex(src: string): TemplateToken[];
  /** Describe one marker's text (a directive, comment or output). */
  describe(text: string): MarkerInfo;
  /** Render a compiled email with sample data. Throws on template errors. */
  /** `files`: what `#parse` and `#include` bring in; without it they show as code. */
  render(html: string, data: Record<string, any>, files?: IncludeFiles): string;
  /** Variables the template reads, as paths (`lead.FirstName`, `items`…), for sample data. */
  variables(src: string): string[];
  /** Insert-panel snippets ("#if", "#foreach"…). */
  snippets: TemplateSnippet[];
  /** Wrap a block in a condition / loop (Design panel actions). */
  wrap: { condition: [string, string]; loop: [string, string] };
  /** Extra branches of a condition (Design panel "+ elseif" / "+ else"). */
  branches?: { elseif: string; else: string };
  /** Condition / loop grammar for the visual builders (code-only without it). */
  grammar?: TemplateGrammar;
}
