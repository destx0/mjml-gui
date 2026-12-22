/**
 * The Export checks that have a place (contrast, headings, small text, short
 * buttons, vague links…) as problems in the source, for the code editors and
 * `mah check`. They need the styles each text really gets, so:
 *
 * - .mah: the compiled email is read, whose elements carry their offset in
 *   the source (`compileMahSource(…, { positions: true })`). What comes from
 *   a component points at its use.
 * - Plain HTML: its own `<style>` is inlined into a copy first.
 *
 * Rule ids are the Export checks'.
 */
import type { Diagnostic } from '../codeEditor/diagnostics';
import { MahElement, MahNode, getAttr, isElement } from '../mah/ast';
import { inlineCss, parseCss } from '../mah/css';
import { MARK } from '../mah/lower';
import { parseMah } from '../mah/parse';
import { QualitySpot, qualityIssues } from './quality';

export const QUALITY_SOURCE = 'Export checks';

function toDiagnostics(src: string, spots: QualitySpot[], offsetOf: (n: MahElement) => number | undefined, isOff: (rule: string) => boolean): Diagnostic[] {
  const out: Diagnostic[] = [];
  const seen = new Set<string>();
  for (const s of spots) {
    if (isOff(s.rule)) continue;
    let start: number | undefined;
    for (let k = s.path.length - 1; k >= 0 && start === undefined; k--) start = offsetOf(s.path[k]);
    if (start === undefined) continue;
    const key = `${start}:${s.rule}:${s.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const name = /^<\/?[a-z][\w:-]*/i.exec(src.slice(start, start + 60));
    out.push({ severity: s.level === 'warn' ? 'warning' : 'info', message: s.text, start, end: start + (name?.[0].length ?? 1), source: QUALITY_SOURCE, code: s.rule });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Problems of a .mah source, from its compiled HTML (with positions). */
export function mahQuality(src: string, compiled: string, isOff: (rule: string) => boolean = () => false): Diagnostic[] {
  const spots: QualitySpot[] = [];
  qualityIssues(compiled, { onSpot: (s) => spots.push(s) });
  return toDiagnostics(
    src,
    spots,
    (n) => {
      const at = getAttr(n, MARK.at);
      return at ? Number(at) : undefined;
    },
    isOff,
  );
}

/** Problems of an HTML (or Velocity) email's source. */
export function htmlQuality(src: string, isOff: (rule: string) => boolean = () => false): Diagnostic[] {
  if (!/<[a-z]/i.test(src)) return [];
  const { doc } = parseMah(src);
  let css = '';
  const collect = (nodes: MahNode[]): void =>
    nodes.forEach((n) => {
      if (!isElement(n)) return;
      if (n.name === 'style') css += `${n.children.map((c) => (c.type === 'text' ? c.value : '')).join('')}\n`;
      else collect(n.children);
    });
  collect(doc.children);
  if (css.trim()) inlineCss(doc.children, parseCss(css));
  const spots: QualitySpot[] = [];
  qualityIssues(src, { doc, onSpot: (s) => spots.push(s) });
  return toDiagnostics(src, spots, (n) => n.start, isOff);
}
