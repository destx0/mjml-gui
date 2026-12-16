import type { Mock } from 'vitest';
import { buildSyncIndex, findInputForOutput, findOutputForInput } from '../../src/htmlTools/lineSync';
import { FolderFileEntry, diffFolderScan } from '../../src/htmlTools/folderSync';
import { SessionRenderCache, hashString, renderCacheKey } from '../../src/htmlTools/renderCache';
import { resetMemoryFiles } from '../../src/htmlTools/store';
import { openHtmlWorkspace } from '../../src/htmlTools/workspace';
import { drawEmail } from '../../src/clientPreview/draw';

vi.mock('../../src/clientPreview/models', () => ({ loadModels: vi.fn(() => Promise.resolve({})) }));
vi.mock('../../src/clientPreview/draw', () => ({
  drawEmail: vi.fn(async (_m: unknown, layer: HTMLElement) => {
    const frame = layer.ownerDocument.createElement('iframe');
    layer.appendChild(frame);
    return { frame, findings: { ready: 'ok', approximate: false, diagnostics: [], removed: [], missing: [], fonts: [], error: null } };
  }),
}));

const INPUT = `<!doctype html>
<html>
  <body>
    <table role="presentation">
      <tr>
        <td class="hero">
          <h1>Welcome back</h1>
          #if($vip)
          <p>Early access is live</p>
          #end
        </td>
      </tr>
    </table>
  </body>
</html>
`;
const OUTPUT = '<!doctype html><html><body><table role="presentation"><tr><td class="hero"><h1>Welcome&nbsp;back</h1>\n#if($vip)\n<p>Early access is live</p>\n#end\n</td></tr></table></body></html>';

describe('line sync (Split)', () => {
  const index = buildSyncIndex(INPUT, OUTPUT);
  const lineOf = (text: string, needle: string) => text.slice(0, text.indexOf(needle)).split('\n').length;

  test('an input line finds the same code in the minified output', () => {
    const span = findOutputForInput(index, lineOf(INPUT, '<p>Early'), 11)!;
    expect(OUTPUT.slice(span.start, span.end)).toBe('<p>');
    const text = findOutputForInput(index, lineOf(INPUT, 'Early access'), 15)!;
    expect(OUTPUT.slice(text.start, text.end)).toBe('Early access is live');
  });

  test('text changed by the tools (&nbsp;) still matches', () => {
    const span = findOutputForInput(index, lineOf(INPUT, 'Welcome'), 15)!;
    expect(OUTPUT.slice(span.start, span.end)).toContain('Welcome');
  });

  test('Velocity directives anchor both ways', () => {
    const out = findOutputForInput(index, lineOf(INPUT, '#if'), 11)!;
    expect(OUTPUT.slice(out.start, out.end)).toBe('#if($vip)');
    const back = findInputForOutput(index, out.startLine, out.startCol)!;
    expect(back.startLine).toBe(lineOf(INPUT, '#if'));
  });
});

describe('folder sync', () => {
  const entry = (path: string, lastModified: number, size = 10): FolderFileEntry =>
    ({ id: `fs:${path}`, path, name: path.split('/').pop()!, dir: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '', handle: {} as FileSystemFileHandle, lastModified, size });

  test('separates clean updates, conflicts with unsaved edits, new and removed files', () => {
    const prev = [entry('a.html', 1), entry('b.html', 1), entry('c.html', 1), entry('gone.html', 1)];
    const next = [entry('a.html', 2), entry('b.html', 2), entry('c.html', 1), entry('new/d.vm', 5)];
    const diff = diffFolderScan(prev, next, new Set(['fs:b.html']));
    expect(diff.updated.map((e) => e.path)).toEqual(['a.html']);
    expect(diff.conflicts.map((e) => e.path)).toEqual(['b.html']);
    expect(diff.added.map((e) => e.path)).toEqual(['new/d.vm']);
    expect(diff.removed).toEqual(['fs:gone.html']);
  });

  test('a file saved from here (known time) is not reported as changed', () => {
    const diff = diffFolderScan([entry('a.html', 1)], [entry('a.html', 9)], new Set(), new Map([['fs:a.html', 9]]));
    expect(diff.updated).toEqual([]);
  });
});

