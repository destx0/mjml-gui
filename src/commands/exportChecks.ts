/** Export's checks: what is worth fixing before the email goes out. */
import type { Component, Editor } from 'grapesjs';
import { cmdCompatGuide, cmdGetHtml, cmdGetSource } from '../core/contracts';
import { showUnapplied, unappliedCode, unappliedText } from '../codeEditor/unapplied';
import { resolveCidRefs, toCidImages } from '../exportImages';
import { loadHtmlAudit } from '../compat/loadAudit';
import { qualityIssues } from '../compat/quality';
import { isRuleOff, lintConfig, runCustomRules, visibleText } from '../compat/lintConfig';
import { BLOCK_RULES, type BlockIssue, blockIssues } from '../mah/editor/issues';
import { getLibraryContext } from '../library/context';
import { headText } from '../inspector/emailSettings';
import { renderedScenarios } from '../templating/renderExport';
import { compatData, familyName } from '../compat/data';
import { groupIssues } from '../compat/diagnose';
import { emailIssues } from '../compat/emailIssues';
import { compatSettings } from '../compat/settings';
import { checkEmailUrls, emailUrls, urlFindings } from '../compat/urlCheck';
import { readAttr } from '../mah/editor/attrs';
import { loadProduction } from '../loadProduction';
import { type ExportCheck, imageChecks } from './imageChecks';

