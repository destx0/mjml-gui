/**
 * A project's lint settings (`project.json` → `lint`): checks turned off
 * ("Dismiss" on a check) and the project's own rules, a pattern each:
 *
 *   { "off": ["small-text"],
 *     "custom": [{ "id": "no-lorem", "pattern": "lorem ipsum", "message": "Placeholder text left in",
 *                  "level": "warn", "scope": "text" }] }
 *
 * `scope`: `text` (what the reader sees), `html` (the compiled email) or
 * `source` (the .mah file). Patterns are regular expressions, case-insensitive.
 */
import type { Editor } from 'grapesjs';
import { getLibraryActions } from '../library/context';

export type LintScope = 'text' | 'html' | 'source';

export interface CustomRule {
  id: string;
  pattern: string;
  message: string;
  level: 'warn' | 'info';
  scope: LintScope;
  /** Optional: why it matters / how to fix (tooltip). */
  detail?: string;
}

export interface LintConfig {
  off: string[];
  custom: CustomRule[];
}

export const evLintConfig = 'mah:lint-config';

const configs = new WeakMap<object, LintConfig>();

const ruleId = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'rule';

/** Clean a stored config (anything missing or malformed is dropped). */
export function normalizeLint(raw: unknown): LintConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const off = Array.isArray(r.off) ? r.off.filter((x): x is string => typeof x === 'string') : [];
  const custom = (Array.isArray(r.custom) ? r.custom : [])
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object' && typeof (c as any).pattern === 'string' && !!(c as any).pattern)
    .map((c) => ({
      id: ruleId(String(c.id || c.message || c.pattern)),
      pattern: String(c.pattern),
      message: String(c.message || `Matches /${c.pattern}/`),
      level: c.level === 'info' ? ('info' as const) : ('warn' as const),
      scope: (['text', 'html', 'source'].includes(String(c.scope)) ? c.scope : 'text') as LintScope,
      ...(typeof c.detail === 'string' && c.detail ? { detail: c.detail } : {}),
    }));
  return { off: Array.from(new Set(off)), custom };
}

export const lintConfig = (editor: Editor): LintConfig => configs.get(editor) || { off: [], custom: [] };

/** Set the open project's config (the workspace does this on open). */
export function setLintConfig(editor: Editor, cfg: unknown): void {
  configs.set(editor, normalizeLint(cfg));
  editor.trigger?.(evLintConfig);
}

/** Change and save the config (into project.json when a project is open). */
export async function saveLintConfig(editor: Editor, next: LintConfig): Promise<void> {
  const cfg = normalizeLint(next);
  configs.set(editor, cfg);
  editor.trigger?.(evLintConfig);
  await getLibraryActions(editor)?.saveProjectSettings?.({ lint: cfg });
}

/** Turn a rule off ("Dismiss") or back on. */
export function setRuleOff(editor: Editor, rule: string, off = true): Promise<void> {
  const cfg = lintConfig(editor);
  const list = cfg.off.filter((r) => r !== rule);
  if (off) list.push(rule);
  return saveLintConfig(editor, { ...cfg, off: list });
}

export const isRuleOff = (editor: Editor, rule?: string) => !!rule && lintConfig(editor).off.includes(rule);

export interface CustomHit {
  rule: CustomRule;
  count: number;
  samples: string[];
}

/** Run the project's rules over the email (each scope's text given). */
export function runCustomRules(rules: CustomRule[], texts: Record<LintScope, string>): CustomHit[] {
  const out: CustomHit[] = [];
  for (const rule of rules) {
    let re: RegExp;
    try {
      re = new RegExp(rule.pattern, 'gi');
    } catch {
      continue;
    }
    const text = texts[rule.scope] || '';
    const samples: string[] = [];
    let count = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (!m[0]) break;
      count++;
      if (samples.length < 3) samples.push(m[0].slice(0, 60));
    }
    count && out.push({ rule, count, samples });
  }
  return out;
}

/** What a reader sees: the compiled email's text (no tags, styles, comments). */
export function visibleText(html: string): string {
  return html
    .replace(/<head\b[\s\S]*?<\/head>/i, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#?[a-z0-9]+;/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}
