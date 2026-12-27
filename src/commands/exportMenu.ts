import type { Component, Editor } from 'grapesjs';
import type { RequiredPluginOptions } from '../types';
import { cmdCompatGuide, cmdExportCases, cmdExportEml, cmdExportMenu, cmdGetHtml, cmdGetSource, cmdSendPanel } from '../core/contracts';
import { showUnapplied, unappliedCode, unappliedText, warnUnapplied } from '../codeEditor/unapplied';
import { downloadFile, downloadName, fileText } from '../exportFiles';
import { CidMode, cidMode, resolveCidRefs, setCidMode, toCidImages } from '../exportImages';
import { SVG_WARNING, isSvgSource } from '../inspector/imageSource';
import { cidName } from '../placeholder';
import { loadHtmlAudit } from '../compat/loadAudit';
import { qualityIssues } from '../compat/quality';
import { isRuleOff, lintConfig, runCustomRules, setRuleOff, visibleText } from '../compat/lintConfig';
import { openLintRules } from '../compat/lintRules';
import { BLOCK_RULES, BlockIssue, blockIssues } from '../mah/editor/issues';
import { getLibraryContext } from '../library/context';
import { assetForCid } from '../cidAssets';
import { FontMode, fontMode, getWebFonts, inlineFontBytes, setFontMode, usedFaces } from '../webFonts';
import { uiIcon, UiIconName } from '../icons';
import { headText } from '../inspector/emailSettings';
import { hasTemplates, loadRenderData, renderTemplateOutput, renderWithData, renderedScenarios } from '../templating/renderExport';
import { getTemplateDataStore } from '../templating';
import { parseScenarios } from '../templating/scenarios';
import { compatData, familyName } from '../compat/data';
import { groupIssues } from '../compat/diagnose';
import { emailIssues } from '../compat/emailIssues';
import { compatSettings } from '../compat/settings';
import { checkEmailUrls, emailUrls, urlFindings } from '../compat/urlCheck';
import { readAttr } from '../mah/editor/attrs';
import { sendStatus } from '../sendTest';
import { loadProduction } from '../loadProduction';
import { OutputMode, outputMode, setOutputMode } from '../outputMode';

export { cmdExportMenu };
/** The open file's `.mah` source. */
export const cmdDownloadSource = 'mah-download-source';
export const cmdDownloadHtml = 'mjml-download-html';
/** The compiled email as a Velocity template (`.vm`): what the Java pipeline merges with data. */
export const cmdDownloadVm = 'mjml-download-vm';
export const cmdCopyHtml = 'mjml-copy-html';

const asExported = async (html: string) => toCidImages((await loadProduction()).productionHtml(html)).html;

