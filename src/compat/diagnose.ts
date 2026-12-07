/**
 * Compatibility issues for a source: each feature found, its verdict over
 * the chosen clients and how loud to be about it.
 *
 *   avoid                → error
 *   progressive, outlook → warning
 *   partial              → hint (hover only, unless "All" shows hints)
 *   safe, unknown        → nothing
 *
 * Found on an MJML attribute: one step quieter (MJML compiles those with
 * the usual table fallbacks; what's left is a cosmetic difference).
 */
import { analyzeSource, CompatHit } from './analyze';
import { CompatFeature, Target, Tier, TIER_RANK, Verdict, alternativeFor, compressClients, featureBySlug, targetsFor, tierInfo, verdict } from './data';
import { CompatLevel } from './settings';

export type Severity = 'error' | 'warning' | 'hint';

export interface CompatIssue {
  hit: CompatHit;
  feature: CompatFeature;
  verdict: Verdict;
  severity: Severity;
  /** One line: what fails where, and what to use. */
  message: string;
}

const SEVERITY_BY_TIER: Partial<Record<Tier, Severity>> = { avoid: 'error', progressive: 'warning', outlook: 'warning', partial: 'hint' };
const QUIETER: Record<Severity, Severity | null> = { error: 'warning', warning: 'hint', hint: null };

/**
 * Features that are enhancements by design: a media query is ignored by
 * classic Outlook (desktop needs none), a web font falls back to its stack.
 * They are never errors; on MJML attributes, hover only.
 */
const CAPS: Record<string, [css: Severity, mjml: Severity]> = {
  'css-at-media': ['hint', 'hint'],
  'css-at-font-face': ['warning', 'hint'],
};

function capSeverity(hit: CompatHit, severity: Severity | null): Severity | null {
  const cap = CAPS[hit.slug]?.[hit.mjml ? 1 : 0];
  if (!severity || !cap) return severity;
  return SEVERITY_RANK[severity] > SEVERITY_RANK[cap] ? cap : severity;
}

export const SEVERITY_RANK: Record<Severity, number> = { error: 2, warning: 1, hint: 0 };

export function severityOf(tier: Tier, mjml = false): Severity | null {
  const base = SEVERITY_BY_TIER[tier] || null;
  return base && mjml ? QUIETER[base] : base;
}

/** "gap: fails in Gmail (all), Outlook Windows (classic). Use instead: …" */
export function issueMessage(f: CompatFeature, v: Verdict, targets: Target[], mjml = false) {
  const name = f.title.replace(/ (property|element|attribute)$/, '');
  const parts: string[] = [];
  if (v.no.length) parts.push(`${name}: not supported in ${compressClients(v.no, targets, false)}`);
  else parts.push(`${name}: partly supported in ${compressClients(v.partial, targets, false)}`);
  if (v.no.length && v.partial.length) parts.push(`partly in ${compressClients(v.partial, targets, false)}`);
  let msg = `${parts.join('; ')}. ${tierInfo(v.tier).label}.`;
  if (mjml) msg += ' MJML keeps the layout working; the look differs there.';
  const alt = v.tier === 'avoid' || v.tier === 'progressive' || v.tier === 'outlook' ? alternativeFor(f.slug) : undefined;
  if (alt) msg += ` Instead: ${alt}`;
  return msg;
}

export interface DiagnoseOptions {
  families?: string[];
  webFonts?: string[];
  /** Hits already found in `src`. */
  hits?: CompatHit[];
}

/** Every feature found with a verdict worth mentioning (hints included). */
export function diagnose(src: string, opts: DiagnoseOptions = {}): CompatIssue[] {
  const targets = targetsFor(opts.families);
  const cache = new Map<string, Verdict>();
  const out: CompatIssue[] = [];
  (opts.hits || analyzeSource(src, { webFonts: opts.webFonts })).forEach((hit) => {
    const feature = featureBySlug(hit.slug);
    if (!feature) return;
    const v = cache.get(hit.slug) || verdict(feature, targets);
    cache.set(hit.slug, v);
    const severity = capSeverity(hit, severityOf(v.tier, hit.mjml));
    if (!severity) return;
    out.push({ hit, feature, verdict: v, severity, message: issueMessage(feature, v, targets, hit.mjml) });
  });
  return out;
}

/** Issues to show as markers at a level. */
export function visibleIssues(issues: CompatIssue[], level: CompatLevel) {
  if (level === 'off') return [];
  return issues.filter((i) => i.severity !== 'hint' && (level === 'all' || i.severity === 'error'));
}

export interface IssueGroup {
  feature: CompatFeature;
  verdict: Verdict;
  /** Loudest severity among its hits. */
  severity: Severity;
  hits: CompatIssue[];
}

/** One row per feature, loudest first. */
export function groupIssues(issues: CompatIssue[]): IssueGroup[] {
  const groups = new Map<string, IssueGroup>();
  issues.forEach((i) => {
    const g = groups.get(i.feature.slug);
    if (!g) groups.set(i.feature.slug, { feature: i.feature, verdict: i.verdict, severity: i.severity, hits: [i] });
    else {
      g.hits.push(i);
      if (SEVERITY_RANK[i.severity] > SEVERITY_RANK[g.severity]) g.severity = i.severity;
    }
  });
  return Array.from(groups.values()).sort(
    (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || TIER_RANK[b.verdict.tier] - TIER_RANK[a.verdict.tier] || a.feature.title.localeCompare(b.feature.title),
  );
}

export function countIssues(issues: CompatIssue[]) {
  return {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
    hints: issues.filter((i) => i.severity === 'hint').length,
  };
}
