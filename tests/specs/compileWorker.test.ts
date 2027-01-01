/** Compiling in the worker: what it answers can be sent, and the page's cache has every stylesheet after it. */
import * as sass from 'sass';
import { beforeEach, describe, expect, test } from 'vitest';
import type { WorkerAnswer } from '../../src/core/workerClient';
import { compileEmail, prepareStyles, styleOrigins } from '../../src/mah/compiler';
import { type CompileRequest, createCompileServer } from '../../src/mah/compileServer';
import { addStyles, type CacheEntry, clearStylesheetCache, compileStylesheet, registerSass, stylesheetCached, stylesToKeep } from '../../src/mah/styles';
import type { MahDiagnostic } from '../../src/mah/ast';

const FILES: Record<string, string> = {
  'styles/a.scss': "@use 'tokens' as *;\n.x { color: $c; }",
  'styles/_tokens.scss': '$c: #123456;',
  'styles/bad.scss': '.x { color: $nothing; }',
};
const SRC = '<head>\n  <link rel="stylesheet" href="../styles/a.scss">\n</head>\n<body>\n  <p class="x">Hello</p>\n  <include src="../components/none" />\n</body>\n';
const host = (files = FILES) => ({ readFile: (p: string) => files[p] });

beforeEach(() => {
  clearStylesheetCache();
  registerSass(sass as never);
});

describe('the worker’s side', () => {
  const server = () => {
    const waiting = new Map<number, (msg: WorkerAnswer) => void>();
    const serve = createCompileServer((msg) => waiting.get(msg.id)!(structuredClone(msg)));
    let id = 0;
    return (msg: CompileRequest) =>
      new Promise<any>((done) => {
        waiting.set(++id, (a) => done(a.ok ? a.value : Promise.reject(new Error(a.error.message))));
        serve({ ...structuredClone(msg), id });
      });
  };

  test('an email, with the stylesheets it needed', async () => {
    const ask = server();
    const first = await ask({ type: 'email', src: SRC, files: FILES, opts: { path: 'emails/a.mah' } });
    expect(first.result.html).toContain('color:#123456');
    expect(first.result.diagnostics.length).toBeGreaterThan(0);
    expect(first.styles.map((s: CacheEntry) => s.path)).toEqual(['styles/a.scss']);
    // The page has it: not sent again.
    expect((await ask({ type: 'email', src: SRC, files: FILES, opts: { path: 'emails/a.mah' } })).styles).toEqual([]);
    // Asked for by name, it is.
    expect((await ask({ type: 'styles', paths: ['styles/a.scss'], files: FILES })).styles).toHaveLength(1);
    expect((await ask({ type: 'origins', path: 'styles/a.scss', files: FILES })).marks.length).toBeGreaterThan(0);
  });

  test('a page that gets them compiles without Sass, errors too', async () => {
    const { styles } = await server()({ type: 'styles', paths: ['styles/a.scss', 'styles/bad.scss'], files: FILES });
    clearStylesheetCache();
    registerSass(null as never);
    addStyles(styles);
    expect(compileStylesheet('styles/a.scss', host(), [])).toContain('#123456');
    const said: MahDiagnostic[] = [];
    expect(compileStylesheet('styles/bad.scss', host(), said)).toBe('');
    expect(said).toMatchObject([{ level: 'error', code: 'mah/sass', message: expect.stringContaining('Undefined variable') }]);
    // Kept for the next visit: what compiles.
    expect(stylesToKeep().map((s) => s.path)).toEqual(['styles/a.scss']);
  });
});

test('going back to what a stylesheet was needs no compiling', () => {
  const was = { ...FILES };
  compileStylesheet('styles/a.scss', host(was), []);
  const now = { ...FILES, 'styles/_tokens.scss': '$c: red;' };
  compileStylesheet('styles/a.scss', host(now), []);
  expect([stylesheetCached('styles/a.scss', host(was)), stylesheetCached('styles/a.scss', host(now))]).toEqual([true, true]);
  // The newest is the one kept.
  expect(stylesToKeep()).toMatchObject([{ css: expect.stringContaining('red') }]);
});

test('without a worker it all runs here, Sass loaded on the way', async () => {
  registerSass(null as never);
  await prepareStyles(['styles/a.scss'], FILES);
  expect(compileStylesheet('styles/a.scss', host(), [])).toContain('#123456');
  expect((await compileEmail(SRC, FILES, { path: 'emails/a.mah' })).html).toContain('color:#123456');
  expect((await styleOrigins('styles/a.scss', FILES))?.css).toContain('#123456');
  expect(await styleOrigins('styles/bad.scss', FILES)).toBe(null);
});
