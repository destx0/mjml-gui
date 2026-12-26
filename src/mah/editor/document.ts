import type { MahElement, MahNode } from '../ast';
import type { MahDocState } from './state';

/** Split a parsed file into what the canvas edits (body content) and what it keeps. */
export function splitDocument(nodes: MahNode[]): Pick<MahDocState, 'prefix' | 'body' | 'bodyBlank' | 'suffix'> & { content: MahNode[] } {
  const bodyAt = nodes.findIndex((n) => n.type === 'element' && n.name === 'body');
  if (bodyAt >= 0) {
    const body = nodes[bodyAt] as MahElement;
    const before = nodes.slice(0, bodyAt);
    const lastWs = before[before.length - 1];
    const bodyBlank = !!lastWs && lastWs.type === 'text' && (lastWs.value.match(/\n/g) || []).length >= 2;
    return { prefix: before, body: body.attrs.map((a) => ({ ...a })), bodyBlank, suffix: nodes.slice(bodyAt + 1), content: body.children };
  }
  const headAt = nodes.findIndex((n) => n.type === 'element' && n.name === 'head');
  return { prefix: nodes.slice(0, headAt + 1), body: null, bodyBlank: false, suffix: [], content: nodes.slice(headAt + 1) };
}