/** Things worth fixing before an email goes out. */
export async function exportChecks(editor: Editor): Promise<ExportCheck[]> {
  const checks: ExportCheck[] = [];
  const wrapper = editor.getWrapper();
  if (!wrapper) return checks;

  // First: everything below is about the email without it.
  const left = unappliedCode(editor);
  if (left) {
    checks.push({
      level: 'warn',
      text: `${unappliedText(left)}: exports have the last applied email`,
      detail: left.errors ? 'Fix the errors in the code and apply it, then export.' : 'Apply the code first to have it in the export.',
      action: { label: 'Show code', run: () => showUnapplied(editor) },
    });
  }

  let source = '';
  let html = '';
  try {
    source = String(editor.Commands.run(cmdGetSource) || '');
    html = ((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '';
  } catch {
    // Nothing to compile yet (empty editor).
  }
  // Another tool's code (`{{lead.First Name}}`): nothing here or in Java fills it in.
  const list = Array.from(new Set(source.match(/\{\{\s*[a-zA-Z]+\.[^{}]+\}\}/g) || []));
  if (list.length) {
    checks.push({ level: 'warn', text: `${list.length} {{…}} token${list.length === 1 ? '' : 's'} will print as written`, detail: `${list.join('\n')}\nVelocity doesn’t fill these in: use a $variable.` });
  }

  // Blocks on the canvas: grouped by rule, the first one to show.
  const byRule = new Map<string, BlockIssue[]>();
  blockIssues(editor).forEach((i) => byRule.set(i.rule, [...(byRule.get(i.rule) || []), i]));
  byRule.forEach((list, rule) => {
    const first = list[0];
    checks.push({
      level: list.some((i) => i.level === 'warn') ? 'warn' : 'info',
      text: list.length === 1 ? first.text : `${list.length}× ${BLOCK_RULES[rule] || first.text}`,
      detail: list.slice(0, 6).map((i) => i.text).join('\n'),
      target: first.cmp,
      rule,
      fix: first.fix && list.every((i) => i.fix) ? { label: list.length > 1 ? `${first.fix.label} all` : first.fix.label, run: () => list.forEach((i) => i.fix!.run()) } : undefined,
    });
  });
  !headText(editor, 'preheader') && checks.push({ rule: 'preheader', level: 'info', text: 'No preview text', detail: 'Inboxes show the first words of the email instead. Set it in Design with nothing selected.' });

  if (compatData() && compatSettings().level !== 'off') {
    const groups = groupIssues(emailIssues(editor).filter((i) => i.severity !== 'hint'));
    const errors = groups.filter((g) => g.severity === 'error');
    if (groups.length) {
      const clients = compatSettings().families.map(familyName).join(', ');
      checks.push({
        level: errors.length ? 'warn' : 'info',
        text: errors.length
          ? `${errors.length} feature${errors.length === 1 ? ' that fails' : 's that fail'} in many inboxes`
          : `${groups.length} feature${groups.length === 1 ? ' that needs' : 's that need'} a fallback in some inboxes`,
        detail: `${groups.map((g) => g.feature.title).slice(0, 8).join(', ')}${groups.length > 8 ? '…' : ''}\nChecked for ${clients}.`,
        action: { label: 'Details', run: () => editor.runCommand(cmdCompatGuide, { tab: 'email' }) },
      });
    }
  }

  checks.push(...imageChecks(editor, html));
  checks.push(...await deliveryChecks(html, await renderedScenarios(editor, html).catch(() => [])));
  checks.push(...qualityChecks(editor, html, source));
  checks.push(...(await bigImageChecks(editor, html)));
  // A rule the project turned off, and the same rule reported twice (canvas and compiled HTML): once.
  const seen = new Set<string>();
  return checks.filter((c) => {
    if (c.rule && isRuleOff(editor, c.rule)) return false;
    if (!c.rule) return true;
    if (seen.has(c.rule)) return false;
    seen.add(c.rule);
    return true;
  });
}

/** Accessibility, link and deliverability checks of the compiled email, and the project's own rules. */
export function qualityChecks(editor: Editor, html: string, source = ''): ExportCheck[] {
  const out: ExportCheck[] = qualityIssues(html).map((i) => ({ level: i.level, text: i.text, detail: i.detail, rule: i.rule }));
  const custom = lintConfig(editor).custom;
  if (custom.length) {
    const hits = runCustomRules(custom, { text: visibleText(html), html, source });
    hits.forEach((hit) =>
      out.push({
        level: hit.rule.level,
        text: `${hit.rule.message}${hit.count > 1 ? ` (${hit.count}×)` : ''}`,
        detail: `${hit.rule.detail ? `${hit.rule.detail}\n` : ''}Project rule “${hit.rule.id}”: /${hit.rule.pattern}/\n${hit.samples.join('\n')}`,
        rule: `custom:${hit.rule.id}`,
      }),
    );
  }
  return out;
}

/** Project images over 1 MB (slow on phones; some inboxes refuse big messages). */
async function bigImageChecks(editor: Editor, html: string): Promise<ExportCheck[]> {
  const { assetUrl } = getLibraryContext(editor);
  if (!assetUrl || typeof fetch === 'undefined') return [];
  const paths = new Set([...projectImages(html), ...resolveCidRefs(html, editor).found.map((f) => f.path)]);
  const big: string[] = [];
  for (const path of Array.from(paths)) {
    const url = assetUrl(path);
    if (!url) continue;
    try {
      const size = (await (await fetch(url)).blob()).size;
      if (size > 1024 * 1024) big.push(`${path} (${(size / 1024 / 1024).toFixed(1)} MB)`);
    } catch {
      // unreadable: skip
    }
  }
  return big.length
    ? [{ level: 'warn', rule: 'image-size', text: `${big.length} image${big.length === 1 ? '' : 's'} over 1 MB`, detail: `Big images load slowly on phones and make the message heavy. Resize them (PNG fixer).\n${big.join('\n')}` }]
    : [];
}

/**
 * The compiled email against Gmail's and Outlook's limits (size, <style>
 * size, bgcolor, VML widths). Images are covered by `imageChecks`.
 */
export async function deliveryChecks(html: string, rendered?: { name: string; html: string }[]): Promise<ExportCheck[]> {
  const [{ productionHtml }, { auditCompiledHtml }] = await Promise.all([loadProduction(), loadHtmlAudit()]);
  // Measured as it goes out: cleaned up and minified.
  const out = (h: string) => toCidImages(productionHtml(h)).html;
  return auditCompiledHtml(out(html), { rendered: rendered?.map((r) => ({ name: r.name, html: out(r.html) })) })
    .filter((issue) => issue.id !== 'svg' && issue.id !== 'cid')
    .map((issue) => ({ level: issue.level === 'info' ? 'info' : 'warn', text: issue.text, detail: issue.detail, rule: issue.rule || issue.id }));
}

/** The block that has this address, as a link or an image. */
function componentWithUrl(editor: Editor, url: string): Component | undefined {
  let found: Component | undefined;
  editor.getWrapper()?.onAll((cmp) => {
    if (found) return;
    const own = ['href', 'src', 'background-url', 'bg-image', 'link'].some((name) => String(readAttr(cmp, name) ?? cmp.getAttributes()[name] ?? '').replace(/&amp;/g, '&') === url);
    if (own) found = cmp;
  });
  return found;
}

/** Open every link and image of the email (needs internet): what's dead, and one line on the rest. */
export async function urlChecks(editor: Editor, html: string, onProgress?: (done: number, all: number) => void): Promise<{ checks: ExportCheck[]; summary: string }> {
  const { urls, templated, acts } = emailUrls(html);
  const left = [templated && `${templated} with template code`, acts && `${acts} unsubscribe or confirm`].filter(Boolean).join(', ');
  if (!urls.length) return { checks: [], summary: `Nothing to open${left ? ` (left out: ${left})` : ''}.` };
  const results = await checkEmailUrls(urls, (done) => onProgress?.(done, urls.length));
  if (results.every((r) => r.offline)) throw new Error('No internet: nothing could be opened.');
  const found = urlFindings(urls, results);
  return {
    checks: found.map((f) => ({ level: f.level === 'info' ? 'info' : 'warn', text: f.text, detail: f.detail, target: componentWithUrl(editor, f.url) })),
    summary: `${urls.length - found.filter((f) => f.level !== 'info').length} of ${urls.length} fine${left ? `. Left out: ${left}` : ''}`,
  };
}

/** Project images in the compiled email (`assets/…`), whatever the mode. */
export const projectImages = (html: string) => toCidImages(html, 'rfc').images;