/** The compiled HTML as exported: cleaned up and minified (see production.ts), project images as `cid:` references. */
export const exportHtml = async (editor: Editor): Promise<string> =>
  asExported(((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '');

/** Compiled HTML with VM/template syntax rendered using active sample data or placeholder values. */
export async function exportHtmlRendered(editor: Editor, preloadedData?: Record<string, any>): Promise<string> {
  const rawHtml = ((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '';
  const { html } = await renderTemplateOutput(editor, rawHtml, undefined, preloadedData);
  return asExported(html);
}

export interface ExportCheck {
  level: 'warn' | 'info';
  text: string;
  /** Why it matters / how to fix (tooltip). */
  detail?: string;
  /** Component to select from the check. */
  target?: Component;
  /** Button instead of "Show". */
  action?: { label: string; run: () => void };
  /** Lint rule id: "Dismiss" turns it off for the project. */
  rule?: string;
  /** A one-click fix (next to "Show"). */
  fix?: { label: string; run: () => void };
}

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
  const paths = new Set<string>();
  html.replace(/(?:src|background)=["'](?:\.\/)?(assets\/[^"']+)["']/gi, (m, p) => (paths.add(p), m));
  html.replace(/cid:([^"')\s]+)/gi, (m, ref) => {
    const path = assetForCid(`cid:${ref}`, (p) => !!assetUrl(p));
    path && paths.add(path);
    return m;
  });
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

/** The first component whose image source matches. */
function imageComponent(editor: Editor, test: (src: string) => boolean): Component | undefined {
  let found: Component | undefined;
  editor.getWrapper()?.onAll((cmp) => {
    if (found) return;
    const attrs = cmp.getAttributes();
    if ([attrs.src, attrs['background-url']].some((v) => typeof v === 'string' && test(v))) found = cmp;
  });
  return found;
}

/**
 * Images in the compiled email: SVG (Gmail and Outlook desktop don't show
 * it), `cid:` references with no file in `assets/` (they'd go out broken
 * in .eml files and test sends), and how many travel as cid: parts.
 */
export function imageChecks(editor: Editor, html: string): ExportCheck[] {
  const checks: ExportCheck[] = [];
  const svgData = (html.match(/data:image\/svg\+xml/gi) || []).length;
  const svgFiles = (html.match(/(?:\s(?:src|background)=["']|url\(['"]?)[^"')]*\.svg(?:[?#][^"')]*)?["')]/gi) || []).length;
  const svg = svgData + svgFiles;
  svg &&
    checks.push({
      level: 'warn',
      text: `${svg} SVG image${svg === 1 ? '' : 's'}`,
      detail: `${SVG_WARNING}${svgData ? '\nInline data:image/svg+xml images are also blocked by many inboxes.' : ''}`,
      target: imageComponent(editor, isSvgSource),
    });
  const { found, missing } = resolveCidRefs(html, editor);
  missing.length &&
    checks.push({
      level: 'warn',
      text: `${missing.length} cid: image${missing.length === 1 ? '' : 's'} with no file in assets/`,
      detail: `${missing.map((c) => `cid:${c}`).slice(0, 12).join(', ')}${missing.length > 12 ? '…' : ''}\nAdd assets/<name>.png to the project so .eml files and test sends carry ${missing.length === 1 ? 'it' : 'them'}, or upload ${missing.length === 1 ? 'it' : 'them'} to your sending tool under the same Content-ID.`,
      target: imageComponent(editor, (src) => missing.includes(cidName(src))),
    });
  const count = toCidImages(html, 'rfc').images.length + found.length;
  count &&
    cidMode() !== 'keep' &&
    checks.push({
      level: 'info',
      text: `${count} image${count === 1 ? '' : 's'} as cid: links`,
      detail: `Embedded in the email file. For pasted HTML, upload ${count === 1 ? 'it' : 'them'} and replace the cid: links.`,
    });
  return checks;
}

/** Project images in the compiled email (`assets/…`), whatever the mode. */
const projectImages = (html: string) => toCidImages(html, 'rfc').images;

const FONT_SEGMENTS: { mode: FontMode; label: string; title: string }[] = [
  { mode: 'link', label: 'Link', title: 'An @font-face block linking the font files by their HTTPS URLs (a few hundred bytes)' },
  { mode: 'inline', label: 'Embed', title: 'The font files inside the email as base64. Large: Gmail clips emails over 102 KB and drops <style> over 16 KB' },
  { mode: 'off', label: 'Off', title: 'No web fonts: every inbox shows the fallback stack' },
];

const OUTPUT_SEGMENTS: { mode: OutputMode; label: string; title: string }[] = [
  { mode: 'minified', label: 'Minified', title: 'Indentation and line breaks removed (kept around Velocity directives). Smaller: Gmail clips emails over 102 KB' },
  { mode: 'readable', label: 'Readable', title: 'Indented like the code view. Unused CSS is removed either way' },
];

const CID_SEGMENTS: { mode: CidMode; label: string; title: string }[] = [
  { mode: 'clean', label: 'cid:logo', title: 'Content-ID from the file name: cid:logo (what most sending tools expect)' },
  { mode: 'rfc', label: 'cid:…@mahmail', title: 'Content-ID as an address (RFC 2392): cid:logo.png@mahmail' },
  { mode: 'keep', label: 'Keep paths', title: 'No cid: links, images stay assets/… (upload them and host the files yourself)' },
];

/** Checks listed before "N more". */
const SHOWN_CHECKS = 3;

const MENU_CSS = `
.mjml-export-modal .gjs-mdl-dialog { max-width: 480px; }
.mjml-export-main { display: flex; flex-wrap: wrap; gap: 8px; }
.mjml-export-main > .mjml-export-btn { height: var(--ds-ctl-lg); padding: 0 14px; justify-content: center; font-weight: 600; }
.mjml-export-main > .mjml-export-btn.is-primary { flex: 1; }
.mjml-export-main > .mjml-export-btn svg { width: 16px; height: 16px; }
.mjml-export-main > .mjml-export-seg { flex: 1 0 100%; box-sizing: border-box; margin: 0; }
.mjml-export-main > .mjml-export-seg button { flex: 1; }
.mjml-export-files { margin-top: 12px; border-top: 1px solid var(--mj-line, rgba(255,255,255,.08)); padding-top: 6px; }
.mjml-export-files > .mjml-export-row, .mjml-export-more > .mjml-export-row, .mjml-export-more > .mjml-export-group { padding: 5px 0; border-top: 0; }
.mjml-export-more > .mjml-export-group { display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; }
.mjml-export-more > .mjml-export-group > .mjml-export-row { flex: 1 1 140px; }
.mjml-export-more > .mjml-export-group > .mjml-export-seg { margin: 0; }
.mjml-export-fold { display: flex; align-items: center; gap: 6px; width: 100%; padding: 8px 0 4px; border: 0; background: none; color: var(--mj-fg-2); font: 600 12px/18px var(--mj-font-ui, sans-serif); cursor: pointer; }
.mjml-export-fold:hover { color: var(--mj-fg); }
.mjml-export-fold svg { width: 14px; height: 14px; margin-left: auto; transform: rotate(-90deg); transition: transform .12s; }
.mjml-export-fold[aria-expanded="true"] svg { transform: none; }
.mjml-export-more[hidden], .mjml-export-check[hidden] { display: none; }
.mjml-export { font: 12px/18px var(--mj-font-ui, sans-serif); color: var(--mj-fg); }
.mjml-export-status { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 8px; margin-top: 12px; }
.mjml-export-checks { flex: 1 0 100%; display: grid; min-width: 0; }
.mjml-export-check { display: grid; grid-template-columns: 16px 1fr auto; align-items: start; gap: 8px; cursor: default; padding: 4px 0; color: var(--mj-fg-2); }
.mjml-export-check-acts { display: inline-flex; align-items: center; gap: 10px; }
.mjml-export-check .mjml-export-dismiss { color: var(--mj-fg-3); display: inline-flex; }
.mjml-export-check .mjml-export-dismiss:hover { color: var(--mj-fg); }
.mjml-export-check .mjml-export-dismiss svg { width: 12px; height: 12px; margin: 0; }
.mjml-export-rules, .mjml-export-rest { border: 0; background: none; padding: 2px 0; color: var(--mj-fg-3); font: 12px var(--mj-font-ui, sans-serif); cursor: pointer; }
.mjml-export-rules { padding: 6px 0; }
.mjml-export-rules:hover, .mjml-export-rest:hover { color: var(--mj-fg); }
.mjml-export-check > span:nth-child(2) { min-width: 0; overflow-wrap: anywhere; }
.mjml-export-check svg { width: 15px; height: 15px; margin-top: 1px; }
.mjml-export-check[data-level="warn"] svg { color: var(--mj-override, #e69875); }
.mjml-export-check[data-level="info"] svg { color: var(--mj-fg-3); }
.mjml-export-check button { border: 0; background: none; padding: 0; color: var(--mj-accent); cursor: pointer; font: inherit; }
.mjml-export-ok { display: flex; align-items: center; gap: 8px; color: var(--mj-fg-2); }
.mjml-export-ok svg { width: 15px; height: 15px; color: var(--mj-accent); }
.mjml-export-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 12px 2px; border-top: 1px solid var(--mj-line, rgba(255,255,255,.08)); }
.mjml-export-acts { display: flex; flex-wrap: wrap; gap: 8px; }
.mjml-export-info { flex: 1 1 200px; min-width: 0; }
.mjml-export-title { font-weight: 600; color: var(--mj-fg); }
.mjml-export-title, .mjml-export-desc { display: inline; }
.mjml-export-desc { margin-left: 8px; color: var(--mj-fg-3); font-size: 12px; }
.mjml-export-btn {
  display: inline-flex; align-items: center; gap: 6px; height: var(--ds-ctl); padding: 0 10px; cursor: pointer; font: 500 12px var(--mj-font-ui, sans-serif);
}
.mjml-export-btn svg { width: 14px; height: 14px; }
.mjml-export-btn:disabled { opacity: .6; cursor: default; }
.mjml-export-btn[aria-disabled="true"] { opacity: .5; cursor: not-allowed; }
.mjml-export-group { padding: 12px 2px; border-top: 1px solid var(--mj-line, rgba(255,255,255,.08)); }
.mjml-export-group > .mjml-export-row { padding: 0; border-top: 0; }
.mjml-export-seg { display: inline-flex; margin-top: 8px; height: var(--ds-ctl); box-sizing: border-box; }
.mjml-export-seg button {
  height: 100%; padding: 0 9px; font: 500 12px/1 var(--mj-font-ui, sans-serif); cursor: pointer;
}
.mjml-export-desc[data-state="error"] { color: var(--mj-override, #e69875); }
.mjml-export-desc[data-state="ok"] { color: var(--mj-accent); }
`;

/**
 * Export: checks first (things to fix before sending), then the email as
 * HTML (copy to paste into an ESP, or download), the .mah source, or a .eml
 * file with images embedded.
 */
export default (editor: Editor, _opts: RequiredPluginOptions) => {
  const { Commands } = editor;
  const t = (key: string) => editor.I18n.t(`grapesjs-mjml.panels.exportMenu.${key}`) as string;

  Commands.add(cmdDownloadSource, () => {
    warnUnapplied(editor);
    const src = Commands.run(cmdGetSource);
    try {
      downloadFile(fileText(src), `${downloadName(editor)}.mah`, 'text/plain');
    } catch {
      // No download API (jsdom, blocked popup) — caller still gets the content.
    }
    return src;
  });

  Commands.add(cmdDownloadHtml, async (_ed, _sender, opts?: { withScript?: boolean; data?: Record<string, any> }) => {
    warnUnapplied(editor);
    const html = opts?.withScript === false ? await exportHtmlRendered(editor, opts.data) : await exportHtml(editor);
    try {
      downloadFile(fileText(html), `${downloadName(editor)}.html`, 'text/html');
    } catch {
      // No download API — caller still gets the content.
    }
    return html;
  });

  // Velocity left in place (no sample data), images as cid: — the template Java renders per recipient.
  Commands.add(cmdDownloadVm, async () => {
    warnUnapplied(editor);
    const vm = await exportHtml(editor);
    try {
      downloadFile(fileText(vm), `${downloadName(editor)}.vm`, 'text/plain');
    } catch {
      // No download API — caller still gets the content.
    }
    return vm;
  });

  Commands.add(cmdCopyHtml, async (_ed, _sender, opts?: { withScript?: boolean; data?: Record<string, any> }) => {
    warnUnapplied(editor);
    const html = opts?.withScript === false ? await exportHtmlRendered(editor, opts.data) : await exportHtml(editor);
    navigator.clipboard?.writeText?.(html);
    return html;
  });

  const ensureCss = () => {
    if (document.head.querySelector('style[data-mjml-export]')) return;
    const style = document.createElement('style');
    style.setAttribute('data-mjml-export', '');
    style.textContent = MENU_CSS;
    document.head.appendChild(style);
  };

  const button = (label: string, icon: UiIconName, primary: boolean, run: (btn: HTMLButtonElement) => void) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `mjml-export-btn${primary ? ' is-primary' : ''}`;
    btn.innerHTML = `${uiIcon(icon)}<span></span>`;
    (btn.lastChild as HTMLElement).textContent = label;
    btn.addEventListener('click', () => run(btn));
    return btn;
  };

  const row = (title: string, desc: string, ...buttons: HTMLElement[]) => {
    const el = document.createElement('div');
    el.className = 'mjml-export-row';
    const info = document.createElement('div');
    info.className = 'mjml-export-info';
    info.innerHTML = '<div class="mjml-export-title"></div><div class="mjml-export-desc"></div>';
    (info.firstChild as HTMLElement).textContent = title;
    (info.lastChild as HTMLElement).textContent = desc;
    const acts = document.createElement('div');
    acts.className = 'mjml-export-acts';
    acts.append(...buttons);
    el.append(info);
    buttons.length && el.append(acts);
    return el;
  };

  const download = (cmd: string, opts?: () => Record<string, any> | undefined) => (btn: HTMLButtonElement) => {
    const out = Commands.run(cmd, opts?.());
    btn.disabled = true;
    Promise.resolve(out).finally(() => editor.Modal.close());
  };

  /**
   * "Open in Outlook": a browser can't launch an app, so this downloads the
   * .eml (placeholder From/To) for Windows to open, then says which app to use.
   * Offered on Windows only.
   */
  const tApp = (key: string, app: string) => editor.I18n.t(`grapesjs-mjml.panels.exportMenu.${key}`, { params: { app } }) as string;
  const onWindows = () => {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    return /^win/i.test(nav.userAgentData?.platform || nav.platform || '') || /Windows NT/i.test(nav.userAgent);
  };
  const outlookButton = (label: string, app: string, desc: () => HTMLElement) => {
    const btn = button(label, 'mail', false, () => {
      const el = desc();
      el.dataset.state = 'ok';
      el.textContent = tApp('outlookDone', app);
      Commands.run(cmdExportEml);
    });
    btn.title = tApp('outlookTip', app);
    return btn;
  };

  Commands.add(cmdExportMenu, {
    async run(_ed: unknown, sender: any = {}, opts: { checkUrls?: boolean } = {}) {
      ensureCss();
      const wrap = document.createElement('div');
      wrap.className = 'mjml-export';

      const checkList = (checks: ExportCheck[]) => {
        const list = document.createElement('div');
        list.className = 'mjml-export-checks';
        checks.forEach((check) => {
          const item = document.createElement('div');
          item.className = 'mjml-export-check';
          item.dataset.level = check.level;
          check.detail && (item.title = check.detail);
          item.innerHTML = `${uiIcon(check.level === 'warn' ? 'alert' : 'info')}<span></span>`;
          const text = item.lastChild as HTMLElement;
          text.textContent = check.text;
          const buttons = document.createElement('span');
          buttons.className = 'mjml-export-check-acts';
          item.appendChild(buttons);
          if (check.fix) {
            const fix = document.createElement('button');
            fix.type = 'button';
            fix.textContent = check.fix.label;
            fix.title = 'Fix it';
            fix.addEventListener('click', () => {
              check.fix!.run();
              item.remove();
            });
            buttons.appendChild(fix);
          }
          if (check.action) {
            const act = document.createElement('button');
            act.type = 'button';
            act.textContent = check.action.label;
            act.addEventListener('click', () => {
              editor.Modal.close();
              check.action!.run();
            });
            buttons.appendChild(act);
          } else if (check.target) {
            const show = document.createElement('button');
            show.type = 'button';
            show.textContent = 'Show';
            show.addEventListener('click', () => {
              editor.Modal.close();
              editor.select(check.target!);
              check.target!.view?.el?.scrollIntoView?.({ block: 'center' });
            });
            buttons.appendChild(show);
          }
          if (check.rule) {
            const dismiss = document.createElement('button');
            dismiss.type = 'button';
            dismiss.className = 'mjml-export-dismiss';
            dismiss.innerHTML = uiIcon('close');
            dismiss.title = `Don’t check this in this project (${check.rule}). Turn it back on under Rules.`;
            dismiss.setAttribute('aria-label', 'Dismiss');
            dismiss.addEventListener('click', () => {
              setRuleOff(editor, check.rule!);
              item.remove();
            });
            buttons.appendChild(dismiss);
          }
          list.appendChild(item);
        });
        return list;
      };
      const status = document.createElement('div');
      status.className = 'mjml-export-status';
      const checks = await exportChecks(editor);
      if (checks.length) {
        // What needs fixing first; more than a few wait behind a click.
        const list = checkList([...checks].sort((a, b) => Number(b.level === 'warn') - Number(a.level === 'warn')));
        const rest = Array.from(list.children).slice(SHOWN_CHECKS) as HTMLElement[];
        status.appendChild(list);
        if (rest.length > 1) {
          rest.forEach((r) => (r.hidden = true));
          const more = document.createElement('button');
          more.type = 'button';
          more.className = 'mjml-export-rest';
          more.textContent = `${rest.length} more`;
          more.addEventListener('click', () => {
            rest.forEach((r) => (r.hidden = false));
            more.remove();
          });
          status.appendChild(more);
        }
      } else {
        const ok = document.createElement('div');
        ok.className = 'mjml-export-ok';
        ok.innerHTML = `${uiIcon('check')}<span>No issues found</span>`;
        status.appendChild(ok);
      }
      const rules = document.createElement('button');
      rules.type = 'button';
      rules.className = 'mjml-export-rules';
      rules.textContent = `Check rules${lintConfig(editor).off.length ? ` · ${lintConfig(editor).off.length} off` : ''}${lintConfig(editor).custom.length ? ` · ${lintConfig(editor).custom.length} custom` : ''}`;
      rules.title = 'Which checks run in this project, and its own rules';
      rules.addEventListener('click', () => openLintRules(editor));

      let rawHtml = '';
      try {
        rawHtml = ((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '';
      } catch {
        // empty editor
      }
      // Dead links and images: opened only when asked.
      const urlCount = emailUrls(rawHtml).urls.length;
      const urlRow = row('Links and images', `${urlCount} web address${urlCount === 1 ? '' : 'es'}`);
      urlRow.classList.add('mjml-export-urls');
      urlRow.title = 'Opens every link and image once, from the mahMail server, and lists the dead ones. Needs internet. Unsubscribe links and links with template code are left out.';
      const urlDesc = urlRow.querySelector('.mjml-export-desc') as HTMLElement;
      const urlBtn = button('Check', 'link', false, async () => {
        urlBtn.disabled = true;
        urlDesc.removeAttribute('data-state');
        urlDesc.textContent = 'Opening them…';
        urlRow.nextElementSibling?.matches('.mjml-export-checks') && urlRow.nextElementSibling.remove();
        try {
          const { checks: dead, summary } = await urlChecks(editor, rawHtml, (done, all) => (urlDesc.textContent = `Opening them… ${done} of ${all}`));
          urlDesc.textContent = summary;
          urlDesc.dataset.state = dead.some((c) => c.level === 'warn') ? 'error' : 'ok';
          dead.length && urlRow.after(checkList(dead));
        } catch (err: any) {
          urlDesc.dataset.state = 'error';
          urlDesc.textContent = String(err?.message || err);
        }
        urlBtn.disabled = false;
      });
      urlRow.appendChild(urlBtn);

      const hasVm = hasTemplates(editor, rawHtml, headText(editor, 'title'));
      let cachedData: Record<string, any> | undefined;
      if (hasVm) loadRenderData(editor, rawHtml).then((d) => (cachedData = d));

      let withScript = true;
      const getHtml = async (): Promise<string> => {
        if (withScript || !hasVm) return exportHtml(editor);
        if (cachedData) {
          const cur = ((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '';
          return asExported(renderWithData(editor, cur, cachedData));
        }
        return exportHtmlRendered(editor);
      };

      const copyBtn = button(t('copyHtml'), 'copy', true, (btn) => {
        const label = btn.lastChild as HTMLElement;
        const show = (text: string) => {
          label.textContent = text;
          setTimeout(() => (label.textContent = t('copyHtml')), 1500);
        };
        // Say "Copied" only once the clipboard took it; render synchronously when data is cached to keep user activation.
        Promise.resolve()
          .then(() => getHtml())
          .then((html) => navigator.clipboard.writeText(html))
          .then(() => show(t('copied')), () => show("Couldn't copy"));
      });
      copyBtn.title = t('copyHtmlTip');
      const main = document.createElement('div');
      main.className = 'mjml-export-main';
      main.append(copyBtn);
      const htmlRow = row(
        t('htmlTitle'),
        t('htmlDesc'),
        button(t('download'), 'export', false, download(cmdDownloadHtml, () => (withScript ? undefined : { withScript: false, data: cachedData }))),
      );
      htmlRow.classList.add('mjml-export-html');

      if (hasVm) {
        const seg = document.createElement('div');
        seg.className = 'mjml-export-seg';
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', 'Velocity in the HTML');
        const htmlDesc = htmlRow.querySelector('.mjml-export-desc') as HTMLElement;
        const makeSegBtn = (label: string, title: string, value: boolean) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          b.title = title;
          b.dataset.vmMode = value ? 'with' : 'without';
          const sync = () => {
            const on = withScript === value;
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', String(on));
          };
          b.addEventListener('click', () => {
            withScript = value;
            htmlDesc.textContent = withScript ? t('htmlDesc') : t('htmlDescRendered');
            Array.from(seg.children).forEach((c) => (c as any)._sync?.());
          });
          (b as any)._sync = sync;
          sync();
          return b;
        };
        seg.append(makeSegBtn(t('htmlWithScript'), t('htmlWithScriptTip'), true), makeSegBtn(t('htmlWithoutScript'), t('htmlWithoutScriptTip'), false));
        main.append(seg);
      }

      // How project images are named in HTML, .eml and test sends.
      let imagesBlock: HTMLElement | null = null;
      const images = projectImages(rawHtml);
      if (images.length) {
        const group = document.createElement('div');
        group.className = 'mjml-export-group mjml-export-images';
        const seg = document.createElement('div');
        seg.className = 'mjml-export-seg';
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', 'Image links');
        const sync = () =>
          Array.from(seg.children).forEach((b) => {
            const on = (b as HTMLElement).dataset.cid === cidMode();
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', String(on));
          });
        CID_SEGMENTS.forEach(({ mode, label, title }) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          b.title = title;
          b.dataset.cid = mode;
          b.addEventListener('click', () => (setCidMode(mode), sync()));
          seg.appendChild(b);
        });
        sync();
        group.append(row('Images', `${images.length} project image${images.length === 1 ? '' : 's'}`), seg);
        imagesBlock = group;
      }

      // How web fonts travel (only when the email uses one).
      let fontsBlock: HTMLElement | null = null;
      const fontFaces = usedFaces(rawHtml, getWebFonts(editor));
      if (fontFaces.length) {
        const families = Array.from(new Set(fontFaces.map((f) => f.font.family)));
        const group = document.createElement('div');
        group.className = 'mjml-export-group mjml-export-fonts';
        const fontRow = row('Web fonts', families.join(', '));
        const desc = fontRow.querySelector('.mjml-export-desc') as HTMLElement;
        const seg = document.createElement('div');
        seg.className = 'mjml-export-seg';
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', 'Web fonts');
        const paint = () => {
          Array.from(seg.children).forEach((b) => {
            const on = (b as HTMLElement).dataset.font === fontMode();
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', String(on));
          });
          desc.textContent = families.join(', ');
          desc.removeAttribute('data-state');
          if (fontMode() !== 'inline') return;
          inlineFontBytes(editor, rawHtml).then((bytes) => {
            if (fontMode() !== 'inline') return;
            desc.dataset.state = 'error';
            desc.textContent = `Embedded: +${Math.round(bytes / 1024)} KB. Gmail clips emails over 102 KB and ignores web fonts anyway.`;
          });
        };
        FONT_SEGMENTS.forEach(({ mode, label, title }) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          b.title = title;
          b.dataset.font = mode;
          b.addEventListener('click', () => (setFontMode(mode), paint()));
          seg.appendChild(b);
        });
        paint();
        group.append(fontRow, seg);
        fontsBlock = group;
      }

      // Minified or indented HTML (unused CSS goes either way).
      const outputBlock = document.createElement('div');
      outputBlock.className = 'mjml-export-group mjml-export-output';
      {
        const outRow = row('Output', 'Unused CSS removed');
        outRow.title = 'Every export and test send: CSS rules and class names nothing uses are removed, long headings never end on a word alone, and the text version is made from the HTML.';
        const seg = document.createElement('div');
        seg.className = 'mjml-export-seg';
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', 'Output');
        const sync = () =>
          Array.from(seg.children).forEach((b) => {
            const on = (b as HTMLElement).dataset.output === outputMode();
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', String(on));
          });
        OUTPUT_SEGMENTS.forEach(({ mode, label, title }) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          b.title = title;
          b.dataset.output = mode;
          b.addEventListener('click', () => (setOutputMode(mode), sync()));
          seg.appendChild(b);
        });
        sync();
        outputBlock.append(outRow, seg);
      }

      const emlDesc = () => emlRow.querySelector('.mjml-export-desc') as HTMLElement;
      const emlRow = row(
        t('emlTitle'),
        hasVm ? t('emlDescRendered') : t('emlDesc'),
        ...(onWindows() ? [outlookButton(t('outlookNew'), 'Outlook (new)', emlDesc), outlookButton(t('outlookClassic'), 'Outlook (classic)', emlDesc)] : []),
        button(t('download'), 'export', false, download(cmdExportEml)),
      );
      // Test data with several cases: the email once for each.
      void getTemplateDataStore(editor)
        .load()
        .catch(() => null)
        .then((saved) => {
          const n = parseScenarios(saved)?.list.length ?? 0;
          if (n < 2) return;
          const all = button(`${n} cases`, 'export', false, download(cmdExportCases));
          all.title = 'Once with each test case’s data: a zip of .eml files';
          emlRow.querySelector('.mjml-export-acts')!.lastElementChild!.before(all);
        });
      const files = document.createElement('div');
      files.className = 'mjml-export-files';
      files.append(
        htmlRow,
        emlRow,
        row(t('vmTitle'), t('vmDesc'), button(t('download'), 'export', false, download(cmdDownloadVm))),
        row(t('mahTitle'), t('mahDesc'), button(t('download'), 'export', false, download(cmdDownloadSource))),
      );

      // Set once, rarely changed: folded.
      const more = document.createElement('div');
      more.className = 'mjml-export-more';
      more.hidden = !opts?.checkUrls;
      const fold = document.createElement('button');
      fold.type = 'button';
      fold.className = 'mjml-export-fold';
      fold.innerHTML = `<span>Options</span>${uiIcon('chevron')}`;
      const paintFold = () => fold.setAttribute('aria-expanded', String(!more.hidden));
      fold.addEventListener('click', () => {
        more.hidden = !more.hidden;
        paintFold();
        more.hidden || fold.scrollIntoView?.({ block: 'nearest' });
      });
      paintFold();
      more.append(outputBlock);
      imagesBlock && more.append(imagesBlock);
      fontsBlock && more.append(fontsBlock);
      urlCount && more.append(urlRow);
      more.append(rules);
      files.append(fold, more);
      wrap.append(main, status, files);
      opts?.checkUrls && urlCount && urlBtn.click();

      sendStatus().then(({ enabled, from }) => {
        // Only if this dialog is still the one showing.
        if (!enabled || !editor.Modal.isOpen() || !editor.Modal.getContentEl()?.contains(wrap)) return;
        const send = button(t('sendOpen'), 'mail', false, () => {
          editor.Modal.close();
          Commands.run(cmdSendPanel);
        });
        send.classList.add('mjml-export-send');
        send.title = `${hasVm ? t('sendDescRendered') : t('sendDesc')}\nFrom ${from}`;
        copyBtn.after(send);
      });
      editor.Modal.open({ title: t('title'), content: wrap, attributes: { class: 'mjml-export-modal' } }).onceClose(() => {
        sender.set && sender.set('active', false);
        editor.stopCommand(cmdExportMenu);
      });
    },
    stop() {
      editor.Modal.close();
    },
  });
};
