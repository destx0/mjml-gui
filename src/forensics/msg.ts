/**
 * Reads an Outlook `.msg` file: a small file system (Compound File Binary)
 * holding one stream for each property of the message (MS-OXMSG). The HTML is
 * there as it is, or wrapped in compressed RTF (MS-OXRTFCP, MS-OXRTFEX), and
 * is taken out of it. Only what an email needs is read.
 */
import { EmlAddress, EmlPart, bytesToBinary, decodeCharset, parseAddressList, parseEml } from '../emlParse';
import type { Mail, MimeNode } from './mime';

const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
export const isMsg = (bytes: Uint8Array) => SIGNATURE.every((b, i) => bytes[i] === b);

/* ---------- the file system ---------- */

interface Entry {
  name: string;
  /** 1 a folder, 2 a stream, 5 the root. */
  type: number;
  left: number;
  right: number;
  child: number;
  start: number;
  size: number;
}

const FREE = 0xfffffffa;

export class CompoundFile {
  private view: DataView;
  private sector: number;
  private fat: number[] = [];
  private miniFat: number[] = [];
  private mini: Uint8Array;
  private entries: Entry[] = [];

  constructor(private bytes: Uint8Array) {
    if (!isMsg(bytes) || bytes.length < 512) throw new Error('This isn’t an Outlook .msg file');
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const v = this.view;
    this.sector = 1 << v.getUint16(30, true);
    // Which sectors hold the table of sectors: 109 in the header, the rest in a chain.
    const tables: number[] = [];
    for (let i = 0; i < 109; i++) tables.push(v.getUint32(76 + i * 4, true));
    const per = this.sector / 4;
    let next = v.getUint32(68, true);
    for (let guard = 0; next < FREE && guard < 100000; guard++) {
      const at = this.at(next);
      if (at + this.sector > bytes.length) break;
      for (let i = 0; i < per - 1; i++) tables.push(v.getUint32(at + i * 4, true));
      next = v.getUint32(at + (per - 1) * 4, true);
    }
    for (const t of tables) {
      if (t >= FREE) continue;
      const at = this.at(t);
      if (at + this.sector > bytes.length) continue;
      for (let i = 0; i < per; i++) this.fat.push(v.getUint32(at + i * 4, true));
    }
    const dir = this.chain(v.getUint32(48, true));
    const dv = new DataView(dir.buffer);
    for (let at = 0; at + 128 <= dir.length; at += 128) {
      const length = Math.max(0, Math.min(64, dv.getUint16(at + 64, true)) - 2);
      let name = '';
      for (let i = 0; i < length; i += 2) name += String.fromCharCode(dv.getUint16(at + i, true));
      this.entries.push({ name, type: dir[at + 66], left: dv.getUint32(at + 68, true), right: dv.getUint32(at + 72, true), child: dv.getUint32(at + 76, true), start: dv.getUint32(at + 116, true), size: dv.getUint32(at + 120, true) });
    }
    if (!this.entries.length) throw new Error('This .msg file is damaged');
    const miniTable = this.chain(v.getUint32(60, true));
    const mv = new DataView(miniTable.buffer);
    for (let i = 0; i + 4 <= miniTable.length; i += 4) this.miniFat.push(mv.getUint32(i, true));
    this.mini = this.chain(this.entries[0].start, this.entries[0].size);
  }

  private at = (sector: number) => (sector + 1) * this.sector;

  private chain(first: number, size = Infinity): Uint8Array {
    const parts: Uint8Array[] = [];
    let have = 0;
    const seen = new Set<number>();
    for (let s = first; s < FREE && have < size && !seen.has(s); s = this.fat[s] ?? FREE) {
      seen.add(s);
      const part = this.bytes.subarray(this.at(s), this.at(s) + this.sector);
      parts.push(part);
      have += part.length;
    }
    const out = new Uint8Array(Math.min(have, size));
    let at = 0;
    for (const p of parts) {
      out.set(p.subarray(0, out.length - at), at);
      at += p.length;
      if (at >= out.length) break;
    }
    return out;
  }

  /** What is in a folder (0: the root), by name. */
  list(folder = 0): Map<string, number> {
    const out = new Map<string, number>();
    const todo = [this.entries[folder]?.child ?? 0xffffffff];
    const seen = new Set<number>();
    while (todo.length) {
      const i = todo.pop()!;
      const e = this.entries[i];
      if (!e || seen.has(i)) continue;
      seen.add(i);
      out.set(e.name, i);
      todo.push(e.left, e.right);
    }
    return out;
  }

