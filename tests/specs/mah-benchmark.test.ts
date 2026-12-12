/**
 * Phase 1 benchmark: the Nest retirement email in .mah against today's MJML
 * export of the same email (the demo project).
 *
 * For every sample-data scenario it renders both with Velocity and compares
 * the text a recipient reads, word by word. It writes the compiled files to
 * examples/nest-retirement/out/ and the numbers to RESULTS.md.
 */
import grapesjs from 'grapesjs';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import grapesJSMJML from '../../src';
import { cmdGetMjmlToHtml } from '../../src/commands';
import { auditCompiledHtml } from '../../src/compat/htmlAudit';
import { parseComponentFile, presetsMeta, presetsToClasses, setLibraryContext } from '../../src/library/context';
import { compileMah, statsOf } from '../../src/mah';
import * as sass from 'sass';
import { registerSass } from '../../src/mah';

registerSass(sass);
import type { CompileStats } from '../../src/mah';
import { velocity } from '../../src/templating/velocity';
import { DEMO_DATA, DEMO_EMAIL, DEMO_FOOTER, DEMO_FOOTER_NAME, DEMO_PRESETS } from '../../src/workspace/demoEmail';

const ROOT = 'examples/nest-retirement/';
const OUT = ROOT + 'out/';
const host = { readFile: (p: string) => (existsSync(ROOT + p) ? readFileSync(ROOT + p, 'utf8') : undefined) };
const scenarios: Record<string, Record<string, string>> = JSON.parse(DEMO_DATA).$scenarios;

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', zwnj: '', '#847': '', '#8202': '' };

/** The words a recipient reads: no head, no comments (VML repeats button labels), no tags. */
export function visibleWords(html: string): string[] {
  return html
    .replace(/<head[\s\S]*?<\/head>/i, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/td|\/h\d)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#?\w+);/g, (_m, e) => (e in ENTITIES ? ENTITIES[e] : _m))
    .split(/\s+/)
    .filter(Boolean);
}

/** 2·LCS / (|a| + |b|): 1 when the word sequences are identical. */
function similarity(a: string[], b: string[]): { ratio: number; missing: string[]; extra: string[] } {
  const n = a.length;
  const m = b.length;
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const missing: string[] = [];
  const extra: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) i++, j++;
    else if (dp[i + 1][j] >= dp[i][j + 1]) missing.push(a[i++]);
    else extra.push(b[j++]);
  }
  missing.push(...a.slice(i));
  extra.push(...b.slice(j));
  return { ratio: n + m ? (2 * dp[0][0]) / (n + m) : 1, missing, extra };
}

async function currentExport(): Promise<string> {
  const editor = grapesjs.init({ container: document.createElement('div'), plugins: [grapesJSMJML] });
  setLibraryContext(
    {
      presets: presetsToClasses(DEMO_PRESETS),
      presetMeta: presetsMeta(DEMO_PRESETS),
      components: { [DEMO_FOOTER_NAME]: parseComponentFile(DEMO_FOOTER_NAME, '<mjml><mj-body>' + DEMO_FOOTER + '</mj-body></mjml>') },
    },
    editor,
  );
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
  editor.setComponents(DEMO_EMAIL);
  const { html } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
  editor.destroy();
  return html;
}

const kb = (b: number) => `${(b / 1024).toFixed(1)} KB`;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

