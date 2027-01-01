/** Compiling in the worker: what it answers can be sent, and is what this thread makes. */
import { expect, test } from 'vitest';
import type { WorkerAnswer } from '../../src/core/workerClient';
import { compileEmail } from '../../src/mah/compiler';
import { createCompileServer } from '../../src/mah/compileServer';

const FILES = { 'styles/a.css': '@import "tokens.css";\n.x { color: var(--c); }', 'styles/tokens.css': ':root { --c: #123456; }' };
const SRC = '<head>\n  <link rel="stylesheet" href="../styles/a.css">\n</head>\n<body>\n  <p class="x">Hello</p>\n  <include src="../components/none" />\n</body>\n';

test('the worker’s answer is what this thread makes', async () => {
  const opts = { path: 'emails/a.mah' };
  const made = await new Promise<WorkerAnswer>((done) => createCompileServer((msg) => done(structuredClone(msg)))(structuredClone({ id: 1, src: SRC, files: FILES, opts })));
  const here = await compileEmail(SRC, FILES, opts);
  expect(here.html).toContain('color:#123456');
  expect(here.diagnostics.length).toBeGreaterThan(0);
  expect(made).toMatchObject({ ok: true, value: { html: here.html, diagnostics: here.diagnostics } });
});
