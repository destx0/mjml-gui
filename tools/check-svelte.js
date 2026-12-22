#!/usr/bin/env node
'use strict';

/**
 * svelte-check for the Svelte UI (src/**\/*.svelte, *.svelte.ts, install/).
 *
 * Runs with `verbatimModuleSyntax`, because the Svelte compiler strips only
 * type-only imports: `import { SomeType }` in a component compiles to a real
 * import and fails in the browser. Only findings in Svelte files fail the
 * check; the vanilla TypeScript is covered by `npm run typecheck`.
 */
const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const bin = require.resolve('svelte-check/bin/svelte-check');
const res = spawnSync(process.execPath, [bin, '--tsconfig', path.join(ROOT, 'tsconfig.svelte.json'), '--output', 'machine', '--threshold', 'warning'], {
  cwd: ROOT,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
const out = `${res.stdout || ''}${res.stderr || ''}`;
const findings = out
  .split('\n')
  .map((line) => /^\d+ (ERROR|WARNING) "([^"]+)" (\d+:\d+) "(.*)"$/.exec(line.trim()))
  .filter(Boolean)
  .map(([, level, file, at, message]) => ({ level, file, at, message: JSON.parse(`"${message}"`) }))
  .filter((f) => /\.svelte(\.ts)?$/.test(f.file));

for (const f of findings) console.log(`${f.level === 'ERROR' ? 'error' : 'warn '} ${f.file}:${f.at}  ${f.message.split('\n')[0]}`);
if (!/ COMPLETED /.test(out)) {
  console.error(out);
  console.error('svelte-check did not finish');
  process.exit(1);
}
const errors = findings.filter((f) => f.level === 'ERROR').length;
const warnings = findings.length - errors;
console.log(`svelte-check: ${errors} error(s), ${warnings} warning(s) in Svelte files`);
process.exit(errors ? 1 : 0);
