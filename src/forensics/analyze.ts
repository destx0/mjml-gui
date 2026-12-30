/** Everything there is to say of one email, from its file. Pure but for the hash of the body. */
import { bytesToBinary } from '../emlParse';
import { Auth, HeaderNote, Hop, bodyIntact, headerNotes, journey, readAuth, readHops } from './headers';
import { Mail, mailFromEml } from './mime';
import { isMsg, mailFromMsg } from './msg';
import { StackHit, findStack } from './stack';
import { Trackers, findTrackers } from './trackers';

export interface Report {
  /** The file's name. */
  file: string;
  size: number;
  mail: Mail;
  auth: Auth;
  /** For each signature: the body is as it was signed (null: can't tell). */
  intact: (boolean | null)[];
  hops: Hop[];
  /** Seconds from written to delivered. */
  took: number | null;
  trackers: Trackers;
  stack: StackHit[];
  notes: HeaderNote[];
}

export const isMailFile = (f: { name: string; type?: string }) => /\.(?:eml|msg)$/i.test(f.name) || f.type === 'message/rfc822' || f.type === 'application/vnd.ms-outlook';

export async function analyze(file: string, bytes: Uint8Array): Promise<Report> {
  let mail: Mail;
  if (isMsg(bytes)) mail = mailFromMsg(bytes);
  else {
    mail = mailFromEml(bytesToBinary(bytes));
    if (!mail.headers.some(([k]) => /^(?:from|to|subject|date|received|mime-version|content-type|message-id)$/i.test(k))) throw new Error('This isn’t an email: it has no headers');
  }
  const readers = Array.from(new Set([...mail.to, ...mail.cc].map((a) => a.address).concat(mail.headers.filter(([k]) => /^(?:delivered-to|x-original-to|envelope-to)$/i.test(k)).map(([, v]) => v.replace(/[<>]/g, '').trim())))).filter((a) => a.includes('@'));
  const auth = readAuth(mail);
  const hops = readHops(mail);
  const trackers = findTrackers(mail.html, readers);
  return {
    file,
    size: bytes.length,
    mail,
    auth,
    intact: await Promise.all(auth.signatures.map((s) => bodyIntact(mail, s).catch(() => null))),
    hops,
    took: journey(mail, hops),
    trackers,
    stack: findStack(mail, trackers),
    notes: headerNotes(mail, auth),
  };
}
