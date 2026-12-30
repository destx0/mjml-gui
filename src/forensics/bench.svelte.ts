/** What the Email forensics page works with: the emails opened, the one shown, and how it is shown. */
import { type Report, analyze } from './analyze';

export type Tab = 'summary' | 'trackers' | 'auth' | 'route' | 'parts' | 'headers';

export const TABS: { value: Tab; label: string; title: string }[] = [
  { value: 'summary', label: 'Summary', title: 'Who sent it, how it was made, what stands out' },
  { value: 'trackers', label: 'Trackers', title: 'Hidden pixels and counted links' },
  { value: 'auth', label: 'Sender', title: 'SPF, DKIM, DMARC and ARC: is it really from them?' },
  { value: 'route', label: 'Route', title: 'The servers it went through, and how long each took' },
  { value: 'parts', label: 'Parts', title: 'MIME structure and attachments' },
  { value: 'headers', label: 'Headers', title: 'Every header, as it came' },
];

export class Bench {
  reports = $state.raw<Report[]>([]);
  at = $state(0);
  tab = $state<Tab>('summary');
  phone = $state(false);
  images = $state(false);
  marks = $state(true);
  /** What the report points at in the email: `p0` a pixel, `l3` a link. */
  spot = $state.raw<{ id: string } | null>(null);
  message = $state<{ text: string; bad?: boolean } | null>(null);
  busy = $state(false);

  get cur(): Report | null {
    return this.reports[this.at] ?? null;
  }

  select(i: number) {
    this.at = i;
    this.spot = null;
    this.images = false;
  }

  remove(i: number) {
    this.reports = this.reports.filter((_, n) => n !== i);
    this.select(Math.max(0, Math.min(this.at > i ? this.at - 1 : this.at, this.reports.length - 1)));
  }

  /** Reads them; the first one read is shown. */
  async add(files: { name: string; bytes: () => Promise<Uint8Array> }[]) {
    if (!files.length) return;
    this.busy = true;
    this.message = null;
    const failed: string[] = [];
    let first = -1;
    for (const f of files) {
      try {
        const report = await analyze(f.name, await f.bytes());
        const same = this.reports.findIndex((r) => r.file === report.file && r.size === report.size);
        if (same < 0) this.reports = [...this.reports, report];
        if (first < 0) first = same < 0 ? this.reports.length - 1 : same;
      } catch (err) {
        failed.push(`${f.name}: ${err instanceof Error && err.message ? err.message : 'couldn’t be read'}`);
      }
    }
    this.busy = false;
    if (first >= 0) this.select(first);
    if (failed.length) this.message = { text: failed.length === 1 ? failed[0] : `${failed.length} files couldn’t be read. ${failed[0]}`, bad: true };
  }

  addFiles = (files: File[]) => this.add(files.map((f) => ({ name: f.name, bytes: async () => new Uint8Array(await f.arrayBuffer()) })));

  /** An email's source, pasted. */
  addSource = (text: string) => this.add([{ name: 'Pasted email.eml', bytes: async () => new TextEncoder().encode(text) }]);

  /** An email attached to this one. */
  openAttached(name: string, base64: string) {
    const bin = atob(base64);
    return this.add([{ name: /\.(?:eml|msg)$/i.test(name) ? name : `${name}.eml`, bytes: async () => Uint8Array.from(bin, (c) => c.charCodeAt(0)) }]);
  }
}

/** Text that starts as an email's source does: header lines. */
export const looksLikeSource = (text: string) => /^\s*(?:From [^\n]+\n)?(?:[A-Za-z][\w-]*:[^\n]*(?:\r?\n[ \t][^\n]*)*\r?\n){3}/.test(text) && /^(?:from|to|subject|received|mime-version|message-id|delivered-to|return-path):/im.test(text.slice(0, 20000));

export const headerSource = (r: Report) => r.mail.raw ? (/^[\s\S]*?(?=\r?\n\r?\n|$)/.exec(r.mail.raw)?.[0] ?? '') : r.mail.headers.map(([k, v]) => `${k}: ${v}`).join('\n');

export const sizeOf = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
