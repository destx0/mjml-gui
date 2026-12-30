/**
 * Every check on a .mah project without the app, for `mah check` and CI:
 * what the code view marks (compile problems, links and images, entities,
 * contrast, headings, sizes, Compatibility), what the Export checks say of
 * the whole email (its size, `<style>`, bgcolor, mostly images…), and the
 * project's own rules. Rules turned off in project.json and `mah-ignore`
 * comments count here too.
 */
import type { Diagnostic } from '../codeEditor/diagnostics';
import { entityDiagnostics } from '../codeEditor/entities';
import { checkHtml } from '../codeEditor/htmlChecks';
import { ignoreRules } from '../codeEditor/ignore';
import { outlookCommentDiagnostics } from '../codeEditor/outlookComments';
import { compileMahSource } from '../mah/compile';
import type { MahHost } from '../mah/include';
import { MARK } from '../mah/lower';
import { compatData } from './data';
import { diagnose, visibleIssues } from './diagnose';
import { auditCompiledHtml } from './htmlAudit';
import { linkDiagnostics } from './linkChecks';
import { LintConfig, normalizeLint, runCustomRules, visibleText } from './lintConfig';
import { qualityIssues } from './quality';
import { velocityProblems, velocityWarnings } from '../codeEditor/vmBlocks';
import { htmlQuality, mahQuality } from './sourceQuality';
import { IncludeFiles, includesIn } from '../templating/includes';

export interface Finding {
  level: 'error' | 'warning' | 'info';
  file: string;
  line?: number;
  column?: number;
  rule: string;
  message: string;
}

/** A project's lint settings, from its project.json (none when it has none). */
export function projectLint(host: MahHost): LintConfig {
  try {
    return normalizeLint(JSON.parse(host.readFile('project.json') || '{}').lint);
  } catch {
    return normalizeLint(null);
  }
}

/** Rules that point at a line already: the whole-email checks don't repeat them. */
const ON_LINES = new Set(['contrast', 'headings', 'alt-filename', 'vague-link', 'small-text', 'touch-target', 'link-mismatch', 'link-anchor', 'nested-vml', 'image-http', 'lang', 'dir', 'layout-role', 'empty-link', 'image-link']);
const LEVEL = { error: 'error', warn: 'warning', info: 'info' } as const;

const positions = (src: string) => {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === 10) starts.push(i + 1);
  return (offset: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: offset - starts[lo] + 1 };
  };
};

/** What the text of one file says: links, images, entities and Compatibility (once its data is loaded). */
function sourceFindings(file: string, src: string, lint: LintConfig, stylesheet = false, html = false): Finding[] {
  const at = positions(src);
  const ignored = ignoreRules(src);
  const off = (rule: string) => lint.off.includes(rule);
  const out: Finding[] = [];
  const add = (list: Diagnostic[]) =>
    list.forEach((d) => {
      const rule = d.code || 'mah';
      const pos = at(d.start);
      if (!off(rule) && !ignored(pos.line, { rule, group: 'mah' })) out.push({ level: d.severity, file, ...pos, rule, message: d.message });
    });
  if (!stylesheet) add([...linkDiagnostics(src, off), ...entityDiagnostics(src), ...velocityWarnings(src)]);
  // Broken Velocity breaks the email: like a compile error, it can't be ignored.
  if (!stylesheet && !html) velocityProblems(src).forEach((d) => out.push({ level: 'error', file, ...at(d.start), rule: d.code!, message: d.message }));
  if (compatData()) {
    visibleIssues(diagnose(src, stylesheet ? { stylesheet } : html ? {} : { mah: true }), 'all').forEach((i) => {
      const pos = at(i.hit.start);
      // Whether it matters in your inboxes is a judgement: never an error here (`--strict` fails on warnings).
      if (!off(i.feature.slug) && !ignored(pos.line, { rule: i.feature.slug, group: 'compat' })) out.push({ level: 'warning', file, ...pos, rule: i.feature.slug, message: `${i.message}: ${i.feature.title}` });
    });
  }
  return out;
}

export const checkStylesheet = (file: string, src: string, lint: LintConfig) => sourceFindings(file, src, lint, true);

/** A component on its own: its text only (what it draws is checked in the emails using it). */
export const checkComponent = (file: string, src: string, lint: LintConfig) => sourceFindings(file, src, lint);

