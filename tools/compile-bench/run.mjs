#!/usr/bin/env node
/**
 * Compile-strategy benchmark for `.mah` emails.
 *
 * Compares 10 compaction strategies head-to-head across 18 diverse templates
 * (real samples, visually-rebuilt samples with different brand values,
 * heavy responsive overrides, e-commerce 20-product catalog, editorial digest,
 * transactional invoice, Velocity multi-branch, dark-mode heavy, RTL Arabic,
 * L10n/long-word overflow, full-bleed VML hero + zig-zag, nested hide-on,
 * and override storm), verifying every output with:
 *   - Compiler invariant gate (MSO balance, zero leaks, Gmail 16 KB <style>, valid CSS, htmlAudit)
 *   - Real Chromium computed-style + layout + pixel parity across:
 *       Desktop (1200px), Tablet (800px), Mobile (375px), Dark Mode (375px),
 *       Outlook-Classic CSS sim (no @media + first-class only),
 *       and Stripped-<style> sim (Gmail IMAP / non-Gmail app)
 *
 * Usage:
 *   npm run bench:compile
 *   npm run bench:compile -- --file path/to/MyEmail.mah
 *   npm run bench:compile -- --only rtl-arabic,l10n-longwords
 *   npm run bench:compile -- --jobs 5
 *   npm run bench:compile -- --no-pixels
 *   npm run bench:compile -- --no-browser
 *   npm run bench:compile -- --out /tmp/bench-out
 *   npm run bench:compile -- --compare /tmp/prev-report.json
 */
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';
import { loadCorpus } from './corpus.mjs';
import { VIEWPORTS, createVerifier } from './verify.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const arg = (name, or) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : or);
const skipBrowser = process.argv.includes('--no-browser');
const pixels = !process.argv.includes('--no-pixels');
const jobs = Number(arg('jobs', 5));
const customFile = arg('file');
const only = arg('only') ? new Set(arg('only').split(',').map((s) => s.trim())) : null;
const outDir = arg('out');
const comparePath = arg('compare');

async function loadStrategies() {
  Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true });
  const bundle = await rolldown({
    input: path.join(here, 'strategies.ts'),
    platform: 'node',
  });
  const { output } = await bundle.generate({ format: 'cjs', codeSplitting: false });
  await bundle.close();
  const mod = new Module(path.join(here, 'strategies.bundle.cjs'));
  mod.filename = mod.id;
  mod.paths = Module._nodeModulePaths(here);
  mod._compile(output[0].code, mod.filename);
  return mod.exports;
}

const kb = (b) => `${(b / 1024).toFixed(1)}K`;
const pad = (s, n) => String(s).padEnd(n);
const rpad = (s, n) => String(s).padStart(n);
const pct = (b, base) => {
  const d = Math.round((1 - b / base) * 100);
  return d === 0 ? '  0%' : d > 0 ? `-${d}%` : `+${-d}%`;
};
const deltaKb = (cur, prev) => {
  const d = cur - prev;
  if (Math.abs(d) < 51) return '   0.0K';
  const sign = d > 0 ? '+' : '-';
  return `${sign}${(Math.abs(d) / 1024).toFixed(1)}K`.padStart(7);
};

