/** The review page: one HTML file with everything in it. It needs no server and no account, and reaches nothing. */
import css from './viewer/viewer.css?raw';
import js from './viewer/viewer.js?raw';
import page from './viewer/viewer.html?raw';
import type { Deck } from './types';

const DATA_URL = /data:[\w.+-]+\/[\w.+-]+(?:;[\w-]+=[\w-]+)*;base64,[A-Za-z0-9+/=]{120,}/g;

/** Collects pages: the same page once, and each picture once however many pages show it. */
export function createStore() {
  const pages: string[] = [];
  const files: string[] = [];
  const pageAt = new Map<string, number>();
  const fileAt = new Map<string, number>();
  const at = (list: string[], index: Map<string, number>, text: string) => {
    let n = index.get(text);
    if (n === undefined) {
      n = list.length;
      index.set(text, n);
      list.push(text);
    }
    return n;
  };
  return { pages, files, add: (html: string) => at(pages, pageAt, html.replace(DATA_URL, (url) => `mah-file:${at(files, fileAt, url)};`)) };
}

const toBase64 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

export async function pack(deck: Deck): Promise<string> {
  const zipped = new Blob([JSON.stringify(deck)]).stream().pipeThrough(new CompressionStream('gzip'));
  return toBase64(new Uint8Array(await new Response(zipped).arrayBuffer()));
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const sha = async (text: string) => toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

/** `online`: some pictures couldn't be put in the file, and load from the web. */
export async function buildDeck(deck: Deck, { online = false } = {}): Promise<string> {
  // Only this script runs, whatever is in the emails.
  const policy = `default-src 'none'; script-src 'sha256-${await sha(js)}'; style-src 'unsafe-inline'; img-src data: blob:${online ? ' https:' : ''}; font-src data:; base-uri 'none'; form-action 'none'`;
  const parts: Record<string, string> = { TITLE: esc(deck.title), POLICY: policy, CSS: css, JS: js, DATA: await pack(deck) };
  return page.replace(/%(TITLE|POLICY|CSS|JS|DATA)%/g, (_: string, k: string) => parts[k]);
}