  read(index: number): Uint8Array {
    const e = this.entries[index];
    if (e.size >= this.view.getUint32(56, true)) return this.chain(e.start, e.size);
    const out = new Uint8Array(e.size);
    const seen = new Set<number>();
    let at = 0;
    for (let s = e.start; s < FREE && at < e.size && !seen.has(s); s = this.miniFat[s] ?? FREE) {
      seen.add(s);
      out.set(this.mini.subarray(s * 64, s * 64 + Math.min(64, e.size - at)), at);
      at += 64;
    }
    return out;
  }
}

/* ---------- compressed RTF ---------- */

const START =
  '{\\rtf1\\ansi\\mac\\deff0\\deftab720{\\fonttbl;}{\\f0\\fnil \\froman \\fswiss \\fmodern \\fscript \\fdecor MS Sans SerifSymbolArialTimes New RomanCourier{\\colortbl\\red0\\green0\\blue0\r\n\\par \\pard\\plain\\f0\\fs20\\b\\i\\u\\tab\\tx';

/** LZFu: runs copied from a ring of the last 4096 bytes. As a binary string. */
export function unpackRtf(bytes: Uint8Array): string {
  if (bytes.length < 16) return '';
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = v.getUint32(4, true);
  const kind = v.getUint32(8, true);
  if (kind === 0x414c454d) return bytesToBinary(bytes.subarray(16, 16 + size));
  if (kind !== 0x75465a4c) return '';
  const ring = new Uint8Array(4096);
  for (let i = 0; i < START.length; i++) ring[i] = START.charCodeAt(i);
  let write = START.length;
  const out: number[] = [];
  const put = (b: number) => {
    out.push(b);
    ring[write] = b;
    write = (write + 1) % 4096;
  };
  for (let at = 16; at < bytes.length && out.length < size; ) {
    const flags = bytes[at++];
    for (let bit = 0; bit < 8 && at < bytes.length && out.length < size; bit++) {
      if (!(flags & (1 << bit))) {
        put(bytes[at++]);
        continue;
      }
      const pair = (bytes[at] << 8) | bytes[at + 1];
      at += 2;
      const from = pair >> 4;
      if (from === write) return bytesToBinary(Uint8Array.from(out));
      for (let i = 0; i < (pair & 15) + 2; i++) put(ring[(from + i) % 4096]);
    }
  }
  return bytesToBinary(Uint8Array.from(out));
}

/** The HTML an RTF body was made from (`\fromhtml1`), or '' when it was made from none. */
export function htmlFromRtf(rtf: string): string {
  if (!/\\fromhtml1/.test(rtf.slice(0, 1000))) return '';
  const page = /\\ansicpg(\d+)/.exec(rtf)?.[1] || '1252';
  const charset = page === '65001' ? 'utf-8' : page === '932' ? 'shift_jis' : page === '936' ? 'gbk' : page === '949' ? 'euc-kr' : page === '950' ? 'big5' : `windows-${page}`;
  let out = '';
  let bytes = '';
  const flush = () => {
    if (bytes) out += decodeCharset(bytes, charset);
    bytes = '';
  };
  const text = (s: string) => {
    flush();
    out += s;
  };
  /** Of each open group: skipped (`\*\fonttbl`…), inside a tag, RTF only (`\htmlrtf`), characters after a \u. */
  let g = { skip: false, tag: false, rtf: false, uc: 1 };
  const stack: (typeof g)[] = [];
  let star = false;
  let drop = 0;
  const shown = () => !g.skip && (!g.rtf || g.tag);
  const token = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi;
  for (const m of rtf.matchAll(token)) {
    if (m[5] === '{') {
      stack.push({ ...g });
      star = false;
      drop = 0;
    } else if (m[5] === '}') {
      g = stack.pop() ?? g;
      drop = 0;
    } else if (m[1]) {
      const word = m[1].toLowerCase();
      const n = m[2] === undefined ? undefined : Number(m[2]);
      if (word === 'htmltag' || word === 'mhtmltag') {
        g.skip = word === 'mhtmltag';
        g.tag = word === 'htmltag';
      } else if (word === 'htmlrtf') g.rtf = n !== 0;
      else if (star || /^(?:fonttbl|colortbl|stylesheet|info|pntext)$/.test(word)) g.skip = true;
      else if (word === 'uc') g.uc = n ?? 1;
      else if (word === 'bin') drop = n ?? 0;
      else if (shown()) {
        if (word === 'u' && n !== undefined) {
          text(String.fromCharCode(n < 0 ? n + 65536 : n));
          drop = g.uc;
        } else if (word === 'par' || word === 'line') text('\r\n');
        else if (word === 'tab') text('\t');
        else {
          const sign = ({ lquote: '&lsquo;', rquote: '&rsquo;', ldblquote: '&ldquo;', rdblquote: '&rdquo;', bullet: '&bull;', endash: '&ndash;', emdash: '&mdash;' } as Record<string, string>)[word];
          if (sign) text(sign);
        }
      }
      star = false;
    } else if (m[3]) {
      if (drop) drop--;
      else if (shown()) bytes += String.fromCharCode(parseInt(m[3], 16));
    } else if (m[4]) {
      if (m[4] === '*') star = true;
      else if (drop) drop--;
      else if (shown()) {
        if (m[4] === '~') text('&nbsp;');
        else if (m[4] === '_') text('&shy;');
        else if (/[{}\\]/.test(m[4])) bytes += m[4];
      }
    } else if (m[6]) {
      const s = m[6].slice(drop);
      drop = Math.max(0, drop - m[6].length);
      if (shown()) bytes += s;
    }
  }
  flush();
  return out.trim();
}

