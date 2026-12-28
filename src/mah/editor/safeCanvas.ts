/**
 * An email's code, drawn on the canvas without any of it running. The canvas is a page of
 * the app itself, so a script in an opened file could reach all of the user's projects.
 *
 * Only what is drawn is made safe: the .mah source keeps every attribute and tag as written.
 * Inboxes drop these too, so nothing shown here is missing from the email.
 */
import { isScriptUrl } from '../../core/safeUrl';
import { chobitsuSrc } from '../../htmlTools/devtools/iframeBridge';

/** Tags that run code, load a page of their own, or change where the canvas's addresses lead. */
const INERT_TAGS = new Set(['script', 'iframe', 'object', 'embed', 'applet', 'frame', 'frameset', 'portal', 'fencedframe', 'noscript', 'base']);

/** Drawn as a labelled stand-in, never as itself. */
export const isInertTag = (name: string): boolean => INERT_TAGS.has(name.toLowerCase().replace(/^.*:/, ''));

/** Attributes whose value is an address. */
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'background', 'poster', 'data', 'cite', 'longdesc', 'lowsrc', 'dynsrc', 'ping', 'codebase', 'manifest', 'classid']);
/** SVG animation can write an address into an `href` later: `values` holds several. */
const ANIMATED = new Set(['to', 'from', 'by', 'values']);

/** An attribute the canvas must not have: it runs code (`onclick`, `srcdoc`, `javascript:`) or leads the canvas away. */
export function isUnsafeAttr(name: string, value: string | null | undefined): boolean {
  const n = name.trim().toLowerCase();
  const local = n.replace(/^.*:/, '');
  if (/^on/.test(n) || local === 'srcdoc' || local === 'http-equiv') return true;
  if (!value) return false;
  if (URL_ATTRS.has(local)) return isScriptUrl(value);
  return ANIMATED.has(local) && value.split(';').some(isScriptUrl);
}

/** The attributes without the unsafe ones. */
export function safeAttrs(attrs: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(attrs).filter(([name, value]) => !isUnsafeAttr(name, value)));
}

/** What a tag that isn't drawn shows: `<script>`. */
export const inertLabel = (name: string): string => `<${name.toLowerCase()}>`;

function clean(root: Element): void {
  // `<template>` keeps its content out of reach of querySelectorAll.
  root.querySelectorAll('template').forEach((el) => el.remove());
  Array.from(root.querySelectorAll('*')).forEach((el) => {
    if (isInertTag(el.localName)) {
      const chip = root.ownerDocument.createElement('span');
      chip.setAttribute('data-mah-inert', inertLabel(el.localName));
      return el.replaceWith(chip);
    }
    Array.from(el.attributes).forEach((a) => isUnsafeAttr(a.name, a.value) && el.removeAttribute(a.name));
  });
}

/** A page that isn't shown: nothing runs or loads in it. */
let hidden: Document | null = null;

/**
 * Puts HTML in an element of the canvas. It is read in a page that isn't shown, where nothing
 * runs or loads, and its nodes are moved over: read a second time, it could mean something else.
 */
export function drawHtml(el: Element, html: string): void {
  if (!html.includes('<')) return void (el.innerHTML = html);
  hidden ??= document.implementation.createHTMLDocument('');
  const box = hidden.createElement(el.localName);
  box.innerHTML = html;
  clean(box);
  el.replaceChildren(...Array.from(box.childNodes));
}

/**
 * No script of an email runs in the canvas, whatever gets into it: the only file let in is the
 * Inspector's (`inspect/canvas.ts` puts it there). It is named from the start, as a page's policy
 * can't be loosened later. The app's own listeners, styles, fonts and pictures aren't scripts of that page.
 */
export const canvasCsp = (inspector: string = chobitsuSrc()): string => `script-src ${inspector}; object-src 'none'`;

/** First in the canvas's `<head>`, before any of the email is drawn. */
export function secureCanvas(doc: Document | null | undefined): void {
  const head = doc?.head;
  if (!head || head.querySelector('meta[http-equiv="Content-Security-Policy"]')) return;
  const meta = doc.createElement('meta');
  meta.setAttribute('http-equiv', 'Content-Security-Policy');
  meta.setAttribute('content', canvasCsp());
  head.prepend(meta);
}
