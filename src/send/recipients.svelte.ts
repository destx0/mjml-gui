/** Who a test goes to: the addresses picked, what's being typed, and everyone remembered. */
import { keep } from '../core/fuzzy';
import type { EmlAddress } from '../emlParse';
import { forgetRecipient, isEmail, lastRecipients, recentRecipients, recipientNames, rememberRecipients, saveRecentRecipients } from '../sendTest';

export const sameAddr = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What's typed in the To field: addresses, or `Name <address>`, split on commas and spaces. */
export function parseTyped(text: string): EmlAddress[] {
  const out: EmlAddress[] = [];
  text.split(/[,;]+/).forEach((seg) => {
    const m = seg.match(/^\s*"?([^"<]*?)"?\s*<([^>]*)>\s*$/);
    if (m) m[2].trim() && out.push({ name: m[1].trim(), address: m[2].trim() });
    else seg.split(/\s+/).filter(Boolean).forEach((address) => out.push({ name: '', address }));
  });
  return out;
}

export interface Suggestion {
  address: string;
  name: string;
  /** Only remembered ones can be forgotten; the file's own are just shown. */
  recent: boolean;
}

export class Recipients {
  /** Picked for this send. */
  to = $state.raw<string[]>(lastRecipients());
  /** In the field, not picked yet. */
  typed = $state('');
  /** Remembered, most recent first. */
  saved = $state.raw<string[]>(recentRecipients());
  /** Names known, by lowercased address. */
  #names = $state.raw<Record<string, string>>(recipientNames());

  /** Picked plus typed: what Send would use. */
  readonly all = $derived([...this.to, ...parseTyped(this.typed).map((a) => a.address)]);
  readonly valid = $derived(this.all.length > 0 && this.all.every(isEmail));

  nameOf = (addr: string) => this.#names[addr.toLowerCase()] || '';
  /** `Name <address>`, or the address alone. */
  label = (addr: string) => (this.nameOf(addr) ? `${this.nameOf(addr)} <${addr}>` : addr);
  has = (addr: string) => this.to.some((v) => sameAddr(v, addr));

  learn(list: EmlAddress[]) {
    const known = list.filter((a) => a.name && isEmail(a.address));
    if (known.length) this.#names = { ...this.#names, ...Object.fromEntries(known.map((a) => [a.address.toLowerCase(), a.name])) };
  }

  add(...addrs: string[]) {
    addrs.forEach((a) => this.has(a) || (this.to = [...this.to, a]));
  }
  remove(...addrs: string[]) {
    this.to = this.to.filter((v) => !addrs.some((a) => sameAddr(v, a)));
  }
  toggle(addr: string) {
    this.has(addr) ? this.remove(addr) : this.add(addr);
  }

  /** Pick what's typed, and remember it. */
  commit() {
    const found = parseTyped(this.typed);
    this.typed = '';
    this.#keep(found);
    return found.length > 0;
  }
  /** Addresses from elsewhere (the command palette); only whole ones. */
  addTyped(text: string) {
    this.#keep(parseTyped(text).filter((a) => isEmail(a.address)));
  }
  #keep(found: EmlAddress[]) {
    if (!found.length) return;
    this.learn(found);
    saveRecentRecipients(found);
    this.saved = recentRecipients();
    this.add(...found.map((a) => a.address));
  }

  forget(addr: string) {
    forgetRecipient(addr);
    this.saved = recentRecipients();
    const { [addr.toLowerCase()]: _, ...rest } = this.#names;
    this.#names = rest;
  }

  /** After a send. */
  remember(delivered: string[]) {
    rememberRecipients(delivered, Object.fromEntries(delivered.map((a) => [a, this.nameOf(a)]).filter(([, n]) => n)));
    this.saved = recentRecipients();
  }

  /** Matches for `q`: the file's own people first, then everyone sent to before. Without `q`, all of them. */
  suggest(q: string, inFile: string[] = []): Suggestion[] {
    const pool: Suggestion[] = [];
    const seen = new Set(this.to.map((a) => a.toLowerCase()));
    const add = (address: string, recent: boolean) => {
      const key = address.toLowerCase();
      if (seen.has(key) || !isEmail(address)) return;
      seen.add(key);
      pool.push({ address, name: this.nameOf(address), recent });
    };
    inFile.forEach((a) => add(a, false));
    this.saved.forEach((a) => add(a, true));
    if (!q) return pool.slice(0, 8);
    const rank = ({ address, name }: Suggestion) => {
      const a = address.toLowerCase();
      const n = name.toLowerCase();
      return a.startsWith(q) || n.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : a.includes(q) || n.includes(q) ? 2 : 0;
    };
    const found = pool.filter(rank).sort((a, b) => rank(a) - rank(b));
    const hits = (found.length ? found : keep(pool, q, (s) => `${s.address} ${s.name}`)).slice(0, 8);
    // Typed a whole address that's the only match: nothing to suggest.
    return hits.length === 1 && sameAddr(hits[0].address, q) ? [] : hits;
  }
}
