/**
 * Between the embedded DevTools (chii's frontend, in its own frame) and
 * chobitsu (in the inspected preview frame): relays the protocol's messages
 * both ways, and on the way
 *
 * - writes edits back to the code: a style, attribute, text, removal or
 *   Edit as HTML made in DevTools is captured (what the command changed in
 *   the frame's DOM, through a MutationObserver) and patched into the
 *   email's source by sourcePatch.ts;
 * - serves the `<style>` rules itself (chobitsu shows them read-only, and
 *   not those in @media), so they can be edited and written back too;
 * - shows the code of what is picked (a click in the preview, a node in
 *   Elements) in the editor;
 * - hides the preview's own `data-el-path` attributes from DevTools, and
 *   shows `cid:logo` where the preview draws a stand-in for it.
 *
 * It never forks either library: chobitsu is reached through its public API
 * (`sendRawMessage`, `setOnMessage`, `domain('DOM').getNode`), the frontend
 * through postMessage.
 */
import { cidsShown } from '../../placeholder';
import { Chobitsu, MutationCapture, taggedElement } from './iframeBridge';
import { EL_PATH_ATTR, SourceIndex, SourceTagRecord, recordFor, reindex, scanSource, stripElPaths } from './sourceTag';
import {
  DeclChange,
  PatchResult,
  RuleTarget,
  SourceEdit,
  applyEdit,
  diffDecls,
  normMedia,
  normSelector,
  parseDecls,
  patchAttribute,
  patchInlineStyle,
  patchOuterHTML,
  patchRemoveNode,
  patchStyleRule,
  patchTextContent,
  splitSelectorList,
  unprefixSelector,
} from './sourcePatch';

export interface BridgeTarget {
  win: Window;
  doc: Document;
  chobitsu: Chobitsu;
  /** The index the frame's `data-el-path`s were made with; null when a `writer` takes the edits. */
  index: SourceIndex | null;
}

/**
 * Takes the edits instead of the email's source: the canvas writes them into
 * its components. Each answers why an edit wasn't written, or nothing.
 */
export interface EditWriter {
  style(el: Element, changes: DeclChange[]): string | void;
  /** `after` null: removed. */
  attribute(el: Element, name: string, after: string | null, before: string | null): string | void;
  /** Text (or a tag inside a text) of `parent` changed in the frame. */
  text(parent: Element): string | void;
  /** Removes `el` itself; the frame still has it. */
  remove(el: Element): string | void;
  /** An attribute as DevTools shows it; null: not at all. */
  shown(node: Node | null, name: string, value: string): string | null;
  /** Rules DevTools doesn't list: the editor's own. */
  ownRule(selector: string): boolean;
}

export interface BridgeHost {
  /** The email's source in the editor now. */
  source(): string;
  /** Applies edits in turn (each against the text the one before left), as one undo step. False: it couldn't. */
  applyEdits(edits: SourceEdit[]): boolean;
  /** Shows a tag of the source in the editor. */
  reveal(rec: SourceTagRecord): void;
  notify(text: string, level?: 'info' | 'warn'): void;
  /** What is picked in DevTools or the preview (`clicked`: by a click in inspect mode). */
  selected?(rec: SourceTagRecord | null, el: Element | null, clicked: boolean): void;
  /** An element was clicked in inspect mode (`selected` hears of DevTools' own choices too). */
  picked?(el: Element | null): void;
  /** Inspect mode turned on or off. */
  inspecting?(on: boolean): void;
  /** An edit was written to the code (the index is the source's now). */
  wrote?(index: SourceIndex): void;
  /**
   * Whether a selection in DevTools comes from the person (they're in its
   * Elements tree). DevTools also selects `<body>` by itself on every new
   * frame: that selection isn't shown in the code. Leave out: always shown.
   */
  userSelecting?(): boolean;
  writer?: EditWriter;
  /** Whether DevTools may draw its box over an element now. Leave out: always. */
  highlighting?(): boolean;
}

export interface CdpBridge {
  /** A message from the DevTools frontend. */
  fromFrontend(raw: string): void;
  /** Inspect this frame now (the frontend is told the page changed when it was inspecting another). */
  attach(target: BridgeTarget): void;
  /** The page inspected was brought up to date where it is (updateInPlace.ts): its ids are `index`'s now. */
  updated(index: SourceIndex): void;
  detach(): void;
  target(): BridgeTarget | null;
  /** The index write-backs use (follows the code after each write). */
  index(): SourceIndex | null;
  /** Inspect mode in the frame (a click picks an element). */
  setInspectMode(on: boolean): void;
  /** Picks `el` in DevTools (no reveal in the code). */
  select(el: Element): void;
  /** The preview draws its own box over an element: DevTools' box is hidden. */
  hideHighlight(): void;
  /** What Elements has selected now (its last DOM.setInspectedNode). */
  frontSelection(): Node | null;
  dispose(): void;
}

export interface BridgeOptions {
  /** To the DevTools frontend. */
  toFrontend(raw: string): void;
  /** Before a new frame's page is announced: lets the frontend forget the old one. */
  resetFrontend?(): Promise<void> | void;
}

type Json = Record<string, any>;
interface Pending {
  method: string;
  params: Json;
  done?: (msg: Json) => void;
}

