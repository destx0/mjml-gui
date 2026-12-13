/**
 * Phase 1 benchmark: the Nest retirement email in .mah against today's MJML
 * export of the same email (the demo project).
 *
 * For every sample-data scenario it renders both with Velocity and compares
 * the text a recipient reads, word by word, and the links. It writes the
 * compiled files to examples/nest-retirement/out/ and the numbers to RESULTS.md.
 *
 * With MAHMAIL_BENCHMARK_HTML=<file> it also compares against the production
 * template (kept out of the repo) and saves only its numbers to
 * production.json, which RESULTS.md reads on later runs.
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
    .replace(/<(br|\/p|\/div|\/?li|\/?ul|\/?ol|\/td|\/h\d)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#?\w+);/g, (_m, e) => (e in ENTITIES ? ENTITIES[e] : /^#\d+$/.test(e) ? String.fromCodePoint(Number(e.slice(1))) : _m))
    .split(/\s+/)
    .filter(Boolean);
}

/** Link targets a recipient can click (VML repeats button hrefs inside comments), sorted. */
export function visibleLinks(html: string): string[] {
  const out: string[] = [];
  html
    .replace(/<head[\s\S]*?<\/head>/i, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<a\b[^>]*?\shref="([^"]*)"/gi, (m, href) => (out.push(href.replace(/&amp;/g, '&').replace(/ /g, '%20').trim()), m));
  return out.sort();
}

const diffLists = (a: string[], b: string[]) => {
  const rest = [...b];
  const missing = a.filter((x) => {
    const i = rest.indexOf(x);
    return i < 0 || (rest.splice(i, 1), false);
  });
  return { missing, extra: rest };
};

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

interface ProductionRow {
  name: string;
  bytes: number;
  collapsedBytes: number;
  tables: number;
  words: number;
  textMatch: number;
  links: number;
  linksMissing: number;
  linksExtra: number;
}
const PRODUCTION = ROOT + 'production.json';
const collapsed = (html: string) => Buffer.byteLength(html.replace(/>\s+</g, '><').replace(/\s{2,}/g, ' '));

const kb = (b: number) => `${(b / 1024).toFixed(1)} KB`;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

describe('.mah phase 1 benchmark', () => {
  const mah = compileMah('emails/Retirement.mah', host);
  let mjml = '';
  const rows: { name: string; mah: CompileStats; mjml: CompileStats; ratio: number; words: number; collapsed: number; linkDiff: { missing: string[]; extra: string[] } }[] = [];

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
      // Same links, except the social icons: production has none, today's MJML demo links them.
      const linkDiff = diffLists(visibleLinks(a), visibleLinks(b));
      rows.push({ name, mah: statsOf(b), mjml: statsOf(a), ratio: sim.ratio, words: wa.length, collapsed: collapsed(b), linkDiff });
      expect(sim.ratio).toBeGreaterThanOrEqual(0.99);
      expect(linkDiff.extra).toEqual([]);
      expect(linkDiff.missing.filter((h) => !/facebook|twitter|x\.com|linkedin|youtube|instagram/.test(h))).toEqual([]);
    }
  });

  const prodFile = process.env.MAHMAIL_BENCHMARK_HTML;
  (prodFile ? test : test.skip)('production: same text and links in every scenario (MAHMAIL_BENCHMARK_HTML)', () => {
    const prod = readFileSync(prodFile!, 'utf8');
    const out: ProductionRow[] = [];
    for (const [name, data] of Object.entries(scenarios)) {
      const a = velocity.render(prod, data);
      const b = velocity.render(mah.html, data);
      const wa = visibleWords(a);
      const sim = similarity(wa, visibleWords(b));
      const la = visibleLinks(a);
      const links = diffLists(la, visibleLinks(b));
      if (sim.ratio < 1 || links.missing.length || links.extra.length) console.log(name, sim.ratio.toFixed(4), links, '\nmissing:', sim.missing.join(' '), '\nextra:', sim.extra.join(' '));
      out.push({
        name,
        bytes: Buffer.byteLength(a),
        collapsedBytes: collapsed(a),
        tables: statsOf(a).tables,
        words: wa.length,
        textMatch: sim.ratio,
        links: la.length,
        linksMissing: links.missing.length,
        linksExtra: links.extra.length,
      });
      expect(sim.ratio).toBeGreaterThanOrEqual(0.99);
      expect(links).toEqual({ missing: [], extra: [] });
    }
    writeFileSync(PRODUCTION, JSON.stringify({ template: { bytes: Buffer.byteLength(prod), lines: prod.split('\n').length, tables: statsOf(prod).tables }, scenarios: out }, null, 2) + '\n');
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
    const files = ['emails/Retirement.mah', 'components/IconStat.mah', 'components/IconCard.mah', 'components/FeatureCard.mah', 'components/LegendItem.mah', 'components/Footer.mah', 'styles/system.scss', 'styles/tokens.scss'];
    const srcBytes = files.reduce((n, f) => n + Buffer.byteLength(src(f)), 0);
    const srcLines = files.reduce((n, f) => n + src(f).split('\n').length - 1, 0);
    const pct = (a: number, b: number) => `${Math.round((1 - a / b) * 100)}% less`;
    const prod: { template: { bytes: number; lines: number; tables: number }; scenarios: ProductionRow[] } | null = existsSync(PRODUCTION) ? JSON.parse(readFileSync(PRODUCTION, 'utf8')) : null;
    const mahRow = (name: string) => rows.find((r) => r.name === name)!;
    const prodSection = prod
      ? `## Against production

The production template (Xpression export, ${kb(prod.template.bytes)}, ${prod.template.lines.toLocaleString('en')} lines, ${prod.template.tables} tables) is not
in the repo. \`MAHMAIL_BENCHMARK_HTML=<file> npx jest mah-benchmark\` re-measures it into \`production.json\`.

| Scenario | Production | .mah | Whitespace collapsed: production / .mah | Tables | Same text | Same links |
|---|---:|---:|---:|---:|---:|---:|
${prod.scenarios
  .map((p) => {
    const m = mahRow(p.name);
    return `| ${p.name} | ${kb(p.bytes)} | ${m ? kb(m.mah.bytes) : '–'} | ${kb(p.collapsedBytes)} / ${m ? kb(m.collapsed) : '–'} | ${p.tables} / ${m ? m.mah.tables : '–'} | ${(p.textMatch * 100).toFixed(1)}% of ${p.words} words | ${p.linksMissing || p.linksExtra ? `${p.linksMissing} missing, ${p.linksExtra} extra` : `all ${p.links}`} |`;
  })
  .join('\n')}

`
      : '';
    const linkNotes = rows.filter((r) => r.linkDiff.missing.length).map((r) => `${r.name}: ${r.linkDiff.missing.length}`);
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

Links match today's export in every scenario${linkNotes.length ? `, except the social icons, which only today's demo links (production doesn't): ${linkNotes.join(', ')}` : ''}.

${prodSection}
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
    writeFileSync(ROOT + 'RESULTS.md', md.replace(/\n{3,}/g, '\n\n'));
  });
});
