#!/usr/bin/env node
/**
 * Executable wrapper for `src/mah/cli.ts` — runs headlessly in Node for CI builds.
 *   node tools/mah-cli.js build examples/nest-retirement --out /tmp/out
 *   node tools/mah-cli.js check examples/nest-retirement
 *   node tools/mah-cli.js cases ~/letters --out /tmp/cases
 *   node tools/mah-cli.js format examples/nest-retirement [--write]
 *   node tools/mah-cli.js outlook-render examples/nest-retirement --out ./outlook-previews
 */
const fs = require('fs');
const Module = require('module');
const path = require('path');
const { rolldown } = require('rolldown');

const SRC = path.resolve(__dirname, '../src');

/** `src/mah` and what the CLI needs with it, bundled in memory (no build step required). */
async function loadMah() {
  const entry = 'mah-cli-entry';
  const bundle = await rolldown({
    input: entry,
    platform: 'node',
    external: ['sass'],
    plugins: [
      {
        name: entry,
        resolveId: (id) => (id === entry ? id : null),
        load: (id) =>
          id === entry
            ? ['mah/styles', 'mah/cli', 'mah/compile', 'darkMode', 'compat/data'].map((f) => `export * from ${JSON.stringify(path.join(SRC, `${f}.ts`))};`).join('\n')
            : null,
      },
    ],
  });
  const { output } = await bundle.generate({ format: 'cjs', codeSplitting: false });
  await bundle.close();
  const mod = new Module(path.join(__dirname, 'mah-cli.bundle.cjs'), module);
  mod.filename = mod.id;
  mod.paths = module.paths;
  mod._compile(output[0].code, mod.filename);
  return mod.exports;
}

async function main() {
  // The app's settings look for it; Node only warns that it has none.
  Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true });
  const { registerSass, runMahCli, checkCliUrls, fsHost, compileMah, darkMetaTags, parseDarkCss, loadCompat } = await loadMah();
  registerSass(require('sass'));
  const argv = process.argv.slice(2);
  if (argv[0] === 'check') await loadCompat();
  // Test data is XML: Node has no parser for it.
  if (argv[0] === 'cases') globalThis.DOMParser = new (require('happy-dom').Window)().DOMParser;
  if (argv[0] !== 'outlook-render') return runMahCli(argv, undefined, argv.includes('--urls') ? await checkCliUrls(argv, require('./url-check-api.js').checkUrls) : []);
  // Real Classic Outlook renders from the Windows worker.
  const compile = (root, rel) => {
    const host = fsHost(root);
    const res = compileMah(rel, host);
    return {
      html: darkMetaTags(res.html, parseDarkCss(host.readFile(rel) || '')),
      errors: res.diagnostics.filter((d) => d.level === 'error').map((d) => `${d.file || rel}${d.line ? `:${d.line}` : ''}: ${d.message}`),
    };
  };
  return require('./outlook-render-cli.js').runOutlookRender(argv.slice(1), { compile });
}

main().then(
  (code) => (process.exitCode = code),
  (err) => {
    process.exitCode = 1;
    console.error(err);
  },
);