describe('render cache', () => {
  test('keys by file, content, client and dark; invalidating a file drops other contents only', () => {
    const cache = new SessionRenderCache({ maxEmulatedSlots: 2 });
    const slot = () => document.createElement('div');
    const h1 = hashString('<p>one</p>');
    const h2 = hashString('<p>two</p>');
    expect(h1).not.toBe(h2);
    const mk = (file: string, hash: string, client: string) => {
      const s = slot();
      s.hidden = true;
      document.body.append(s);
      const key = renderCacheKey(file, hash, client, false);
      cache.set({ kind: 'emulated', key, fileId: file, clientId: client, dark: false, slot: s, frame: null, findings: {} as any, summary: {} as any, usedAt: 0 });
      return { key, s };
    };
    const a1 = mk('a', h1, 'outlook');
    const a2 = mk('a', h2, 'outlook');
    cache.invalidateFile('a', h2);
    expect(cache.has(a1.key)).toBe(false);
    expect(a1.s.isConnected).toBe(false);
    expect(cache.has(a2.key)).toBe(true);
    // Least recently used hidden slots go first past the limit.
    mk('b', h1, 'gmail');
    mk('c', h1, 'gmail');
    expect(cache.has(a2.key)).toBe(false);
    cache.clear();
  });
});

describe('HTML workspace page', () => {
  const editor = {} as any;
  const file = (name: string, html: string, type = 'text/html') => ({ name, type, text: () => Promise.resolve(html) }) as unknown as File;
  const flush = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
  const $$ = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel));
  let fetchMock: Mock;
  let page: ReturnType<typeof openHtmlWorkspace> | null;

  beforeEach(() => {
    localStorage.clear();
    resetMemoryFiles();
    fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ enabled: true, from: 'me@x.test' }) }));
    (global as any).fetch = fetchMock;
  });
  afterEach(() => {
    page?.close();
    page = null;
    (global as any).fetch = undefined;
  });

  test('starts empty with the ways in; close removes it', async () => {
    page = openHtmlWorkspace(editor);
    await flush();
    expect($('.mhw-empty').hidden).toBe(false);
    expect($$('.mhw-empty button').map((b) => b.textContent)).toEqual(expect.arrayContaining(['Add files', 'New', 'Example']));
    expect(page.output()).toBe('');
    page.close();
    page = null;
    expect($('.mhw')).toBeNull();
  });

  test('added files are listed, the first opens, its output has the tools applied', async () => {
    page = openHtmlWorkspace(editor);
    await flush();
    await page.addFiles([file('a.html', INPUT), file('b.html', '<p>b</p>'), file('notes.txt', 'x', 'text/plain')]);
    await flush(10);
    expect($$('.mhw-file-row').map((r) => r.textContent)).toEqual(['a.html', 'b.html']);
    expect($('.mhw-file-row[aria-current="true"]').textContent).toBe('a.html');
    expect($('.mhw-crumb').textContent).toContain('a.html');
    expect(page.output()).toContain('#if($vip)');
    expect(page.output()).not.toMatch(/\n\s+</);
    expect($('.mhw-code-size').textContent).toMatch(/KB → .*KB/);
  });

  test('switching files and back reuses the drawn preview (no second draw)', async () => {
    page = openHtmlWorkspace(editor);
    await flush();
    await page.addFiles([file('a.html', '<p>a</p>'), file('b.html', '<p>b</p>')]);
    await flush(20);
    const draws = () => vi.mocked(drawEmail).mock.calls.length;
    const slotA = $('.mhw-slot:not([hidden])');
    expect(slotA).toBeTruthy();
    const before = draws();
    $$('.mhw-file-row')[1].click();
    await flush(20);
    expect(draws()).toBe(before + 1);
    expect($('.mhw-slot:not([hidden])')).not.toBe(slotA);
    $$('.mhw-file-row')[0].click();
    await flush(20);
    expect(draws()).toBe(before + 1);
    expect($('.mhw-slot:not([hidden])')).toBe(slotA);
  });

  test('Input / Output / Split, and Minify opens in Split', async () => {
    page = openHtmlWorkspace(editor, { mode: 'split' });
    await flush();
    expect($('.mhw-seg [data-mode="split"]').getAttribute('aria-checked')).toBe('true');
    expect($('.mhw-code-split').dataset.mode).toBe('split');
    ($('.mhw-seg [data-mode="output"]') as HTMLButtonElement).click();
    expect($('.mhw-code-split').dataset.mode).toBe('output');
    expect(($('.mhw-input-box') as HTMLElement).hidden).toBe(true);
  });

  test('turning a tool off re-runs the output', async () => {
    page = openHtmlWorkspace(editor);
    await flush();
    await page.addFiles([file('a.html', INPUT)]);
    await flush(10);
    expect(page.output()).not.toMatch(/\n\s+</);
    const minify = $$('.mhw-trow').find((r) => r.textContent?.includes('Minify'))!;
    (minify.querySelector('.mhw-sw') as HTMLButtonElement).click();
    await flush(10);
    expect(page.output()).toMatch(/\n\s+</);
  });
});
