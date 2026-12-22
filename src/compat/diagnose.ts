/**
 * Compatibility issues for a source: each feature found, its verdict over
 * the chosen clients and how loud to be about it.
 *
 *   avoid                → error
 *   progressive, outlook → warning
 *   partial              → hint (hover only, unless "All" shows hints)
 *   safe, unknown        → nothing
 *
 * Found on a layout-tag attribute, or `soft` in a project stylesheet: one
 * step quieter (the compiler turns those into the usual table fallbacks;
 * what's left is a cosmetic difference).
 */
import { analyzeSource, CompatHit } from './analyze';
import { CompatFeature, Target, Tier, TIER_RANK, Verdict, featureBySlug, shortClients, targetsFor, verdict } from './data';
import { CompatLevel } from './settings';

export type Severity = 'error' | 'warning' | 'hint';

export interface CompatIssue {
  hit: CompatHit;
  feature: CompatFeature;
  verdict: Verdict;
  severity: Severity;
  /** One line: where it fails. */
  message: string;
}

const SEVERITY_BY_TIER: Partial<Record<Tier, Severity>> = { avoid: 'error', progressive: 'warning', outlook: 'warning', partial: 'hint' };
const QUIETER: Record<Severity, Severity | null> = { error: 'warning', warning: 'hint', hint: null };

/**
 * Features that are enhancements by design: a media query is ignored by
 * classic Outlook (desktop needs none), a web font falls back to its stack.
 * They are never errors; on layout attributes, hover only. `<body>` is in
 * every HTML email: that some inboxes make it a `<div>` is for the hover.
 */
const CAPS: Record<string, [css: Severity, attr: Severity]> = {
  'css-at-media': ['hint', 'hint'],
  'css-at-font-face': ['warning', 'hint'],
  'html-body': ['hint', 'hint'],
};

function capSeverity(hit: CompatHit, severity: Severity | null): Severity | null {
  const cap = CAPS[hit.slug]?.[hit.onAttr ? 1 : 0];
  if (!severity || !cap) return severity;
  return SEVERITY_RANK[severity] > SEVERITY_RANK[cap] ? cap : severity;
}

export const SEVERITY_RANK: Record<Severity, number> = { error: 2, warning: 1, hint: 0 };

export function severityOf(tier: Tier, onAttr = false): Severity | null {
  const base = SEVERITY_BY_TIER[tier] || null;
  return base && onAttr ? QUIETER[base] : base;
}

/**
 * The line message: only where it fails ("Fails in Outlook Windows, Yahoo").
 * Partial support, notes and what to use instead are in the hover.
 */
export function issueMessage(v: Verdict, targets: Target[]) {
  return v.no.length ? `Fails in ${shortClients(v.no, targets)}` : `Partly works in ${shortClients(v.partial, targets)}`;
}

export interface DiagnoseOptions {
  families?: string[];
  webFonts?: string[];
  /** Hits already found in `src`. */
  hits?: CompatHit[];
  /** `src` is .mah (see AnalyzeOptions.mah). */
  mah?: boolean;
  /** `src` is a project stylesheet (see AnalyzeOptions.stylesheet). */
  stylesheet?: boolean;
}

/** Every feature found with a verdict worth mentioning (hints included). */
export function diagnose(src: string, opts: DiagnoseOptions = {}): CompatIssue[] {
  const targets = targetsFor(opts.families);
  const cache = new Map<string, { v: Verdict; message: string }>();
  const out: CompatIssue[] = [];
  (opts.hits || analyzeSource(src, { webFonts: opts.webFonts, mah: opts.mah, stylesheet: opts.stylesheet })).forEach((hit) => {
    const feature = featureBySlug(hit.slug);
    if (!feature) return;
    let known = cache.get(hit.slug);
    if (!known) {
      const found = verdict(feature, targets);
      cache.set(hit.slug, (known = { v: found, message: issueMessage(found, targets) }));
    }
    const { v, message } = known;
    const severity = capSeverity(hit, severityOf(v.tier, hit.onAttr || hit.soft));
    if (!severity) return;
    out.push({ hit, feature, verdict: v, severity, message });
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