/** One HTML or Velocity email, as Studio's code view and the Export checks read it. */
export function checkHtmlEmail(file: string, src: string, lint: LintConfig, includes: IncludeFiles): { findings: Finding[]; bytes: number; tables: number } {
  const at = positions(src);
  const ignored = ignoreRules(src);
  const off = (rule: string) => lint.off.includes(rule);
  const findings: Finding[] = [];
  const add = (level: Finding['level'], start: number, rule: string, message: string) => {
    const pos = at(start);
    // Broken Velocity breaks the email: it can't be ignored.
    if (level !== 'error' && (off(rule) || ignored(pos.line, { rule, group: 'mah' }))) return;
    findings.push({ level, file, ...pos, rule, message });
  };
  checkHtml(src).forEach((e) => add(e.level ?? 'error', e.start ?? 0, e.code ?? 'html', e.message ?? ''));
  outlookCommentDiagnostics(src, off).forEach((d) => add(d.severity, d.start, d.code!, d.message));
  includesIn(src).forEach((i) => i.path && includes(i.path) === undefined && add('warning', i.start, 'velocity/include', `“${i.path}” isn't in this folder`));
  findings.push(...sourceFindings(file, src, lint, false, true));
  htmlQuality(src, off).forEach((d) => add(d.severity, d.start, d.code!, d.message));
  // A piece other emails bring in has no title or size of its own.
  if (/<(?:html|body)\b/i.test(src)) {
    const whole = (rule: string, level: keyof typeof LEVEL, message: string) => {
      if (off(rule) || ignored(0, { rule, group: 'mah' }) || ON_LINES.has(rule) || (rule.startsWith('link-') && rule !== 'link-noopener') || rule === 'entities') return;
      findings.push({ level: LEVEL[level], file, rule, message });
    };
    auditCompiledHtml(src).forEach((i) => whole(i.rule || i.id, i.level, i.text));
    qualityIssues(src).forEach((i) => whole(i.rule, i.level, i.text));
    runCustomRules(lint.custom, { text: visibleText(src), html: src, source: src }).forEach((h) =>
      findings.push({ level: h.rule.level === 'info' ? 'info' : 'warning', file, rule: `custom:${h.rule.id}`, message: `${h.rule.message} (${h.samples.join(', ')})` }),
    );
  }
  const seen = new Set<string>();
  return {
    findings: findings.filter((f) => {
      const key = `${f.line}:${f.column}:${f.rule}:${f.message}`;
      return !seen.has(key) && !!seen.add(key);
    }),
    bytes: new TextEncoder().encode(src).length,
    tables: (src.match(/<table\b/gi) || []).length,
  };
}

/** One email: its text, and the email it compiles to. */
export function checkEmail(file: string, src: string, host: MahHost, lint: LintConfig): { findings: Finding[]; bytes: number; tables: number } {
  const res = compileMahSource(src, { path: file, host, positions: true });
  const at = positions(src);
  const ignored = ignoreRules(src);
  const off = (rule: string) => lint.off.includes(rule);
  const findings: Finding[] = [];
  res.diagnostics.forEach((d) => {
    if (d.level === 'warning' && (off(d.code) || (d.line && (!d.file || d.file === file) && ignored(d.line, { rule: d.code, group: 'mah' })))) return;
    findings.push({ level: d.level, file: d.file || file, ...(d.line ? { line: d.line, column: d.column } : {}), rule: d.code, message: d.message });
  });
  findings.push(...sourceFindings(file, src, lint));
  const html = res.html.replace(new RegExp(`\\s+${MARK.at}="\\d+"`, 'g'), '');
  if (!res.diagnostics.some((d) => d.level === 'error')) {
    mahQuality(src, res.html, off).forEach((d) => {
      const pos = at(d.start);
      ignored(pos.line, { rule: d.code!, group: 'mah' }) || findings.push({ level: d.severity, file, ...pos, rule: d.code!, message: d.message });
    });
    const whole = (rule: string, level: keyof typeof LEVEL, message: string) => {
      if (off(rule) || ignored(0, { rule, group: 'mah' })) return;
      // The same rule is on its line already (components' links are checked in their own file).
      if (ON_LINES.has(rule) || rule.startsWith('link-') || rule === 'entities') return;
      findings.push({ level: LEVEL[level], file, rule, message });
    };
    auditCompiledHtml(html).forEach((i) => whole(i.rule || i.id, i.level, i.text));
    qualityIssues(html).forEach((i) => whole(i.rule, i.level, i.text));
    runCustomRules(lint.custom, { text: visibleText(html), html, source: src }).forEach((h) =>
      findings.push({ level: h.rule.level === 'info' ? 'info' : 'warning', file, rule: `custom:${h.rule.id}`, message: `${h.rule.message} (${h.samples.join(', ')})` }),
    );
  }
  const seen = new Set<string>();
  return {
    findings: findings.filter((f) => {
      const key = `${f.file}:${f.line}:${f.column}:${f.rule}:${f.message}`;
      return !seen.has(key) && !!seen.add(key);
    }),
    bytes: new TextEncoder().encode(html).length,
    tables: res.stats.tables,
  };
}
