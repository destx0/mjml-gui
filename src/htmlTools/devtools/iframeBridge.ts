/**
 * The inspected preview frame. Preview frames normally run no scripts
 * (`sandbox="allow-same-origin"`); the one the Inspector looks at also gets
 * `allow-scripts`, for the self-hosted chobitsu (the in-page half of Chrome's
 * DevTools protocol). Its HTML is made safe first:
 *
 * - a Content-Security-Policy that lets exactly one script file run
 *   (chobitsu's, from this app) and no inline script, handler or
 *   `javascript:` URL;
 * - the email's own `<script>`, `on…=` handlers, `javascript:` URLs, frames,
 *   objects, `<base>` and refreshes taken out as well, in case.
 *
 * Studio scales the frame with a CSS transform; events inside it arrive in
 * the frame's own coordinates, so chobitsu's hit-testing and box-model
 * overlay line up at every zoom without help.
 */
import chobitsuUrl from 'chobitsu?url';

export interface Chobitsu {
  domain(name: string): Record<string, (...args: any[]) => any> | undefined;
  sendRawMessage(message: string): void;
  setOnMessage(onMessage: (message: string) => void): void;
}

/** The frames' sandbox while inspected. */
export const INSPECT_SANDBOX = 'allow-same-origin allow-scripts';

/** chobitsu's script, absolute (CSP names it exactly). */
export const chobitsuSrc = (): string => new URL(chobitsuUrl, location.href).href;

/** The policy: chobitsu's file is the only script; nothing can be framed, embedded or submitted. */
export const inspectCsp = (scriptSrc: string = chobitsuSrc()) =>
  `script-src ${scriptSrc}; object-src 'none'; frame-src 'none'; child-src 'none'; base-uri 'none'; form-action 'none'`;

/** `html` without anything that could run (or navigate) in a frame that may run scripts. */
export function sanitizeForInspect(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/<(iframe|frame|frameset|object|embed|applet)\b[^>]*>(?:[\s\S]*?<\/\1\s*>)?/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(?:refresh|content-security-policy)[^>]*>/gi, '')
    .replace(/(<[a-zA-Z][^<>]*?)\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, (m, head: string) => {
      // Every on…= of the tag (the regex took one per match).
      let tag = head;
      while (/\son[a-z]+\s*=/i.test(tag)) tag = tag.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, '');
      return tag;
    })
    .replace(/\b(href|src|action|formaction|xlink:href)\s*=\s*(["']?)\s*javascript:[^"'>\s]*\2/gi, '$1=$2#$2');
}

/** `html` ready for an inspected frame: safe, with its CSP first in the head (after the doctype). */
export function inspectableHtml(html: string, scriptSrc: string = chobitsuSrc()): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${inspectCsp(scriptSrc)}">`;
  const safe = sanitizeForInspect(html);
  const head = /<head\b[^>]*>/i.exec(safe);
  if (head) return safe.slice(0, head.index + head[0].length) + meta + safe.slice(head.index + head[0].length);
  const doctype = /^\s*<!doctype[^>]*>/i.exec(safe);
  if (doctype) return doctype[0] + meta + safe.slice(doctype[0].length);
  return meta + safe;
}

/** The frame's chobitsu, loaded into it if it isn't yet. Null if the frame can't run it. */
export function loadChobitsu(frame: HTMLIFrameElement, scriptSrc: string = chobitsuSrc(), timeout = 8000): Promise<Chobitsu | null> {
  const win = frame.contentWindow as (Window & { chobitsu?: Chobitsu }) | null;
  const doc = frame.contentDocument;
  if (!win || !doc) return Promise.resolve(null);
  if (win.chobitsu) return Promise.resolve(win.chobitsu);
  if (frame.hasAttribute('sandbox') && !frame.getAttribute('sandbox')!.split(/\s+/).includes('allow-scripts')) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve(win.chobitsu || null);
    };
    const script = doc.createElement('script');
    script.src = scriptSrc;
    script.className = '__chobitsu-hide__';
    script.addEventListener('load', finish);
    script.addEventListener('error', finish);
    (doc.head || doc.documentElement).appendChild(script);
    setTimeout(finish, timeout);
  });
}

/** The nearest element (itself or above) carrying a `data-el-path`. */
export function taggedElement(node: Node | null): Element | null {
  let n: Node | null = node;
  while (n && n.nodeType !== 1) n = n.parentNode;
  const el = n as Element | null;
  return el?.closest?.('[data-el-path]') ?? null;
}

/** Watches a frame's document for what one DevTools command changes. */
export class MutationCapture {
  private observer: MutationObserver | null = null;
  private records: MutationRecord[] = [];
  private doc: Document;
  constructor(doc: Document) {
    this.doc = doc;
  }
  /**
   * A new observer each time (one that was disconnected isn't reused). Records
   * reach its callback at the next microtask, before an async command answers:
   * they are kept here until stop().
   */
  start(): void {
    this.observer?.disconnect();
    this.records = [];
    const Ctor = ((this.doc.defaultView as unknown as { MutationObserver?: typeof MutationObserver })?.MutationObserver || MutationObserver) as typeof MutationObserver;
    const kept = this.records;
    this.observer = new Ctor((list) => kept.push(...list));
    this.observer.observe(this.doc, { attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true, childList: true, subtree: true });
  }
  stop(): MutationRecord[] {
    const o = this.observer;
    if (!o) return [];
    this.observer = null;
    const records = this.records.concat(o.takeRecords());
    o.disconnect();
    this.records = [];
    return records;
  }
}