describe('.mah phase 1 benchmark', () => {
  const mah = compileMah('emails/Retirement.mah', host);
  let mjml = '';
  const rows: { name: string; mah: CompileStats; mjml: CompileStats; ratio: number; words: number }[] = [];

  beforeAll(async () => {
    mjml = await currentExport();
  });

  test('compiles without errors', () => {
    expect(mah.diagnostics.filter((d) => d.level === 'error')).toEqual([]);
  });

  test('every scenario reads the same as today', () => {
    mkdirSync(OUT + 'scenarios', { recursive: true });
    mkdirSync(OUT + 'today', { recursive: true });
    writeFileSync(OUT + 'Retirement.html', mah.html);
    writeFileSync(OUT + 'today/Retirement.html', mjml);
    for (const [name, data] of Object.entries(scenarios)) {
      const a = velocity.render(mjml, data);
      const b = velocity.render(mah.html, data);
      writeFileSync(`${OUT}scenarios/${slug(name)}.html`, b);
      const wa = visibleWords(a);
      const sim = similarity(wa, visibleWords(b));
      if (sim.ratio < 1) console.log(name, sim.ratio.toFixed(4), '\nmissing:', sim.missing.slice(0, 40).join(' '), '\nextra:', sim.extra.slice(0, 40).join(' '));
      rows.push({ name, mah: statsOf(b), mjml: statsOf(a), ratio: sim.ratio, words: wa.length });
      expect(sim.ratio).toBeGreaterThanOrEqual(0.99);
    }
  });

  test('smaller, flatter and readable', () => {
    const today = statsOf(mjml);
    expect(mah.stats.bytes).toBeLessThan(102 * 1024);
    expect(mah.stats.tables).toBeLessThan(today.tables / 2);
    expect(mah.stats.longestLine).toBeLessThan(today.longestLine / 2);
  });

  test('no error-level compatibility findings', () => {
    const rendered = Object.entries(scenarios).map(([name, data]) => ({ name, html: velocity.render(mah.html, data) }));
    const issues = auditCompiledHtml(mah.html, { rendered });
    expect(issues.filter((i) => i.level === 'error')).toEqual([]);
  });

  afterAll(() => {
    if (!mjml || !rows.length) return;
    const today = statsOf(mjml);
    const auditMah = auditCompiledHtml(mah.html).map((i) => `${i.level}: ${i.text}`);
    const auditToday = auditCompiledHtml(mjml).map((i) => `${i.level}: ${i.text}`);
    const src = (p: string) => host.readFile(p) || '';
    const files = ['emails/Retirement.mah', 'components/DetailRow.mah', 'components/Benefit.mah', 'components/OptionCard.mah', 'components/TaxKey.mah', 'components/Footer.mah', 'styles/system.scss', 'styles/tokens.scss'];
    const srcBytes = files.reduce((n, f) => n + Buffer.byteLength(src(f)), 0);
    const srcLines = files.reduce((n, f) => n + src(f).split('\n').length - 1, 0);
    const pct = (a: number, b: number) => `${Math.round((1 - a / b) * 100)}% less`;
    const md = `# Phase 1 results: Nest retirement email

Generated by \`tests/specs/mah-benchmark.test.ts\` (\`npx jest mah-benchmark\`). Do not edit by hand.

Compares the email rebuilt in .mah (\`emails/Retirement.mah\` + components + styles) with mahMail's
current MJML export of the same email (the demo project).

## Compiled template (every Velocity branch)

| | Today (MJML) | .mah | Change |
|---|---:|---:|---|
| Size | ${kb(today.bytes)} | ${kb(mah.stats.bytes)} | ${pct(mah.stats.bytes, today.bytes)} |
| Lines | ${today.lines} | ${mah.stats.lines} | indented, not compacted |
| Longest line | ${today.longestLine.toLocaleString('en')} chars | ${mah.stats.longestLine.toLocaleString('en')} chars | ${pct(mah.stats.longestLine, today.longestLine)} |
| Tables | ${today.tables} | ${mah.stats.tables} | ${pct(mah.stats.tables, today.tables)} |
| Outlook conditional blocks | ${today.outlookBlocks} | ${mah.stats.outlookBlocks} | ${pct(mah.stats.outlookBlocks, today.outlookBlocks)} |
| \`<style>\` size | ${kb(today.styleBytes)} | ${kb(mah.stats.styleBytes)} | |

Source edited by people: ${files.length} files, ${kb(srcBytes)}, ${srcLines} lines
(today: \`DEMO_EMAIL\` MJML, 30.7 KB, 303 lines, plus responsive JSON in a CSS comment).

## What each recipient receives

| Scenario | Today | .mah | Tables today | Tables .mah | Same text |
|---|---:|---:|---:|---:|---:|
${rows.map((r) => `| ${r.name} | ${kb(r.mjml.bytes)} | ${kb(r.mah.bytes)} | ${r.mjml.tables} | ${r.mah.tables} | ${(r.ratio * 100).toFixed(1)}% of ${r.words} words |`).join('\n')}

## Compatibility audit (\`src/compat/htmlAudit.ts\`)

- Today: ${auditToday.length ? auditToday.join('; ') : 'no findings'}
- .mah: ${auditMah.length ? auditMah.join('; ') : 'no findings'}

## Compiler diagnostics

${mah.diagnostics.length ? mah.diagnostics.map((d) => `- ${d.level} ${d.code}: ${d.message}`).join('\n') : 'None.'}

## Files

- \`out/Retirement.html\`: the compiled .mah template
- \`out/today/Retirement.html\`: today's MJML export, for side-by-side reading
- \`out/scenarios/*.html\`: the .mah template rendered with each scenario's data
`;
    writeFileSync(ROOT + 'RESULTS.md', md);
  });
});
