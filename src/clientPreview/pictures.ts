/**
 * Pictures blocked: many office inboxes show an email without its pictures until
 * somebody asks for them. Those from the web are not loaded; the ones in the email
 * itself (`cid:`, here the app's own files, `blob:` and `data:`) still show, as there.
 * For every preview at once, and gone with the page: nobody finds it on a week later.
 */
let off = false;
const listeners = new Set<() => void>();

export const picturesOff = () => off;
export function setPicturesOff(on: boolean) {
  if (on === off) return;
  off = on;
  Array.from(listeners).forEach((fn) => fn());
}
export function onPicturesOff(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

const POLICY = "img-src 'self' blob: data:";
/** `html` whose frame loads no picture from the web. */
export function withoutPictures(html: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${POLICY}">`;
  const head = /<head(?:\s[^>]*)?>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + meta + html.slice(head.index + head[0].length);
  const top = /^\s*(?:<!doctype[^>]*>)?\s*(?:<html(?:\s[^>]*)?>)?/i.exec(html)![0];
  return top + meta + html.slice(top.length);
}
