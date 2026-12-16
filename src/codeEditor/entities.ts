/**
 * HTML entity checks for the code view (and the delivery audit):
 *
 * - broken entities (`&nbsp` without `;`, `&NBSP;`, `&amp;nbsp;`), fixed to
 *   the entity meant (string-fix-broken-named-entities);
 * - named entities many inboxes don't know (`&check;`, `&starf;`), fixed to
 *   the same character's number (html-entities-not-email-friendly).
 *
 * Text only: `<style>` and `style=""`, comments, template code and link / image addresses
 * (where `&copy=2` is a query parameter) are skipped. Pure: offsets in,
 * diagnostics out.
 */
import { fixEnt } from 'string-fix-broken-named-entities';
import { notEmailFriendly, notEmailFriendlySetOnly } from 'html-entities-not-email-friendly';
import { templateRanges } from '../production';
import type { Diagnostic } from './diagnostics';

export const RULE_BROKEN = 'mah/broken-entity';
export const RULE_UNKNOWN = 'mah/unknown-entity';
export const RULE_UNFRIENDLY = 'mah/entity-not-email-friendly';

export type EntityDiagnostic = Diagnostic;

/** Ranges whose `&` is not an entity in the text: CSS, comments, URLs, template code. */
function skippedRanges(src: string): [number, number][] {
  const out: [number, number][] = templateRanges(src);
  const add = (re: RegExp, group = 0) => {
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const at = group ? m.index + m[0].indexOf(m[group]) : m.index;
      out.push([at, at + m[group].length]);
    }
  };
  add(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi);
  add(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi);
  add(/<!--(?!\[if|<!\[endif)[\s\S]*?-->/g);
  add(/\s(?:href|src|srcset|action|background|poster|cite|style|data-[\w-]+|url)\s*=\s*("[^"]*"|'[^']*')/gi, 1);
  return out.sort((a, b) => a[0] - b[0]);
}

const inside = (ranges: [number, number][], from: number, to: number) => ranges.some(([a, b]) => from < b && to > a);

export function entityDiagnostics(src: string): EntityDiagnostic[] {
  if (!src || src.indexOf('&') < 0) return [];
  const skip = skippedRanges(src);
  const out: EntityDiagnostic[] = [];
  let found: ReturnType<typeof fixEnt> = [];
  try {
    found = fixEnt(src, { cb: null }) as any[];
  } catch {
    found = [];
  }
  for (const r of (found as any[]) || []) {
    const { rangeFrom: start, rangeTo: end, rangeValEncoded, ruleName } = r;
    const was = src.slice(start, end);
    // Only real entities: the library also guesses at missing "&" (`break-word;` → `&ord;`).
    if (was[0] !== '&' || inside(skip, start, end)) continue;
    if (rangeValEncoded) {
      const double = /multiple-encoding/.test(ruleName);
      out.push({
        severity: 'warning',
        message: double ? `${was} is encoded twice: it shows as “${rangeValEncoded}” in the email.` : `Broken entity ${was}: did you mean ${rangeValEncoded}?`,
        start,
        end,
        source: 'Entities',
        code: RULE_BROKEN,
        fix: { title: `Change to ${rangeValEncoded}`, text: rangeValEncoded },
      });
    } else {
      out.push({ severity: 'warning', message: `Unknown entity ${was}: inboxes show it as typed.`, start, end, source: 'Entities', code: RULE_UNKNOWN });
    }
  }
  const re = /&([A-Za-z][A-Za-z0-9]{1,31});/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const name = m[1];
    if (!notEmailFriendlySetOnly.has(name)) continue;
    const start = m.index;
    const end = start + m[0].length;
    if (inside(skip, start, end) || out.some((d) => start < d.end && end > d.start)) continue;
    const text = `&${notEmailFriendly[name]};`;
    out.push({
      severity: 'warning',
      message: `${m[0]} isn’t known to every inbox: some show it as typed. Use ${text} (the same character).`,
      start,
      end,
      source: 'Entities',
      code: RULE_UNFRIENDLY,
      fix: { title: `Change to ${text}`, text },
    });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** `src` with every entity fix applied (single-pass O(N) assembly). */
export function fixEntities(src: string): string {
  const fixes = entityDiagnostics(src).filter((d) => d.fix);
  if (!fixes.length) return src;
  const parts: string[] = [];
  let at = 0;
  for (const d of fixes) {
    if (d.start < at) continue;
    parts.push(src.slice(at, d.start), d.fix!.text);
    at = d.end;
  }
  parts.push(src.slice(at));
  return parts.join('');
}