async function main() {
  const t0 = performance.now();
  const { STRATEGIES, compileMah, inspectBytes, checkInvariants, auditCompiledHtml, velocity, DEMO_DATA } = await loadStrategies();
  const scenarios = JSON.parse(DEMO_DATA).$scenarios;
  const corpus = loadCorpus(repoRoot, customFile).filter((c) => !only || only.has(c.id));
  if (!corpus.length) {
    console.error(`No corpus item matched --only`);
    process.exitCode = 1;
    return;
  }
  const prevReport = comparePath && fs.existsSync(comparePath) ? JSON.parse(fs.readFileSync(comparePath, 'utf8')) : null;
  console.log(`Loaded compiler, ${STRATEGIES.length} strategies, and ${corpus.length} templates in ${(performance.now() - t0).toFixed(0)} ms\n`);

  const verifier = skipBrowser ? null : await createVerifier({ jobs, pixels });
  const fullReport = [];

  try {
    for (const item of corpus) {
      console.log(`═════════════════════════════════════════════════════════════════════════════════════════════════════════════════`);
      console.log(`  [${item.id}] ${item.label}`);
      console.log(`═════════════════════════════════════════════════════════════════════════════════════════════════════════════════`);

      const compileStart = performance.now();
      const baseCompile = compileMah(item.entry, item.host);
      const compileMs = performance.now() - compileStart;
      const errors = baseCompile.diagnostics.filter((d) => d.level === 'error');
      if (errors.length) {
        console.error('  Compile errors:', errors);
        continue;
      }

      const data = item.scenarioName ? scenarios[item.scenarioName] : item.data;
      const render = (html) => (data ? velocity.render(html, data) : html);

      const baseBytes = Buffer.byteLength(baseCompile.html, 'utf8');
      const baseRendered = render(baseCompile.html);
      const baseRenderedBytes = Buffer.byteLength(baseRendered, 'utf8');
      const baseAudit = auditCompiledHtml(baseCompile.html);

      console.log(
        `  compileMah: ${compileMs.toFixed(1)} ms | tpl: ${kb(baseBytes)} | rnd: ${kb(baseRenderedBytes)} | 102K headroom: ${kb(102 * 1024 - baseRenderedBytes)} | diag: ${baseCompile.diagnostics.length} | audit: ${baseAudit.length}\n`,
      );

      const computed = STRATEGIES.map((strat) => {
        const s0 = performance.now();
        const html = strat.run(baseCompile.html);
        const ms = performance.now() - s0;
        const rendered = render(html);
        const rBytes = Buffer.byteLength(rendered, 'utf8');
        const info = inspectBytes(html, rBytes);
        const invariants = checkInvariants(html, rendered);
        return { strat, html, rendered, ms, info, rBytes, invariants };
      });

      let verifyMap = null;
      if (verifier) {
        const baselineViews = await verifier.captureBaseline(baseRendered);
        const cands = computed.filter((c) => c.strat.id !== 'S0-baseline').map((c) => ({ id: c.strat.id, html: c.rendered }));
        verifyMap = await verifier.verifyBatch(baselineViews, cands);
      }

      const header = [
        pad('Strategy', 19),
        rpad('Tpl', 6),
        rpad('vsS0', 5),
        rpad('CSS', 5),
        rpad('Inl', 6),
        rpad('!imp', 4),
        rpad('tbl', 3),
        rpad('dep', 3),
        rpad('unC', 3),
        rpad('inv', 3),
        '  Verify (D/T/M/Dk | Out | NoS)',
      ].join(' ');
      console.log('  ' + header);
      console.log('  ' + '─'.repeat(header.length));

      const rows = [];
      for (const { strat, html, ms, info, rBytes, invariants } of computed) {
        let verify = null;
        let verifyStr = 'skipped';
        if (verifyMap) {
          if (strat.id === 'S0-baseline') {
            verify = Object.fromEntries(VIEWPORTS.map((v) => [v.id, { ok: true, styleDiffs: 0, pixelDiffPct: 0, overflowPx: 0, sampleDiffs: [] }]));
            verifyStr = 'BASE (ref)';
          } else {
            verify = verifyMap[strat.id];
            const mark = (id) => (verify[id].ok ? '✓' : `✗(${verify[id].styleDiffs}/${verify[id].pixelDiffPct}%)`);
            verifyStr = `${mark('desktop')} ${mark('tablet')} ${mark('mobile')} ${mark('dark')} | ${mark('outlook-sim')} | ${mark('no-style')}`;
          }
        }

        if (outDir) {
          const dir = path.join(outDir, item.id);
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, `${strat.id}.html`), html);
        }

        console.log(
          '  ' +
            [
              pad(strat.id, 19),
              rpad(kb(info.bytes), 6),
              rpad(pct(info.bytes, baseBytes), 5),
              rpad(kb(info.styleBytes), 5),
              rpad(kb(info.inlineStyleBytes), 6),
              rpad(info.importantCount, 4),
              rpad(info.tables, 3),
              rpad(info.maxTableDepth, 3),
              rpad(info.unusedClasses, 3),
              rpad(invariants.length ? `✗${invariants.length}` : '✓', 3),
              '  ' + verifyStr,
            ].join(' '),
        );

        if (invariants.length) {
          console.log(`      ↳ [invariants] ${invariants.join('; ')}`);
        }
        if (verify) {
          for (const vp of ['desktop', 'tablet', 'mobile', 'dark', 'outlook-sim', 'no-style']) {
            const v = verify[vp];
            if (!v.ok) {
              const expected = (vp === 'outlook-sim' && strat.outlookSafe === 'no') || (vp === 'no-style' && !strat.gmailImapSafe);
              if (!expected && v.sampleDiffs.length) {
                console.log(`      ↳ [${vp}] ${v.styleDiffs} diffs, ${v.pixelDiffPct}% px:`, JSON.stringify(v.sampleDiffs[0]));
              }
            }
          }
        }

        rows.push({
          strategy: strat.id,
          label: strat.label,
          outlookSafe: strat.outlookSafe,
          gmailImapSafe: strat.gmailImapSafe,
          ms: Number(ms.toFixed(1)),
          templateBytes: info.bytes,
          renderedBytes: rBytes,
          invariants,
          ...info,
          verify,
        });
      }
      console.log('');
      fullReport.push({ id: item.id, label: item.label, entry: item.entry, rows });
    }
  } finally {
    if (verifier) await verifier.close();
  }

  // Cross-template aggregate summary
  if (fullReport.length > 1) {
    console.log(`═════════════════════════════════════════════════════════════════════════════════════════════════════════════════`);
    console.log(`  AGGREGATE ACROSS ALL ${fullReport.length} TEMPLATES`);
    console.log(`═════════════════════════════════════════════════════════════════════════════════════════════════════════════════`);
    const hdr = [
      pad('Strategy', 19),
      rpad('Total KB', 9),
      rpad('vs S0', 6),
      rpad('vs S1', 6),
      rpad('CSS KB', 7),
      rpad('Inl KB', 7),
      rpad('!imp', 5),
      rpad('Inv', 6),
      rpad('D/T/M/Dk', 9),
      rpad('Out', 6),
      rpad('NoS', 6),
    ].join(' ');
    console.log('  ' + hdr);
    console.log('  ' + '─'.repeat(hdr.length));
    const totalS0 = fullReport.reduce((s, t) => s + t.rows[0].templateBytes, 0);
    const totalS1 = fullReport.reduce((s, t) => s + t.rows[1].templateBytes, 0);
    for (let sIdx = 0; sIdx < STRATEGIES.length; sIdx++) {
      const strat = STRATEGIES[sIdx];
      const list = fullReport.map((t) => t.rows[sIdx]);
      const sumBytes = list.reduce((s, r) => s + r.templateBytes, 0);
      const sumCss = list.reduce((s, r) => s + r.styleBytes, 0);
      const sumInl = list.reduce((s, r) => s + r.inlineStyleBytes, 0);
      const sumImp = list.reduce((s, r) => s + r.importantCount, 0);
      const passInv = list.filter((r) => !r.invariants.length).length;
      const passModern = list.filter((r) => !r.verify || ['desktop', 'tablet', 'mobile', 'dark'].every((v) => r.verify[v].ok)).length;
      const passOut = list.filter((r) => !r.verify || r.verify['outlook-sim'].ok).length;
      const passNoS = list.filter((r) => !r.verify || r.verify['no-style'].ok).length;
      console.log(
        '  ' +
          [
            pad(strat.id, 19),
            rpad(kb(sumBytes), 9),
            rpad(pct(sumBytes, totalS0), 6),
            rpad(pct(sumBytes, totalS1), 6),
            rpad(kb(sumCss), 7),
            rpad(kb(sumInl), 7),
            rpad(sumImp, 5),
            rpad(`${passInv}/${list.length}`, 6),
            rpad(skipBrowser ? 'skip' : `${passModern}/${list.length}`, 9),
            rpad(skipBrowser ? 'skip' : `${passOut}/${list.length}`, 6),
            rpad(skipBrowser ? 'skip' : `${passNoS}/${list.length}`, 6),
          ].join(' '),
      );
    }
    console.log('');
  }

  // Optional scorecard diff against a previous report.json
  if (prevReport) {
    console.log(`═════════════════════════════════════════════════════════════════════════════════════════════════════════════════`);
    console.log(`  SCORECARD DIFF vs ${comparePath}`);
    console.log(`═════════════════════════════════════════════════════════════════════════════════════════════════════════════════`);
    const prevByTpl = new Map(prevReport.map((t) => [t.id, t]));
    const common = fullReport.filter((t) => prevByTpl.has(t.id));
    if (!common.length) {
      console.log('  No matching template IDs in previous report.\n');
    } else {
      console.log(`  Comparing ${common.length} shared templates:\n`);
      for (let sIdx = 0; sIdx < STRATEGIES.length; sIdx++) {
        const strat = STRATEGIES[sIdx];
        let curSum = 0;
        let prevSum = 0;
        let curCss = 0;
        let prevCss = 0;
        let curImp = 0;
        let prevImp = 0;
        for (const t of common) {
          const cur = t.rows[sIdx];
          const prev = prevByTpl.get(t.id).rows.find((r) => r.strategy === strat.id);
          if (!cur || !prev) continue;
          curSum += cur.templateBytes;
          prevSum += prev.templateBytes;
          curCss += cur.styleBytes;
          prevCss += prev.styleBytes;
          curImp += cur.importantCount;
          prevImp += prev.importantCount;
        }
        console.log(
          `  ${pad(strat.id, 19)} total:${deltaKb(curSum, prevSum)} (${kb(prevSum)} → ${kb(curSum)}) | CSS:${deltaKb(curCss, prevCss)} | !imp:${curImp - prevImp >= 0 ? '+' : ''}${curImp - prevImp}`,
        );
      }
      console.log('');
    }
  }

  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(fullReport, null, 2) + '\n');
    console.log(`Saved report & outputs to ${outDir}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
