#!/usr/bin/env node
/**
 * Executable wrapper for `src/mah/cli.ts` — runs headlessly in Node for CI builds.
 *   node tools/mah-cli.js build examples/nest-retirement --out /tmp/out
 *   node tools/mah-cli.js check examples/nest-retirement
 *   node tools/mah-cli.js format examples/nest-retirement [--write]
 */
const fs = require('fs');
const Module = require('module');
const path = require('path');
const ts = require('typescript');
const sass = require('sass');

// Lightweight on-the-fly TypeScript loader for src/mah/* (no build step required).
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  try {
    return origResolve.call(this, request, parent, isMain, options);
  } catch (err) {
    if (parent && parent.filename && request.startsWith('.')) {
      const base = path.resolve(path.dirname(parent.filename), request);
      for (const cand of [`${base}.ts`, path.join(base, 'index.ts')]) {
        if (fs.existsSync(cand)) return cand;
      }
    }
    throw err;
  }
};
require.extensions['.ts'] = function (mod, filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  mod._compile(outputText, filename);
};

const { registerSass } = require('../src/mah/styles.ts');
const { runMahCli } = require('../src/mah/cli.ts');

registerSass(sass);
process.exitCode = runMahCli(process.argv.slice(2));