/* ---------- the message ---------- */

const CODEPAGE: Record<number, string> = { 65001: 'utf-8', 20127: 'us-ascii', 28591: 'iso-8859-1', 28592: 'iso-8859-2', 28605: 'iso-8859-15', 932: 'shift_jis', 50220: 'iso-2022-jp', 50221: 'iso-2022-jp', 936: 'gbk', 54936: 'gb18030', 949: 'euc-kr', 950: 'big5', 20866: 'koi8-r' };
/** The Windows code page of a language (the low bits of a locale), for messages that name none. */
const LANGUAGE: Record<number, number> = { 0x04: 936, 0x05: 1250, 0x08: 1253, 0x0d: 1255, 0x01: 1256, 0x0e: 1250, 0x11: 932, 0x12: 949, 0x15: 1250, 0x19: 1251, 0x1f: 1254, 0x22: 1251 };
const charsetOf = (page: number | undefined) => (page ? CODEPAGE[page] || `windows-${page}` : 'windows-1252');

const base64 = (bytes: Uint8Array) => btoa(bytesToBinary(bytes));

function readMessage(file: CompoundFile, folder: number, depth: number): Mail {
  const names = file.list(folder);
  /** The fixed-size values: `[type, id]` with 8 bytes. The header before them is longer in the root. */
  const fixed = new Map<number, DataView>();
  const props = names.get('__properties_version1.0');
  if (props !== undefined) {
    const b = file.read(props);
    for (let at = depth ? 24 : 32; at + 16 <= b.length; at += 16) fixed.set(b[at + 2] | (b[at + 3] << 8), new DataView(b.buffer, b.byteOffset + at + 8, 8));
  }
  const number = (id: number) => fixed.get(id)?.getInt32(0, true);
  const page = number(0x3ffd) ?? LANGUAGE[(number(0x3ff1) ?? 0) & 0x3ff] ?? number(0x3fde);
  const reader = (list: Map<string, number>) => {
    const find = (id: string, type: string) => {
      const i = list.get(`__substg1.0_${id}${type}`);
      return i === undefined ? undefined : file.read(i);
    };
    return {
      find,
      text: (id: string): string => {
        const wide = find(id, '001F');
        if (wide) return decodeCharset(bytesToBinary(wide), 'utf-16le').replace(/\0+$/, '');
        const narrow = find(id, '001E');
        return narrow ? decodeCharset(bytesToBinary(narrow), charsetOf(page)).replace(/\0+$/, '') : '';
      },
    };
  };
  const { find, text } = reader(names);

  const head = text('007D').trim();
  // The headers it came with. A sent or saved message has none: they are made from what Outlook knows.
  const top = parseEml(`${unescapeHead(head)}\r\n\r\n`);
  const sender: EmlAddress = { name: text('0C1A') || text('0042'), address: text('5D01') || text('5D02') || text('39FE') || text('0C1F') || text('0065') };
  const recipients: { type: number; who: EmlAddress }[] = [];
  const attachments: EmlPart[] = [];
  const inline: EmlPart[] = [];
  const parts: MimeNode[] = [];

  names.forEach((index, name) => {
    if (name.startsWith('__recip_version1.0_')) {
      const list = file.list(index);
      const r = reader(list);
      const at = list.get('__properties_version1.0');
      let type = 1;
      if (at !== undefined) {
        const b = file.read(at);
        for (let i = 8; i + 16 <= b.length; i += 16) if ((b[i + 2] | (b[i + 3] << 8)) === 0x0c15) type = b[i + 8];
      }
      recipients.push({ type, who: { name: r.text('3001'), address: r.text('39FE') || r.text('3003') } });
    } else if (name.startsWith('__attach_version1.0_')) {
      const list = file.list(index);
      const r = reader(list);
      const inner = list.get('__substg1.0_3701000D');
      if (inner !== undefined && file.list(inner).has('__properties_version1.0')) {
        if (depth > 8) return;
        const mail = readMessage(file, inner, depth + 1);
        const child: MimeNode = { ...mail.tree };
        parts.push({ type: 'message/rfc822', filename: mail.subject, size: child.size, children: [child] });
        // Shown as a part; there is no file of it to give.
        return;
      }
      const data = r.find('3701', '0102');
      if (!data) return;
      const cid = r.text('3712').replace(/^<|>$/g, '');
      const filename = r.text('3707') || r.text('3704') || r.text('3001') || 'attachment';
      const contentType = r.text('370E') || typeOf(filename);
      const part: EmlPart = { filename, contentType, data: base64(data), ...(cid ? { cid } : {}) };
      (cid ? inline : attachments).push(part);
      parts.push({ type: contentType, filename, ...(cid ? { cid } : {}), size: data.length, children: [] });
    }
  });

  const raw = find('1013', '0102');
  const htmlText = raw ? '' : text('1013');
  let html = htmlText;
  if (raw) {
    const bin = bytesToBinary(raw);
    const said = /<meta[^>]+charset=["']?([\w-]+)/i.exec(bin.slice(0, 4000))?.[1];
    html = decodeCharset(bin, number(0x3fde) ? charsetOf(number(0x3fde)) : said || 'utf-8');
  }
  if (!html) {
    const rtf = find('1009', '0102');
    if (rtf) html = htmlFromRtf(unpackRtf(rtf));
  }
  const plain = text('1000');
  const of = (type: number) => recipients.filter((r) => r.type === type).map((r) => r.who);
  const subject = text('0037') || top.subject;
  const filetime = fixed.get(0x0039) ?? fixed.get(0x0e06);
  const when = filetime ? new Date(Number(filetime.getBigUint64(0, true) / 10000n) - 11644473600000) : null;
  const date = top.date || (when && !isNaN(when.getTime()) ? when.toUTCString() : '');
  const size = new TextEncoder();
  const bodies: MimeNode[] = [
    ...(plain ? [{ type: 'text/plain', size: size.encode(plain).length, children: [] }] : []),
    ...(html ? [{ type: 'text/html', size: size.encode(html).length, children: [] }] : []),
  ];
  const all = [...bodies, ...parts];
  const from = top.from ?? (sender.address.includes('@') || sender.name ? sender : null);
  const to = top.to.length ? top.to : of(1);
  const cc = top.cc.length ? top.cc : of(2);
  const line = (list: EmlAddress[]) => list.map((a) => (a.name ? `${a.name} <${a.address}>` : a.address)).join(', ');
  return {
    kind: 'msg',
    raw: '',
    headers: head
      ? top.headers
      : ([['From', from ? line([from]) : ''], ['To', line(to)], ['Cc', line(cc)], ['Subject', subject], ['Date', date], ['Message-ID', text('1035')]] as [string, string][]).filter(([, v]) => v),
    subject,
    from,
    to,
    cc,
    replyTo: top.replyTo.length ? top.replyTo : parseAddressList(text('0050')),
    date,
    html,
    text: plain,
    inline,
    attachments,
    tree: { type: 'application/vnd.ms-outlook', size: all.reduce((n, p) => n + p.size, 0), children: all },
  };
}

/** Header text is Unicode here; the parser wants bytes. */
const unescapeHead = (s: string) => (/[\u0080-\uffff]/.test(s) ? bytesToBinary(new TextEncoder().encode(s)) : s);

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', pdf: 'application/pdf', txt: 'text/plain', html: 'text/html', htm: 'text/html' };
const typeOf = (name: string) => TYPES[name.split('.').pop()!.toLowerCase()] || 'application/octet-stream';

export const mailFromMsg = (bytes: Uint8Array): Mail => readMessage(new CompoundFile(bytes), 0, 0);
