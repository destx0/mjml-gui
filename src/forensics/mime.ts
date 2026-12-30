/** The parts of an email as they are nested, for the MIME view: what `parseEml` reads flat. */
import { ParsedEml, decodeBody, getHeader, headerText, parseEml, parseParams, splitEntity, splitMultipart } from '../emlParse';

export interface MimeNode {
  /** `multipart/alternative`, `text/html`… */
  type: string;
  charset?: string;
  encoding?: string;
  disposition?: string;
  filename?: string;
  cid?: string;
  /** Bytes once decoded (a multipart: of all in it). */
  size: number;
  children: MimeNode[];
}

/** An email to look at, from a `.eml` or a `.msg`. */
export interface Mail extends ParsedEml {
  kind: 'eml' | 'msg';
  /** The file as it came, one char a byte ('' for .msg: Outlook keeps no original). */
  raw: string;
  tree: MimeNode;
  /** `text/x-amp-html`, when it has one. */
  amp?: string;
}

export function mimeTree(raw: string): { tree: MimeNode; amp?: string } {
  let amp: string | undefined;
  const walk = (src: string, depth: number): MimeNode => {
    const { headers, body } = splitEntity(src);
    const ct = parseParams(getHeader(headers, 'content-type') || 'text/plain');
    const disp = parseParams(getHeader(headers, 'content-disposition'));
    const encoding = getHeader(headers, 'content-transfer-encoding').trim().toLowerCase();
    const name = disp.params.filename || ct.params.name;
    const cid = getHeader(headers, 'content-id').trim().replace(/^<|>$/g, '');
    const node: MimeNode = {
      type: ct.value || 'text/plain',
      ...(ct.params.charset ? { charset: ct.params.charset.toLowerCase() } : {}),
      ...(encoding ? { encoding } : {}),
      ...(disp.value ? { disposition: disp.value } : {}),
      ...(name ? { filename: disp.decoded.has('filename') || ct.decoded.has('name') ? name : headerText(name) } : {}),
      ...(cid ? { cid } : {}),
      size: 0,
      children: [],
    };
    if (depth < 12 && node.type.startsWith('multipart/') && ct.params.boundary) {
      node.children = splitMultipart(body, ct.params.boundary).map((p) => walk(p, depth + 1));
    } else if (depth < 12 && node.type === 'message/rfc822') {
      const inner = decodeBody(body, encoding);
      node.children = [walk(inner, depth + 1)];
      node.size = inner.length;
      return node;
    } else {
      const bin = decodeBody(body, encoding);
      node.size = bin.length;
      if (node.type === 'text/x-amp-html' && amp === undefined) amp = bin;
      return node;
    }
    node.size = node.children.reduce((n, c) => n + c.size, 0);
    return node;
  };
  const tree = walk(raw.replace(/^\uFEFF/, ''), 0);
  return { tree, amp };
}

/** A saved source may start with blank lines, or an mbox "From " line. */
const trimStart = (raw: string) => raw.replace(/^(?:\xef\xbb\xbf)?\s+/, '').replace(/^From [^\r\n]*\r?\n/, '');

export function mailFromEml(source: string): Mail {
  const raw = trimStart(source);
  return { ...parseEml(raw), kind: 'eml', raw, ...mimeTree(raw) };
}