/** Commands that change the page: one at a time, each watched for what it changed. */
const MUTATING = new Set([
  'CSS.setStyleTexts',
  'CSS.setEffectivePropertyValueForNode',
  'DOM.setAttributeValue',
  'DOM.setAttributesAsText',
  'DOM.removeAttribute',
  'DOM.setNodeValue',
  'DOM.removeNode',
  'DOM.setOuterHTML',
]);
const RULE_SHEET = 'mah-rule-';
const HIGHLIGHT = {
  showInfo: true,
  showStyles: true,
  contentColor: 'rgba(111,168,220,.66)',
  paddingColor: 'rgba(147,196,125,.55)',
  borderColor: 'rgba(255,229,153,.66)',
  marginColor: 'rgba(246,178,107,.66)',
};

/** The attributes in the node payloads DevTools gets, as `shown` says (null: left out); never `data-el-path`. */
function hidePaths(value: any, shown?: (nodeId: unknown, name: string, value: string) => string | null): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((v) => hidePaths(v, shown));
    return;
  }
  if (Array.isArray(value.attributes) && (value.nodeId !== undefined || value.nodeType !== undefined)) {
    const attrs: string[] = value.attributes;
    for (let i = attrs.length - 2; i >= 0; i -= 2) {
      const now = attrs[i] === EL_PATH_ATTR ? null : shown ? shown(value.nodeId, attrs[i], attrs[i + 1]) : cidsShown(attrs[i + 1]);
      if (now === null) attrs.splice(i, 2);
      else attrs[i + 1] = now;
    }
  }
  if (typeof value.outerHTML === 'string') value.outerHTML = cidsShown(stripElPaths(value.outerHTML));
  Object.keys(value).forEach((k) => {
    const v = value[k];
    if (v && typeof v === 'object') hidePaths(v, shown);
  });
}

/** Offsets of a protocol range (lines and columns) in `text`. */
function rangeOffsets(text: string, range: { startLine: number; startColumn: number; endLine: number; endColumn: number }): [number, number] {
  const lines = text.split('\n');
  const at = (line: number, col: number) => {
    let o = 0;
    for (let i = 0; i < line && i < lines.length; i++) o += lines[i].length + 1;
    return Math.min(text.length, o + col);
  };
  return [at(range.startLine, range.startColumn), at(range.endLine, range.endColumn)];
}

function lineColAt(text: string, offset: number): { line: number; column: number } {
  let line = 0;
  let last = -1;
  for (let i = 0; i < offset; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      last = i;
    }
  }
  return { line, column: offset - last - 1 };
}

/** A protocol CSSStyle for a rule body we serve (its properties with ranges, so DevTools can edit them). */
export function styleFromText(styleSheetId: string, text: string): Json {
  const range = (a: number, b: number) => {
    const s = lineColAt(text, a);
    const e = lineColAt(text, b);
    return { startLine: s.line, startColumn: s.column, endLine: e.line, endColumn: e.column };
  };
  const cssProperties = parseDecls(text)
    .filter((d) => !d.opaque)
    .map((d) => ({
      name: d.name,
      value: d.value.trim(),
      important: d.important,
      text: text.slice(d.start, d.end),
      range: range(d.start, d.end),
      disabled: d.disabled,
      implicit: false,
      parsedOk: true,
    }));
  return { styleSheetId, cssProperties, shorthandEntries: [], cssText: text, range: range(0, text.length) };
}

/** `/* … *\/` comments out of a rule body (the live rule gets only what is on). */
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '');

/** Splits a selector list at its top-level commas. */
export const splitSelectors = splitSelectorList;

/** Whether a stylesheet in the preview frame was injected by the email client model rather than authored in the email. */
function isClientResetSheet(sheet: CSSStyleSheet): boolean {
  const owner = sheet.ownerNode as Element | null;
  const text = (owner?.textContent || '').trim();
  if (!text) return false;
  if (/\.gmail-message\b|\.outlook-message\b|\.yahoo-message\b|\.outlook-marker\b/.test(text)) return true;
  if (/^html\s*\{[^}]*(?:font-family\s*:\s*(?:Helvetica|"Aptos Stand-in")|padding\s*:\s*8px\s*!important)/i.test(text)) return true;
  if (/^html\s*\{\s*(?:color|font-family)\s*:[^}]+\}\s*$/i.test(text)) return true;
  if (!text.replace(/@font-face\s*\{[^}]*\}/gi, '').trim()) return true;
  return false;
}

const normEol = (s: string) => s.replace(/\r\n/g, '\n');

/** Re-syncs `idx` to `actual` when Monaco normalized mixed line endings, keeping every tag's live `data-el-path` id. */
function resyncEolIndex(idx: SourceIndex, actual: string): SourceIndex {
  const fresh = scanSource(actual);
  if (fresh.tags.length !== idx.tags.length) return idx;
  const byId: Record<string, SourceTagRecord> = {};
  fresh.tags.forEach((rec, i) => {
    const old = idx.tags[i];
    if (old && rec.tagName === old.tagName) rec.id = old.id;
    byId[rec.id] = rec;
  });
  return { source: actual, tags: fresh.tags, byId, styles: fresh.styles, next: idx.next };
}

