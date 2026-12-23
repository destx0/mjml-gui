/** Sending the output as a test, from Studio's own dialog: who it goes to, and the send. */
import { loadProduction } from '../../loadProduction';
import { Recipients, sameAddr } from '../../send/recipients.svelte';
import { type SendPart, isEmail, postSend, sendStatus } from '../../sendTest';
import { pref } from '../../settings/preferences';
import { confirm } from '../../workspace/ui/kit';
import { titleOf } from '../toolsInfo';
import type { Doc } from './types';
import type { StudioUi } from './ui.svelte';

export interface StudioSendDeps {
  ui: StudioUi;
  isClosed: () => boolean;
  getCurrent: () => Doc | null;
  previewHtml: () => string;
  payloadOf: (html: string) => Promise<{ html: string; inline: SendPart[] }>;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export class StudioSend {
  readonly #deps: StudioSendDeps;
  /** The server's sending address. */
  from = $state('');
  /** While the dialog is open. */
  to = $state.raw<Recipients | null>(null);
  subject = $state('');
  sending = $state(false);
  error = $state('');

  constructor(deps: StudioSendDeps) {
    this.#deps = deps;
    void sendStatus().then((st) => {
      if (deps.isClosed()) return;
      this.from = st.from || '';
      deps.ui.canSend = !!st.enabled;
    });
  }

  /** Listed first: what was added here, and last time's that aren't remembered any more. */
  #first = $state.raw<string[]>([]);
  /** Everyone listed, ticked or not. */
  readonly people = $derived([...this.#first, ...(this.to?.saved ?? []).filter((a) => !this.#first.some((f) => sameAddr(f, a)))]);
  /** …that match what's typed. */
  readonly shown = $derived.by(() => {
    const q = this.to?.typed.trim().toLowerCase();
    return q ? this.people.filter((a) => a.toLowerCase().includes(q) || this.to!.nameOf(a).toLowerCase().includes(q)) : this.people;
  });

  open = () => {
    const { ui, getCurrent, previewHtml, say } = this.#deps;
    if (!ui.canSend) return say('Sending is not set up on this server', 'error');
    const d = getCurrent();
    this.subject = d ? titleOf(previewHtml(), d.name) : '';
    this.error = '';
    const r = new Recipients();
    this.#first = r.to.filter((a) => !r.saved.some((s) => sameAddr(s, a)));
    this.to = r;
  };
  close = () => (this.to = null);

  /** Adds what's typed; false when some of it isn't an address (nothing is added then). */
  add = (): boolean => {
    const r = this.to;
    const typed = r?.typed.trim();
    if (!r || !typed) return true;
    const bad = r.all.slice(r.to.length).filter((a) => !isEmail(a));
    this.error = bad.length ? `Not an address: ${bad.join(', ')}` : '';
    if (bad.length) return false;
    const listed = this.people;
    r.commit();
    this.#first = [...r.to.filter((a) => !listed.some((p) => sameAddr(p, a))), ...this.#first];
    return true;
  };

  forget = (addr: string) => {
    this.#first = this.#first.filter((a) => !sameAddr(a, addr));
    this.to?.remove(addr);
    this.to?.forget(addr);
  };

  send = async () => {
    const { ui, getCurrent, previewHtml, payloadOf, say } = this.#deps;
    const d = getCurrent();
    const r = this.to;
    if (this.sending || !r || !d || !ui.ready || !this.add()) return;
    const to = this.people.filter(r.has);
    if (!to.length) return void (this.error = 'Tick at least one address');
    const over = pref('sendAskOver');
    if (over && to.length > over && !(await confirm('Send it to them all?', `This email to ${to.length} addresses.`, 'Send'))) return;
    this.sending = true;
    this.error = '';
    const shown = previewHtml();
    const msg = await payloadOf(shown).catch(() => ({ html: shown, inline: [] as SendPart[] }));
    // Without it (the module didn't load) the email goes out as HTML only.
    const text = await loadProduction().then(({ plainText }) => plainText(shown), () => undefined);
    const res = await postSend({ to, subject: titleOf(shown, d.name), html: msg.html, text, ...(msg.inline.length ? { inline: msg.inline } : {}) });
    this.sending = false;
    if (!res.ok) return void (this.error = res.error);
    r.remember(to);
    if (this.to === r) this.close();
    say(`Sent to ${res.to.join(', ')}`, 'ok');
  };
}
