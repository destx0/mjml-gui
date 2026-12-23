/** One email that can be sent: the open design, an added .eml, or a file of the open folder. */
import { decodeCharset, parseEml, type EmlAddress } from '../emlParse';
import type { SendPart } from '../sendTest';
import type { StoredEml } from './library';

export interface Compiled {
  subject: string;
  html: string;
  text: string;
  inline: SendPart[];
  attachments: SendPart[];
  from: EmlAddress | null;
  to: EmlAddress[];
  cc: EmlAddress[];
  replyTo: EmlAddress[];
}

export const DESIGN_ID = 'design';

export class SendItem {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly addedAt: number;
  /** File bytes as a binary string; null for the open design. */
  readonly raw: string | null;
  /** In the open folder: its path there, and the file's modified time. */
  path?: string;
  modified?: number;

  sentAt = $state<number>();
  /** Subject typed over the original. */
  subject = $state<string>();
  compiled = $state.raw<Compiled>();
  /** Why it can't be sent. */
  error = $state<string>();
  /** Why the last send of it failed. */
  sendError = $state<string>();
  /** Goes with the others in one send. */
  ticked = $state(false);

  readonly original = $derived(this.compiled?.subject ?? '');
  readonly subjectLine = $derived(this.subject ?? this.original);
  readonly changed = $derived(this.subject !== undefined && this.subject !== this.original);
  readonly sendable = $derived(!!this.compiled && !this.error);
  /** The file's own recipients: suggested, never prefilled. */
  readonly people = $derived([...(this.compiled?.to ?? []), ...(this.compiled?.cc ?? [])]);

  constructor(rec: Omit<StoredEml, 'raw'> & { raw: string | null }) {
    this.id = rec.id;
    this.name = rec.name;
    this.size = rec.size;
    this.addedAt = rec.addedAt;
    this.raw = rec.raw;
    this.sentAt = rec.sentAt;
    this.subject = rec.subject;
  }

  get isDesign() {
    return this.raw === null;
  }

  #source?: string;
  /** The file as text, for the Source view. */
  get source() {
    return (this.#source ??= decodeCharset(this.raw ?? ''));
  }

  parse() {
    if (this.raw === null || this.compiled || this.error) return;
    try {
      const { subject, html, text, inline, attachments, from, to, cc, replyTo } = parseEml(this.raw);
      this.compiled = { subject, html, text, inline, attachments, from, to, cc, replyTo };
      if (!html && !text) this.error = 'No HTML or text body in this file.';
    } catch {
      this.error = 'This file couldn’t be read as an email.';
    }
  }

  stored(): StoredEml {
    return { id: this.id, name: this.name, raw: this.raw ?? '', size: this.size, addedAt: this.addedAt, sentAt: this.sentAt, subject: this.subject };
  }
}