/** [ids, classes/attributes/pseudo-classes, types/pseudo-elements], comparable as one number. */
export function specificity(selector: string): number {
  const s = selector.replace(/"[^"]*"|'[^']*'/g, '').replace(/:(not|is|matches|has)\(([^)]*)\)/g, ' $2').replace(/:where\([^)]*\)/g, '');
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const classes = (s.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+(\([^)]*\))?/g) || []).length;
  const types = (s.replace(/#[\w-]+|\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+(\([^)]*\))?/g, ' ').match(/(^|[\s>+~])[a-zA-Z][\w-]*|::[\w-]+/g) || []).length;
  return ids * 10000 + classes * 100 + types;
}

interface ServedRule {
  rule: CSSStyleRule;
  /** Its body as DevTools sees it (turned-off declarations as comments). */
  text: string;
  target: RuleTarget;
}

export function createCdpBridge(host: BridgeHost, opts: BridgeOptions): CdpBridge {
  let current: BridgeTarget | null = null;
  let index: SourceIndex | null = null;
  let capture: MutationCapture | null = null;
  /** Ever attached: later frames are announced as a new page. */
  let attachedOnce = false;
  /** Frontend messages before any frame was there. */
  const early: string[] = [];
  const pending = new Map<string | number, Pending>();
  let internalId = 0;
  /** Commands that change the page, one after another. */
  let chain: Promise<void> = Promise.resolve();
  /** Whose `style` an inline stylesheet of chobitsu's is. */
  const inlineOwner = new Map<string, Element>();
  const served = new Map<string, ServedRule>();
  let ruleIds = new WeakMap<CSSStyleRule, string>();
  let ruleSeq = 0;
  /** What we selected ourselves (after a redraw): not revealed in the code, however late DevTools gets to it. */
  let quiet: Node | null = null;
  let inspecting = false;
  let again: ReturnType<typeof setTimeout> | undefined;
  /** Elements' own selection, whoever made it. */
  let frontSelected: Node | null = null;
  let disposed = false;

  const send = (msg: Json) => opts.toFrontend(JSON.stringify(msg));
  const reply = (id: unknown, result: Json) => send({ id, result });
  const fail = (id: unknown, message: string) => send({ id, error: { code: -32000, message } });

  /** A command to chobitsu of our own; its answer stays here. */
  const internal = (method: string, params: Json = {}): Promise<Json> =>
    new Promise((resolve) => {
      const t = current;
      if (!t) return resolve({});
      const id = `mah-${++internalId}`;
      pending.set(id, { method, params, done: (msg) => resolve(msg.result || {}) });
      t.chobitsu.sendRawMessage(JSON.stringify({ id, method, params }));
    });

  const nodeOf = (nodeId: unknown): Node | null => {
    try {
      return (current?.chobitsu.domain('DOM')?.getNode?.({ nodeId })?.node as Node) || null;
    } catch {
      return null;
    }
  };

  const { writer } = host;
  /** What the frontend was last told of the attributes `writer` rewrites, by node and name. */
  const told = new Map<string, string | null>();
  const shown =
    writer &&
    ((nodeId: unknown, name: string, value: string) => {
      const now = writer.shown(nodeOf(nodeId), name, cidsShown(value));
      told.set(`${nodeId} ${name}`, now);
      return now;
    });

  /*
   * chobitsu sends the children of a picked node's ancestors again on every
   * pick. DevTools then makes new nodes for them while its tree keeps the old
   * ones, and Styles comes up empty. So children it already has aren't sent
   * twice, unless it asked.
   */
  const known = new Set<number>();
  const requested = new Set<number>();
  const remember = (node: Json) => {
    if (!Array.isArray(node.children)) return;
    known.add(node.nodeId);
    node.children.forEach(remember);
  };
  /** The frontend's copy of these nodes is new, and without children. */
  const forget = (ids: number[]) => {
    const roots = ids.map(nodeOf);
    known.forEach((id) => {
      const node = nodeOf(id);
      if (!node || ids.includes(id) || roots.some((r) => r?.contains(node))) known.delete(id);
    });
  };
  /** Follows what the frontend has. False: it has these children, don't send. */
  const track = (method: string, params: Json): boolean => {
    if (method === 'DOM.documentUpdated') known.clear();
    else if (method === 'DOM.childNodeInserted') forget([params.node?.nodeId]);
    else if (method === 'DOM.childNodeRemoved') forget([params.nodeId]);
    else if (method === 'DOM.setChildNodes') {
      if (!requested.delete(params.parentId) && known.has(params.parentId)) return false;
      const nodes: Json[] = params.nodes || [];
      forget(nodes.map((n) => n.nodeId));
      known.add(params.parentId);
      nodes.forEach(remember);
    }
    return true;
  };
  const elementAt = (node: Node | null): Element | null => (writer ? (node && node.nodeType !== 1 ? node.parentElement : (node as Element | null)) : taggedElement(node));

  const recOf = (el: Element | null) => (el && index ? recordFor(index, el.getAttribute(EL_PATH_ATTR)) : null);

  const reveal = (node: Node | null, show = true, clicked = false) => {
    if (!clicked && node && node === quiet && !(host.userSelecting?.() ?? false)) return;
    quiet = null;
    const el = elementAt(node);
    const rec = recOf(el);
    host.selected?.(rec, el, clicked);
    if (rec && show) host.reveal(rec);
  };

  /* ---------- writing back ---------- */

  /** Client class/id prefix in the inspected frame (`x_` for Outlook.com, `yiv…` for Yahoo/AOL). */
  const clientPrefix = (): string => {
    const doc = current?.doc;
    if (!doc) return '';
    if (doc.querySelector('.outlook-message > .rps_oc, .rps_oc')) return 'x_';
    const yiv = doc.querySelector('.yahoo-message > [id^="yiv"]');
    if (yiv && /^yiv\d+$/i.test(yiv.id)) return yiv.id;
    return '';
  };

  /** Applies patch results in turn (reindexing after each) and hands the edits to the editor as one step. Returns true if edits were written. */
  const write = (patches: Array<() => PatchResult>): boolean => {
    if (!index || !current) return false;
    const liveSource = host.source();
    if (liveSource !== index.source) {
      if (normEol(liveSource) === normEol(index.source)) index = resyncEolIndex(index, liveSource);
      else {
        host.notify('Not written to the code: it changed since this preview was drawn (it redraws in a moment)', 'warn');
        return false;
      }
    }
    const original = index;
    let src = index.source;
    let idx = index;
    const edits: SourceEdit[] = [];
    const skipped: string[] = [];
    // Each patch reads the index as the edits before it left it.
    patches.forEach((make) => {
      const r = make();
      if (r.skipped) skipped.push(r.skipped);
      if (!r.edit) return;
      const next = applyEdit(src, r.edit);
      idx = reindex(idx, next, r.edit);
      index = idx;
      src = next;
      edits.push(r.edit);
    });
    let wrote = false;
    if (edits.length) {
      if (host.applyEdits(edits)) {
        const afterSource = host.source();
        if (afterSource !== idx.source && normEol(afterSource) === normEol(idx.source)) {
          idx = resyncEolIndex(idx, afterSource);
          index = idx;
        }
        host.wrote?.(idx);
        wrote = true;
      } else {
        // The editor still has the text before: so does the index.
        index = original;
        host.notify('Not written to the code (open the email’s code to write edits back)', 'warn');
      }
    }
    if (skipped.length) host.notify(`Skipped code write-back: ${skipped[0]}`, 'info');
    return wrote;
  };

  /** The rows a `#foreach` made from the same tag: the same change, live. */
  const copies = (el: Element) => {
    const id = el.getAttribute(EL_PATH_ATTR);
    if (!id || !current) return [] as Element[];
    return Array.from(current.doc.querySelectorAll(`[${EL_PATH_ATTR}="${id}"]`)).filter((x) => x !== el);
  };

  const echoStyle = (el: Element, changes: DeclChange[]) => {
    copies(el).forEach((other) => {
      const style = (other as HTMLElement).style;
      if (!style) return;
      changes.forEach((c) => {
        if (c.op === 'set' || (c.op === 'enable' && c.value !== undefined)) style.setProperty(c.name, c.value!, c.important ? 'important' : '');
        else style.removeProperty(c.name);
      });
    });
  };

  const echoAttr = (el: Element, name: string, before: string | null, after: string | null) => {
    copies(el).forEach((other) => {
      if (name === 'class' && before !== null && after !== null) {
        const was = before.split(/\s+/).filter(Boolean);
        const now = after.split(/\s+/).filter(Boolean);
        now.filter((c) => was.indexOf(c) < 0).forEach((c) => other.classList.add(c));
        was.filter((c) => now.indexOf(c) < 0).forEach((c) => other.classList.remove(c));
      } else if (after === null) other.removeAttribute(name);
      else other.setAttribute(name, after);
    });
  };

  const refused = (why: string | void) => {
    if (why) host.notify(why, 'warn');
  };

  /** What a command changed in the frame (MutationObserver records), as patches to the code. */
  const writeRecords = (records: MutationRecord[]) => {
    const attrs = new Map<Element, Map<string, string | null>>();
    const texts = new Map<Node, string | null>();
    records.forEach((r) => {
      if (r.type === 'attributes' && r.attributeName && r.attributeName !== EL_PATH_ATTR) {
        const el = r.target as Element;
        if (!attrs.has(el)) attrs.set(el, new Map());
        const m = attrs.get(el)!;
        if (!m.has(r.attributeName)) m.set(r.attributeName, r.oldValue);
      } else if (r.type === 'characterData' && !texts.has(r.target)) texts.set(r.target, r.oldValue);
    });
    if (writer) {
      const why: (string | void)[] = [];
      /** Not written: the frame goes back to what it was. */
      const back = (el: Element, name: string, before: string | null, reason: string | void) => {
        why.push(reason);
        if (!reason) return;
        if (before === null) el.removeAttribute(name);
        else el.setAttribute(name, before);
      };
      attrs.forEach((names, el) =>
        names.forEach((before, name) => {
          const after = el.getAttribute(name);
          if (before === after) return;
          if (name !== 'style') return back(el, name, before, writer.attribute(el, name, after, before));
          const changes = diffDecls(before || '', after || '');
          if (changes.length) back(el, name, before, writer.style(el, changes));
        }),
      );
      const parents = new Set(Array.from(texts.keys(), (n) => n.parentElement).filter((p): p is HTMLElement => !!p));
      parents.forEach((p) => {
        const reason = writer.text(p);
        why.push(reason);
        if (reason) texts.forEach((before, n) => n.parentElement === p && (n.nodeValue = before));
      });
      return refused(why.find(Boolean));
    }
    const patches: Array<() => PatchResult> = [];
    const echoes: Array<() => void> = [];
    let foreign = 0;
    const prefix = clientPrefix();
    Array.from(attrs.entries()).forEach(([el, names]) => {
      const id = el.getAttribute(EL_PATH_ATTR);
      if (!id) {
        foreign++;
        return;
      }
      Array.from(names.entries()).forEach(([name, before]) => {
        const after = el.getAttribute(name);
        if (before === after) return;
        if (name.toLowerCase() === 'style') {
          const changes = diffDecls(before || '', after || '');
          if (!changes.length) return;
          patches.push(() => patchInlineStyle(index!.source, index!, id, changes));
          echoes.push(() => echoStyle(el, changes));
        } else {
          patches.push(() => patchAttribute(index!.source, index!, id, name, after, before, prefix));
          echoes.push(() => echoAttr(el, name, before, after));
        }
      });
    });
    Array.from(texts.entries()).forEach(([node, before]) => {
      const parent = node.parentNode as Element | null;
      const id = parent?.getAttribute?.(EL_PATH_ATTR);
      if (!parent || !id) {
        foreign++;
        return;
      }
      const was = Array.from(parent.childNodes).map((n) => (n === node ? before ?? '' : n.textContent ?? '')).join('');
      const now = parent.textContent ?? '';
      patches.push(() => patchTextContent(index!.source, index!, id, now, was));
    });
    if (foreign && !patches.length) host.notify('Skipped code write-back: this element isn’t in your code (the client or the preview made it)', 'info');
    write(patches);
    echoes.forEach((f) => f());
  };

  /* ---------- <style> rules, served here ---------- */

  const mediaChain = (rule: CSSRule): string[] => {
    const out: string[] = [];
    let p = rule.parentRule;
    while (p) {
      const media = (p as CSSMediaRule).media;
      if (media) out.unshift(`@media ${media.mediaText}`);
      else if ((p as CSSSupportsRule).conditionText !== undefined) out.unshift(`@supports ${(p as CSSSupportsRule).conditionText}`);
      p = p.parentRule;
    }
    return out;
  };

  /** Every style rule matching `el`, lowest priority first, as the protocol's RuleMatch list. */
  const matchedRules = (el: Element): Json[] => {
    const t = current;
    if (!t) return [];
    const seen = new Map<string, number>();
    const found: Array<{ rule: CSSStyleRule; target: RuleTarget; matching: number[]; parts: string[]; spec: number; order: number; readOnly: boolean }> = [];
    let order = 0;
    const walk = (list: CSSRuleList, active: boolean, readOnly: boolean) => {
      Array.from(list).forEach((rule) => {
        const media = (rule as CSSMediaRule).media;
        if (media && (rule as CSSMediaRule).cssRules) {
          let on = active;
          try {
            on = active && (!media.mediaText || t.win.matchMedia(media.mediaText).matches);
          } catch {
            on = false;
          }
          walk((rule as CSSMediaRule).cssRules, on, readOnly);
          return;
        }
        if ((rule as CSSSupportsRule).conditionText !== undefined && (rule as CSSSupportsRule).cssRules) {
          walk((rule as CSSSupportsRule).cssRules, active, readOnly);
          return;
        }
        const style = rule as CSSStyleRule;
        if (typeof style.selectorText !== 'string' || writer?.ownRule(style.selectorText)) return;
        const chain = mediaChain(rule);
        let occurrence = 0;
        if (!readOnly) {
          const key = `${chain.map(normMedia).join('|')}\u0000${normSelector(unprefixSelector(style.selectorText))}`;
          occurrence = seen.get(key) ?? 0;
          seen.set(key, occurrence + 1);
        }
        order++;
        if (!active) return;
        const parts = splitSelectors(style.selectorText);
        const matching: number[] = [];
        parts.forEach((sel, i) => {
          try {
            if (el.matches(sel)) matching.push(i);
          } catch {
            // a selector this browser doesn't know
          }
        });
        if (!matching.length) return;
        const spec = Math.max(...matching.map((i) => specificity(parts[i])));
        found.push({
          rule: style,
          target: { selector: style.selectorText, media: chain, occurrence, initialText: style.style.cssText },
          matching,
          parts,
          spec,
          order,
          readOnly,
        });
      });
    };
    Array.from(t.doc.styleSheets).forEach((sheet) => {
      try {
        walk(sheet.cssRules, true, !!writer || isClientResetSheet(sheet));
      } catch {
        // not readable
      }
    });
    found.sort((a, b) => a.spec - b.spec || a.order - b.order);
    return found.map((f) => {
      const media = f.target.media.map((m) => ({ text: m.replace(/^@\w+\s*/, ''), source: 'mediaRule' }));
      if (f.readOnly) {
        return {
          rule: {
            selectorList: { selectors: f.parts.map((text) => ({ text })), text: f.rule.selectorText },
            // Without a stylesheet id DevTools shows it, but lets nobody edit it.
            origin: writer ? 'regular' : 'user-agent',
            style: styleFromText('', f.rule.style.cssText),
            ...(media.length ? { media } : {}),
          },
          matchingSelectors: f.matching,
        };
      }
      let id = ruleIds.get(f.rule);
      if (!id || !served.has(id)) {
        id = `${RULE_SHEET}${++ruleSeq}`;
        ruleIds.set(f.rule, id);
        const text = f.rule.style.cssText;
        served.set(id, { rule: f.rule, text, target: { ...f.target, initialText: text } });
        send({
          method: 'CSS.styleSheetAdded',
          params: {
            header: {
              styleSheetId: id,
              frameId: '1',
              sourceURL: '',
              origin: 'regular',
              title: '',
              disabled: false,
              isInline: true,
              isMutable: false,
              isConstructed: false,
              startLine: 0,
              startColumn: 0,
              length: text.length,
              endLine: 0,
              endColumn: text.length,
            },
          },
        });
      }
      const entry = served.get(id)!;
      return {
        rule: {
          styleSheetId: id,
          selectorList: { selectors: f.parts.map((text) => ({ text })), text: f.rule.selectorText },
          origin: 'regular',
          style: styleFromText(id, entry.text),
          ...(media.length ? { media } : {}),
        },
        matchingSelectors: f.matching,
      };
    });
  };

  /** A rule body edited in DevTools: the live rule, then the code. */
  const editRule = (edit: { styleSheetId: string; range: any; text: string }): Json => {
    const entry = served.get(edit.styleSheetId)!;
    const before = entry.text;
    const [a, b] = rangeOffsets(before, edit.range);
    const after = before.slice(0, a) + edit.text + before.slice(b);
    entry.text = after;
    try {
      entry.rule.style.cssText = withoutComments(after);
    } catch {
      // the browser refused it: the code still gets it
    }
    const changes = diffDecls(before, after);
    if (changes.length && write([() => patchStyleRule(index!.source, index!, entry.target, changes)])) {
      entry.target = { ...entry.target, initialText: withoutComments(after) };
    }
    return styleFromText(edit.styleSheetId, after);
  };

  /* ---------- commands that change the page ---------- */

  /** Sends a command to chobitsu and resolves with its answer. */
  const forward = (msg: Json): Promise<Json> =>
    new Promise((resolve) => {
      pending.set(msg.id, { method: msg.method, params: msg.params || {}, done: resolve });
      current!.chobitsu.sendRawMessage(JSON.stringify(msg));
    });

  const mutate = async (msg: Json) => {
    const t = current;
    if (!t) return fail(msg.id, 'No preview to inspect');
    const { method } = msg;
    const params: Json = msg.params || {};
    if (method === 'CSS.setStyleTexts') {
      const edits: any[] = params.edits || [];
      const rules = edits.map((e, i) => ({ e, i })).filter(({ e }) => typeof e.styleSheetId === 'string' && e.styleSheetId.startsWith(RULE_SHEET) && served.has(e.styleSheetId));
      const inline = edits.map((e, i) => ({ e, i })).filter(({ e }) => !(typeof e.styleSheetId === 'string' && e.styleSheetId.startsWith(RULE_SHEET)));
      const styles: Json[] = new Array(edits.length);
      rules.forEach(({ e, i }) => (styles[i] = editRule(e)));
      if (inline.length) {
        capture?.start();
        const answer = await forward({ id: msg.id, method, params: { ...params, edits: inline.map(({ e }) => e) } });
        const records = capture?.stop() || [];
        if (answer.error) return send(answer);
        // First, so the answer is the style as it was written.
        if (writer) writeRecords(records);
        const got: Json[] = answer.result?.styles || [];
        inline.forEach(({ i }, k) => {
          const s = got[k];
          const el = writer && inlineOwner.get(s?.styleSheetId);
          if (el) {
            styles[i] = { ...styleFromText(s.styleSheetId, el.getAttribute('style') || ''), shorthandEntries: s.shorthandEntries || [] };
            return;
          }
          styles[i] = s && typeof s.styleSheetId === 'string' && typeof s.cssText === 'string'
            ? { ...styleFromText(s.styleSheetId, s.cssText), shorthandEntries: s.shorthandEntries || [] }
            : s;
        });
        if (!writer) writeRecords(records);
      }
      return reply(msg.id, { styles });
    }
    if (method === 'CSS.setEffectivePropertyValueForNode') {
      // Box Model edits in DevTools (chobitsu doesn't implement this).
      const el = nodeOf(params.nodeId) as HTMLElement | null;
      if (!el || el.nodeType !== 1 || !el.style) return fail(msg.id, 'Could not find node with given id');
      const prop = String(params.propertyName || '').trim();
      const val = String(params.value ?? '').trim();
      if (!prop) return fail(msg.id, 'Missing propertyName');
      capture?.start();
      if (val) el.style.setProperty(prop, val);
      else el.style.removeProperty(prop);
      writeRecords(capture?.stop() || []);
      return reply(msg.id, {});
    }
    if (method === 'DOM.removeAttribute') {
      // chobitsu has no removeAttribute: done here.
      const el = nodeOf(params.nodeId) as Element | null;
      if (!el || el.nodeType !== 1) return fail(msg.id, 'Could not find node with given id');
      capture?.start();
      el.removeAttribute(params.name);
      writeRecords(capture?.stop() || []);
      return reply(msg.id, {});
    }
    if (writer && method === 'DOM.removeNode') {
      const node = nodeOf(params.nodeId);
      const parent = node?.parentElement;
      if (!node || !parent) return fail(msg.id, 'Could not find node with given id');
      let why: string | void;
      if (node.nodeType === 1) why = writer.remove(node as Element);
      else {
        const next = node.nextSibling;
        node.parentNode!.removeChild(node);
        why = writer.text(parent);
        // Not a text's own: it stays.
        if (why) parent.insertBefore(node, next);
      }
      refused(why);
      return why ? fail(msg.id, why) : reply(msg.id, {});
    }
    if (writer && method === 'DOM.setOuterHTML') {
      const why = 'Edit this in the code: the canvas shows more than the email’s own HTML';
      refused(why);
      return fail(msg.id, why);
    }
    if (method === 'DOM.removeNode') {
      const node = nodeOf(params.nodeId);
      const el = node && node.nodeType === 1 ? (node as Element) : null;
      const id = el?.getAttribute(EL_PATH_ATTR) || null;
      const parent = node?.parentNode as Element | null;
      const textBefore = node && node.nodeType === 3 ? parent?.textContent ?? null : null;
      const others = el ? copies(el) : [];
      const answer = await forward(msg);
      if (answer.error) return send(answer);
      send(answer);
      if (id) {
        write([() => patchRemoveNode(index!.source, index!, id)]);
        others.forEach((o) => o.parentNode?.removeChild(o));
      } else if (textBefore !== null && parent?.getAttribute?.(EL_PATH_ATTR)) {
        const pid = parent.getAttribute(EL_PATH_ATTR)!;
        write([() => patchTextContent(index!.source, index!, pid, parent.textContent ?? '', textBefore)]);
      } else host.notify('Skipped code write-back: this element isn’t in your code', 'info');
      return;
    }
    if (method === 'DOM.setOuterHTML') {
      const node = nodeOf(params.nodeId) as Element | null;
      const id = node?.getAttribute?.(EL_PATH_ATTR) || null;
      const before = node?.outerHTML ?? '';
      const answer = await forward(msg);
      if (answer.error) return send(answer);
      send(answer);
      if (id) write([() => patchOuterHTML(index!.source, index!, id, before, String(params.outerHTML || ''))]);
      else host.notify('Skipped code write-back: this element isn’t in your code', 'info');
      return;
    }
    // setAttributeValue, setAttributesAsText, setNodeValue: what changed, from the DOM.
    capture?.start();
    const answer = await forward(msg);
    const records = capture?.stop() || [];
    send(answer);
    if (!answer.error) return writeRecords(records);
    // Half done (chobitsu takes the old attribute off first): as it was.
    records.reverse().forEach((r) => {
      if (r.type !== 'attributes') return;
      const el = r.target as Element;
      if (r.oldValue === null) el.removeAttribute(r.attributeName!);
      else el.setAttribute(r.attributeName!, r.oldValue);
    });
  };

  /* ---------- the two directions ---------- */

  const fromFrontend = (raw: string) => {
    if (disposed) return;
    let msg: Json;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const t = current;
    if (!t) {
      if (!attachedOnce) early.push(raw);
      else if (msg.id !== undefined) fail(msg.id, 'No preview to inspect');
      return;
    }
    const method: string = msg.method || '';
    const params: Json = msg.params || {};
    if (MUTATING.has(method)) {
      chain = chain.then(() => mutate(msg)).catch(() => fail(msg.id, 'The edit failed'));
      return;
    }
    if (method === 'CSS.getStyleSheetText' && served.has(params.styleSheetId)) return reply(msg.id, { text: served.get(params.styleSheetId)!.text });
    if (method.startsWith('CSS.') && typeof params.styleSheetId === 'string' && params.styleSheetId.startsWith(RULE_SHEET)) {
      // setRuleSelector, addRule… on a rule served here: not supported.
      return fail(msg.id, 'Edit the selector in the code');
    }
    if (method === 'Overlay.highlightNode' && host.highlighting && !host.highlighting()) return reply(msg.id, {});
    if (method === 'Overlay.setInspectMode') {
      inspecting = !!params.mode && params.mode !== 'none';
      host.inspecting?.(inspecting);
    }
    if (method === 'DOM.setInspectedNode') {
      frontSelected = nodeOf(params.nodeId);
      reveal(frontSelected, !host.userSelecting || host.userSelecting());
    }
    if (method === 'DOM.requestChildNodes') requested.add(params.nodeId);
    pending.set(msg.id, { method, params });
    t.chobitsu.sendRawMessage(raw);
  };

  const fromTarget = (t: BridgeTarget, raw: string) => {
    if (disposed || t !== current) return;
    let msg: Json;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.id !== undefined) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (p?.done) {
        hidePaths(msg.result, shown);
        if (p.method === 'CSS.getMatchedStylesForNode' || p.method === 'CSS.getInlineStylesForNode') enhanceStyles(p.method, p.params, msg);
        p.done(msg);
        return;
      }
      if (String(msg.id).startsWith('tmp') || String(msg.id).startsWith('mah-')) return;
      if (p && (p.method === 'CSS.getMatchedStylesForNode' || p.method === 'CSS.getInlineStylesForNode')) enhanceStyles(p.method, p.params, msg);
      if (p?.method === 'DOM.getDocument' && msg.result?.root) {
        known.clear();
        remember(msg.result.root);
      }
      hidePaths(msg.result, shown);
      return send(msg);
    }
    const method: string = msg.method || '';
    if ((method === 'DOM.attributeModified' || method === 'DOM.attributeRemoved') && msg.params?.name === EL_PATH_ATTR) return;
    if (!writer && method === 'DOM.attributeModified') msg.params.value = cidsShown(String(msg.params.value ?? ''));
    if (writer && method === 'DOM.attributeModified') {
      const { nodeId, name, value } = msg.params;
      const before = told.get(`${nodeId} ${name}`) ?? null;
      const now = shown!(nodeId, name, value);
      // Only the canvas's own marks changed.
      if (now === before && name === 'class') return;
      return send(now === null ? { method: 'DOM.attributeRemoved', params: { nodeId, name } } : { method, params: { nodeId, name, value: now } });
    }
    if (writer && method === 'DOM.attributeRemoved') {
      const key = `${msg.params.nodeId} ${msg.params.name}`;
      if (msg.params.name === 'class' && (told.get(key) ?? null) === null) return;
      told.set(key, null);
    }
    if (!track(method, msg.params || {})) return;
    if (method === 'Overlay.inspectNodeRequested') {
      inspecting = false;
      host.inspecting?.(false);
      let node = nodeOf(msg.params?.backendNodeId);
      // A word or a wrapper the client put in: the email's own element around it.
      const own = writer ? null : elementAt(node);
      if (own && own !== node) {
        node = own;
        msg.params.backendNodeId = t.chobitsu.domain('DOM')?.pushNodesToFrontend?.(own);
      }
      reveal(node, true, true);
      host.picked?.(elementAt(node));
    }
    hidePaths(msg.params, shown);
    send(msg);
  };

  /** Our own rules (editable) and cleanly parsed inline styles in place of chobitsu's regex parser. */
  const enhanceStyles = (method: string, params: Json, msg: Json) => {
    if (!msg.result) return;
    const node = nodeOf(params.nodeId);
    if (!node || node.nodeType !== 1) return;
    const el = node as Element;
    const inlineStyle = msg.result.inlineStyle;
    if (inlineStyle && typeof inlineStyle.styleSheetId === 'string') {
      const text = el.getAttribute('style') || '';
      inlineOwner.set(inlineStyle.styleSheetId, el);
      msg.result.inlineStyle = { ...styleFromText(inlineStyle.styleSheetId, text), shorthandEntries: inlineStyle.shorthandEntries || [] };
    }
    if (method === 'CSS.getMatchedStylesForNode') {
      try {
        msg.result.matchedCSSRules = matchedRules(el);
      } catch {
        // keep chobitsu's
      }
    }
  };

  /** chobitsu only knows an element the pointer has moved over: one scrolled under it was a click on nothing. */
  const pressed = new WeakSet<Window>();
  const knowPressed = (t: BridgeTarget) => {
    if (pressed.has(t.win)) return;
    pressed.add(t.win);
    t.win.addEventListener?.(
      'pointerdown',
      (ev) => {
        const el = ev.target as Node | null;
        if (inspecting && current === t && el?.nodeType === 1) t.chobitsu.domain('DOM')?.pushNodesToFrontend?.(el);
      },
      true,
    );
  };

  const announce = async (t: BridgeTarget) => {
    await opts.resetFrontend?.();
    if (t !== current) return;
    served.clear();
    inlineOwner.clear();
    known.clear();
    requested.clear();
    told.clear();
    ruleIds = new WeakMap();
    send({ method: 'Page.frameNavigated', params: { frame: { id: '1', mimeType: 'text/html', securityOrigin: location.origin, url: t.win.location.href }, type: 'Navigation' } });
    send({ method: 'Runtime.executionContextsCleared' });
    for (const method of ['Runtime.enable', 'DOM.enable', 'CSS.enable', 'Overlay.enable', 'Page.enable']) await internal(method);
    if (t !== current) return;
    send({ method: 'DOM.documentUpdated' });
    send({ method: 'Page.loadEventFired', params: { timestamp: Date.now() / 1000 } });
  };

  return {
    fromFrontend,
    attach(t) {
      if (disposed) return;
      if (current === t) {
        index = t.index;
        return;
      }
      const previous = current;
      if (previous) previous.chobitsu.setOnMessage(() => undefined);
      current = t;
      index = t.index;
      capture = new MutationCapture(t.doc);
      pending.clear();
      chain = Promise.resolve();
      t.chobitsu.setOnMessage((m) => fromTarget(t, m));
      quiet = null;
      knowPressed(t);
      if (!attachedOnce) {
        attachedOnce = true;
        early.splice(0).forEach((raw) => fromFrontend(raw));
      } else void announce(t);
    },
    updated(next) {
      index = next;
      // Rules may be others now: Styles asks for them again (it waits while a value is being typed).
      if (current) send({ method: 'CSS.mediaQueryResultChanged', params: {} });
    },
    detach() {
      current?.chobitsu.setOnMessage(() => undefined);
      current = null;
      frontSelected = null;
      capture = null;
      pending.clear();
    },
    target: () => current,
    index: () => index,
    setInspectMode(on) {
      if (!current) return;
      inspecting = on;
      void internal('Overlay.setInspectMode', { mode: on ? 'searchForNode' : 'none', highlightConfig: HIGHLIGHT });
      host.inspecting?.(on);
    },
    select(el) {
      const t = current;
      if (!t) return;
      try {
        const dom = t.chobitsu.domain('DOM');
        const nodeId = dom?.pushNodesToFrontend?.(el);
        if (!nodeId) return;
        // An ancestor chobitsu knows may be new to DevTools, without its children.
        const above: Node[] = [];
        for (let n = el.parentNode; n; n = n.parentNode) above.unshift(n);
        above.forEach((n) => {
          const id = dom?.pushNodesToFrontend?.(n);
          if (id && !known.has(id)) dom?.requestChildNodes?.({ nodeId: id });
        });
        quiet = el;
        const show = () => send({ method: 'Overlay.inspectNodeRequested', params: { backendNodeId: nodeId } });
        show();
        // The tree draws changed elements a moment later than Styles, and may mark the one beside it: once more, then.
        clearTimeout(again);
        again = setTimeout(() => {
          if (current !== t || frontSelected !== el || !(el as Node).isConnected || host.userSelecting?.()) return;
          quiet = el;
          show();
        }, 300);
      } catch {
        // not in this document any more
      }
    },
    frontSelection: () => frontSelected,
    hideHighlight() {
      if (current) void internal('Overlay.hideHighlight');
    },
    dispose() {
      disposed = true;
      clearTimeout(again);
      current?.chobitsu.setOnMessage(() => undefined);
      current = null;
      pending.clear();
      served.clear();
    },
  };
}
