import { flushSync } from 'svelte';
import type { Mock } from 'vitest';
import { buildSyncIndex, findInputForOutput, findOutputForInput } from '../../src/codeEditor/lineSync';
import { FolderFileEntry, diffFolderScan } from '../../src/htmlTools/folderSync';
import { SessionRenderCache, hashString, renderCacheKey } from '../../src/htmlTools/renderCache';
import { resetMemoryFiles } from '../../src/htmlTools/store';
import { resetImageMemory } from '../../src/htmlTools/imageLibrary';
import { openStudio } from '../../src/htmlTools/studio';
import { mountPalette } from '../../src/palette';
import { drawEmail } from '../../src/clientPreview/draw';
import { caseRows, missingNames, parseDataXml, renderCase, suggestDerived } from '../../src/testData/dataSet';

vi.mock('../../src/clientPreview/models', () => ({ loadModels: vi.fn(() => Promise.resolve({})) }));
vi.mock('../../src/clientPreview/draw', async (original) => ({
  ...(await original<typeof import('../../src/clientPreview/draw')>()),
  drawEmail: vi.fn(async (_m: unknown, layer: HTMLElement) => {
    const frame = layer.ownerDocument.createElement('iframe');
    layer.appendChild(frame);
    return { frame, findings: { ready: 'ok', approximate: false, diagnostics: [], removed: [], missing: [], fonts: [], error: null } };
  }),
}));

// With no Worker here the tools run on this thread, loaded on first use: have them ready.
beforeAll(async () => {
  await Promise.all([import('../../src/htmlTools/tools'), import('../../src/production')]);
});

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

const MOCK_XML = `This XML file does not appear to have any style information associated with it.
<job jobReferenceNo="J1"><channel>Both</channel>
  <dataSet type="A">
    <letter transactionId="A-Case1"><recipient><name><firstName><![CDATA[ Ana ]]></firstName></name>
      <address><postCode><![CDATA[ SS1 1AA ]]></postCode></address></recipient>
      <fad><fundVal><![CDATA[ 100 ]]></fundVal><ifMemRegistered><![CDATA[ true ]]></ifMemRegistered></fad></letter>
    <letter transactionId="A-Case2"><recipient><name><firstName><![CDATA[ Bo ]]></firstName></name>
      <address><postCode><![CDATA[ E1 6AN ]]></postCode></address></recipient>
      <fad><fundVal><![CDATA[ 0 ]]></fundVal><ifMemRegistered><![CDATA[ false ]]></ifMemRegistered></fad></letter>
  </dataSet>
</job>`;
const MOCK_TEMPLATE = [
  '<!doctype html><html><body>',
  '#set($preheader = "Hi")',
  '<p>Hello $addresseeFirstName,</p>',
  '#if($ifMemRegistered.equalsIgnoreCase("true"))<p>Registered</p>#else<p>Not registered</p>#end',
  '<p>Half: ${fundVal50per}</p>#foreach($i in [1..2])&nbsp;#end',
  '</body></html>',
].join('\n');

describe('mock data (XML)', () => {
  const set = parseDataXml(MOCK_XML, 'job.xml');

  test('one case per repeated record; leaves by name, attributes, containers, the job around them', () => {
    expect(set.record).toBe('letter');
    expect(set.cases.map((c) => c.label)).toEqual(['A-Case1', 'A-Case2']);
    const v = set.cases[0].values as any;
    expect(v.firstName).toBe('Ana');
    expect(v.transactionId).toBe('A-Case1');
    expect(v.recipient.address.postCode).toBe('SS1 1AA');
    expect(v.channel).toBe('Both');
    expect(v.jobReferenceNo).toBe('J1');
  });

  test('key/value entries (adhocData) are values by key and a map; never records', () => {
    const entry = (k: string, v: string) => `<adhocData><value><![CDATA[ ${v} ]]></value><key><![CDATA[ ${k} ]]></key></adhocData>`;
    const letter = (id: string, fvr: string) =>
      `<letter transactionId="${id}"><title>Mr</title><AdhocLetter>${entry('ditm_FVR', fvr)}${entry('cond_ifMemInFad', 'Yes')}${entry('cond_age60Less69.6', 'No')}</AdhocLetter></letter>`;
    const two = parseDataXml(`<job><dataSet>${letter('L1', '20000')}${letter('L2', '0')}</dataSet></job>`, 'job.xml');
    expect(two.cases.map((c) => c.label)).toEqual(['L1', 'L2']);
    const v = two.cases[0].values as any;
    expect(v.ditm_FVR).toBe('20000');
    expect(v.cond_ifMemInFad).toBe('Yes');
    expect(v.adhocData).toEqual({ ditm_FVR: '20000', cond_ifMemInFad: 'Yes', 'cond_age60Less69.6': 'No' });
    expect(v.AdhocLetter.adhocData.ditm_FVR).toBe('20000');
    expect(v.value).toBeUndefined();
    expect(v.key).toBeUndefined();
    expect(two.cases[1].values.ditm_FVR).toBe('0');
    const tpl = '$ditm_FVR|$adhocData.get("cond_age60Less69.6")|$adhocData.ditm_FVR|#if($cond_ifMemInFad.equalsIgnoreCase("yes"))fad#end';
    expect(renderCase(tpl, two.cases[0], '')).toBe('20000|No|20000|fad');
    // One letter: its entries aren't taken for the records.
    const one = parseDataXml(`<job><dataSet>${letter('L1', '5')}</dataSet></job>`, 'job.xml');
    expect(one.record).toBe('job');
    expect(one.cases).toHaveLength(1);
    expect(one.cases[0].values.ditm_FVR).toBe('5');
  });

  test('missing names (not loop or #set locals) get drafted #set lines', () => {
    const missing = missingNames(MOCK_TEMPLATE, set, '');
    expect(missing).toEqual(['addresseeFirstName', 'fundVal50per']);
    const draft = suggestDerived(missing, MOCK_TEMPLATE, set);
    expect(draft).toContain('#set($addresseeFirstName = $firstName)');
    expect(draft).toContain('#set($fundVal50per = $math.roundTo(2, $math.mul($fundVal, 0.5)))');
    expect(missingNames(MOCK_TEMPLATE, set, draft)).toEqual([]);
    const other = { ...set, cases: [{ label: 'x', title: '', values: { PotValue: '1', fundVal: '0', fundValue: '9', memAge: '65 years 1 day' } }] };
    expect(suggestDerived(['potValLs5k', 'isFundVlZero', 'memAgeLs104n6', 'condn1'], '$condn1.equalsIgnoreCase("true")', other).split('\n')).toEqual([
      '#set($potValLs5k = $math.toNumber($PotValue) < 5000) ## guess: PotValue under 5000',
      '#set($isFundVlZero = $math.toNumber($fundVal) == 0) ## guess: fundVal is 0',
      '#set($memAgeLs104n6 = $math.toNumber($memAge) < 104.5) ## guess: memAge under 104 years 6 months',
      '#set($condn1 = "false") ## unknown: set the rule',
    ]);
  });

  test('a case as table rows: derived values as they come out first, then the XML; flags say how they read', () => {
    const xml = `<job><dataSet>
      <letter transactionId="L1"><fad><fundVal>100</fundVal><ifReg>Yes</ifReg><ok>True</ok><no>false</no><blank></blank></fad></letter>
      <letter transactionId="L2"><fad><fundVal>0</fundVal><ifReg>No</ifReg><ok>x</ok><no>x</no><blank></blank></fad></letter>
    </dataSet></job>`;
    const one = parseDataXml(xml, 'job.xml');
    const rows = caseRows(one.cases[0], '#set($isZero = $math.toNumber($fundVal) == 0)\n#set($fundVal = "9")');
    expect(rows.slice(0, 2)).toMatchObject([
      { name: 'isZero', value: 'false', from: 'derived', flag: false },
      { name: 'fundVal', value: '9', from: 'derived', overrides: true },
    ]);
    const by = (n: string) => rows.find((r) => r.name === n)!;
    expect(by('transactionId')).toMatchObject({ value: 'L1', from: 'xml', flag: undefined });
    expect(by('ifReg')).toMatchObject({ value: 'Yes', flag: true });
    expect(by('ok')).toMatchObject({ value: 'True', flag: true });
    expect(by('no')).toMatchObject({ value: 'false', flag: false });
    expect(by('blank').value).toBe('');
    expect(by('fad')).toMatchObject({ group: true, value: '5 values: fundVal, ifReg, ok, no, …' });
    expect(rows.filter((r) => r.name === 'fundVal')).toHaveLength(1);
    // Yes and True match the template's "true".
    expect(renderCase('#if($ifReg.equalsIgnoreCase("true") && $ok == "true")both#end', one.cases[0], '')).toBe('both');
    expect(renderCase('#if($ifReg == "false")no#end', one.cases[1], '')).toBe('no');
  });

  test('renders a case with the derived values first', () => {
    const draft = suggestDerived(missingNames(MOCK_TEMPLATE, set, ''), MOCK_TEMPLATE, set);
    const html = renderCase(MOCK_TEMPLATE, set.cases[0], draft);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('Hello Ana,');
    expect(html).toContain('Half: 50');
    expect(renderCase(MOCK_TEMPLATE, set.cases[1], draft)).toContain('Not registered');
  });
});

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

  test('trimmed, it keeps what is on screen and the pictures from real Outlook', () => {
    const cache = new SessionRenderCache();
    const add = (key: string, hidden: boolean) => {
      const slot = document.body.appendChild(document.createElement('div'));
      slot.hidden = hidden;
      cache.set({ kind: 'emulated', key, fileId: key, clientId: 'gmail', dark: false, slot, frame: null, findings: {} as any, summary: {} as any, usedAt: 0 });
      return slot;
    };
    const [shown, hidden] = [add('shown', false), add('hidden', true)];
    cache.set({ kind: 'real', key: 'real', fileId: 'real', clientId: 'outlook', dark: false, render: {} as any, summary: {} as any, usedAt: 0 });
    cache.trim();
    expect(['shown', 'hidden', 'real'].map((k) => cache.has(k))).toEqual([true, false, true]);
    expect([shown.isConnected, hidden.isConnected]).toEqual([true, false]);
    cache.clear();
  });
});

describe('Studio', () => {
  const editor = {} as any;
  const file = (name: string, html: string, type = 'text/html') => ({ name, type, text: () => Promise.resolve(html) }) as unknown as File;
  const flush = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  /** The page as it stands: what was changed is drawn first. */
  const $ = (sel: string) => (flushSync(), document.querySelector(sel) as HTMLElement);
  const $$ = (sel: string) => (flushSync(), Array.from(document.querySelectorAll<HTMLElement>(sel)));
  /** One of a row of choices, by its words. */
  const choice = (group: string, label: string) => $$(`[aria-label="${group}"] [role="radio"]`).find((b) => b.textContent!.trim() === label)!;
  const status = (id: string) => $(`[data-status-bar] [data-st="${id}"]`);
  const message = () => $('[data-message]')?.textContent;
  const type = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => ((field.value = value), field.dispatchEvent(new Event('input', { bubbles: true })));
  let fetchMock: Mock;
  let page: ReturnType<typeof openStudio> | null;

  beforeEach(() => {
    localStorage.clear();
    resetMemoryFiles();
    resetImageMemory();
    fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ enabled: true, from: 'me@x.test' }) }));
    (global as any).fetch = fetchMock;
  });
  afterEach(() => {
    page?.close();
    page = null;
    (global as any).fetch = undefined;
  });

  test('clients and tools float in a card over the preview once a file is open; the top button shows and hides it (remembered)', async () => {
    localStorage.setItem('mahmail.studio', JSON.stringify({ clientsPlace: 'float', v: 2 }));
    page = openStudio(editor);
    await flush();
    const toggle = $('[data-clients]');
    const card = $('[data-clients-card]');
    const code = $('[data-code]') as HTMLElement;
    expect(card.parentElement).toBe($('.mhw-center'));
    // Nothing open: no clients, no code.
    expect([card.hidden, code.hidden]).toEqual([true, true]);
    await page.addFiles([file('a.html', INPUT)]);
    await flush(10);
    expect([card.hidden, code.hidden]).toEqual([false, false]);
    expect(toggle.closest('[data-top]')).not.toBeNull();
    expect(card.contains(choice('Preview', 'All'))).toBe(true);
    expect(card.querySelector('[role="tablist"]')).not.toBeNull();
    // The tools are in the card, and only there.
    expect(card.querySelector('[data-tools]')).not.toBeNull();
    expect($('[data-code-head] [data-tools]')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    expect($('[data-clients]').getAttribute('aria-expanded')).toBe('false');
    expect(card.hidden).toBe(true);
    page.close();
    page = openStudio(editor);
    await flush();
    expect($('[data-clients]').getAttribute('aria-expanded')).toBe('false');
  });

  test('Replace all in every email, the open one too, is taken back by one Undo', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', '<p>old one</p>'), file('b.html', '<p>old two</p>')]);
    await flush(10);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    const find = $('.mhw-search-input') as HTMLInputElement;
    const hits = () => $$('.mhw-search-hit .mhw-search-text').map((h) => h.textContent);
    type(find, 'old');
    await vi.waitFor(() => expect(hits()).toHaveLength(2));
    $('.mhw-search-twist').click();
    type($('.mhw-search-replace-row input') as HTMLInputElement, 'new');
    $('.mhw-search-replall').click();
    $('.mhw-search-replall').click();
    await vi.waitFor(() => expect($('.mhw-search-summary').textContent).toBe('Replaced 2 in 2 files'));
    $$('.mjws-toast-action').filter((b) => b.textContent === 'Undo').pop()!.click();
    await vi.waitFor(() => expect(hits().sort()).toEqual(['<p>old one</p>', '<p>old two</p>']));
    expect(message()).toBe('Put back');
  });

  test('Space+Tab: code or canvas on the whole page, side by side one Tab further', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', INPUT)]);
    await flush(10);
    const shown = () => [!$('[data-code]').hidden, !$('.mhw-center').hasAttribute('inert')];
    const key = (type: string, k: string) => window.dispatchEvent(new KeyboardEvent(type, { key: k, cancelable: true }));
    const spaceTab = async (tabs = 1) => {
      key('keydown', ' ');
      for (let i = 0; i < tabs; i++) key('keydown', 'Tab');
      key('keyup', 'Tab');
      key('keyup', ' ');
      await flush(5);
    };
    const off = mountPalette();
    try {
      expect(shown()).toEqual([true, true]);
      await spaceTab();
      expect(shown()).toEqual([true, false]);
      await spaceTab();
      expect(shown()).toEqual([false, true]);
      await spaceTab();
      expect(shown()).toEqual([true, false]);
      await spaceTab(2);
      expect(shown()).toEqual([true, true]);
      // The clients are in the preview: asking for them brings it back.
      await spaceTab();
      $('[data-clients]').click();
      expect(shown()).toEqual([true, true]);
      expect($('[data-clients-card]').hidden).toBe(false);
    } finally {
      off();
    }
  });

  test('the example comes with test data: its preview greets by name', async () => {
    page = openStudio(editor);
    await flush();
    $$('[data-empty] button').find((b) => b.textContent!.trim() === 'Example')!.click();
    await flush(30);
    expect($('[data-case-name]').textContent).toBe('Asha');
    expect($('[data-case-n]').textContent).toBe('1/2');
  });

  test('zoom: − / + step, the label switches fit and actual size, All sizes the thumbnails', async () => {
    page = openStudio(editor);
    await flush();
    expect($('[data-zoom]')).toBeNull();
    await page.addFiles([file('a.html', INPUT)]);
    await flush(10);
    const [out, , inn] = $$('[data-zoom] button') as HTMLButtonElement[];
    const label = () => $$('[data-zoom] button')[1];
    expect(label().hasAttribute('data-fit')).toBe(true);
    out.click();
    expect(label().textContent).toBe('90%');
    expect(label().hasAttribute('data-fit')).toBe(false);
    inn.click();
    inn.click();
    expect(label().textContent).toBe('110%');
    expect(JSON.parse(localStorage.getItem('mahmail.studio')!).zoom).toBe(1.1);
    label().click();
    expect(label().hasAttribute('data-fit')).toBe(true);
    choice('Preview', 'All').click();
    await flush(10);
    expect(label().textContent).toBe('30%');
    inn.click();
    expect(label().textContent).toBe('40%');
    expect(($('.mhw-stage') as HTMLElement).style.getPropertyValue('--mhw-grid-zoom')).toMatch(/^1\.33/);
  });

  test('pinch (Ctrl + wheel) on the canvas zooms the preview, not the page', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', INPUT)]);
    await flush(10);
    const stage = $('.mhw-stage');
    const pinch = (deltaY: number, ctrlKey = true) => {
      const ev = new WheelEvent('wheel', { deltaY, ctrlKey, bubbles: true, cancelable: true });
      // happy-dom drops ctrlKey from WheelEvent's init.
      Object.defineProperty(ev, 'ctrlKey', { value: ctrlKey });
      stage.dispatchEvent(ev);
      return ev.defaultPrevented;
    };
    expect(pinch(-10)).toBe(true);
    expect($$('[data-zoom] button')[1].textContent).toBe('111%');
    // A big mouse step is capped (about 28%).
    pinch(-400);
    expect($$('[data-zoom] button')[1].textContent).toBe('142%');
    // A plain wheel scrolls as usual.
    expect(pinch(-10, false)).toBe(false);
    expect($$('[data-zoom] button')[1].textContent).toBe('142%');
  });

  test('clients: brand tabs, one brand listed at a time, no counts', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', INPUT)]);
    await flush(10);
    const TABS = '[data-clients-card] [role="tab"]';
    const tabs = $$(TABS);
    expect(tabs.map((t) => t.getAttribute('aria-label'))).toEqual(['Outlook', 'Gmail', 'Apple Mail', 'Yahoo', 'AOL']);
    for (const t of tabs) expect(t.firstElementChild).not.toBeNull();
    const names = () => $$('[data-client]').map((n) => n.textContent!.trim());
    // Opens on the brand being previewed (no dot or other marker on the tab).
    expect($(`${TABS}[aria-selected="true"]`).getAttribute('aria-label')).toBe('Outlook');
    expect(tabs.every((t) => t.textContent!.trim() === '')).toBe(true);
    expect(names()).toContain('Outlook for Mac');
    expect(names()).not.toContain('Android app');
    expect($('[data-worker]')).not.toBeNull();
    // No issue counts anywhere in the list.
    expect($$('[data-client]').every((r) => !/\d/.test(r.textContent || ''))).toBe(true);
    // Browsing another brand doesn't change the preview.
    $(`${TABS}[aria-label="Gmail"]`).click();
    expect(names()).toEqual(['Web (Windows)', 'Web (Mac)', 'Web (widescreen)', 'Android app', 'iPhone app', 'App, other account']);
    expect(status('client').textContent).toContain('Classic Outlook (emulated)');
    expect($('[data-worker]')).toBeNull();
    $$('[data-client]')[3].click();
    expect(status('client').textContent).toContain('Gmail app on Android');
    expect($('[data-client][aria-checked="true"]').textContent!.trim()).toBe('Android app');
  });

  test('problems the client found: listed from the status bar, closed by the same button or a click elsewhere', async () => {
    vi.mocked(drawEmail).mockImplementationOnce(async (_m: unknown, layer: HTMLElement) => {
      const frame = document.createElement('iframe');
      layer.appendChild(frame);
      const problem = { severity: 'warning', message: 'The text can’t be read', fix: 'Set a colour' };
      return { frame, findings: { ready: 'ok', approximate: false, diagnostics: [problem], removed: [], missing: [], fonts: [], error: null } } as any;
    });
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', INPUT)]);
    await flush(30);
    const press = (el: HTMLElement) => (el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })), el.click());
    const button = () => status('problems').querySelector('button')!;
    expect(button().textContent!.trim()).toBe('1');
    press(button());
    expect($('[data-findings]').textContent).toContain('The text can’t be read');
    press(button());
    expect($('[data-findings]')).toBeNull();
    press(button());
    press($('.mhw-stage'));
    expect($('[data-findings]')).toBeNull();
  });

  test('starts empty with the ways in; close removes it', async () => {
    page = openStudio(editor);
    await flush();
    expect($$('[data-empty] button').map((b) => b.textContent!.trim())).toEqual(expect.arrayContaining(['Add files', 'New', 'Example']));
    expect(page.output()).toBe('');
    page.close();
    page = null;
    expect($('.mhw')).toBeNull();
  });

  test('added files are listed, the first opens, its output has the tools applied', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', INPUT), file('b.html', '<p>b</p>'), file('notes.txt', 'x', 'text/plain')]);
    await flush(10);
    expect(page.treePaths()).toEqual(['a.html', 'b.html']);
    expect(page.activePath()).toBe('a.html');
    expect($('.mhw-tree file-tree-container')).toBeTruthy();
    expect($('[data-file]').textContent).toContain('a.html');
    expect(page.output()).toContain('#if($vip)');
    expect(page.output()).not.toMatch(/\n\s+</);
    expect(status('size').textContent).toMatch(/KB\s*→.*KB/);
    expect($('[data-code-head]').textContent).not.toMatch(/KB/);
  });

  test('status bar: the code’s items under the code, the preview’s under the preview; right-click hides and moves them', async () => {
    localStorage.setItem('mahmail.studio', JSON.stringify({ clientsPlace: 'float', v: 2 }));
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', INPUT)]);
    await flush(10);
    const ids = (zone: string) => $$(`[data-zone="${zone}"] > [data-st]`).map((n) => n.dataset.st);
    expect(ids('codeL')).toEqual(['code', 'files', 'folder', 'branch', 'messages']);
    expect(ids('codeR')).toEqual(['size', 'errors', 'compat']);
    expect(ids('viewL')).toEqual(['case']);
    expect(ids('viewC')).toEqual(['client', 'changes', 'problems']);
    expect(ids('viewR')).toEqual(['width', 'xray', 'sync', 'inspect', 'zoom']);
    // The two halves are as wide as the panes above them.
    const [code, view] = Array.from($('[data-status-bar]').children);
    expect(code.contains(status('size'))).toBe(true);
    expect(view.contains(status('zoom'))).toBe(true);
    expect($('[data-status-bar]').style.gridTemplateColumns).toBe($('.mhw-center').parentElement!.style.gridTemplateColumns);

    $('[data-status-bar]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 700 }));
    const row = (id: string) => $(`[data-status-menu] [data-st="${id}"]`);
    expect($$('[data-status-menu] [role="group"]')).toHaveLength(5);
    row('size').click();
    expect(status('size').hidden).toBe(true);
    expect(row('size').getAttribute('aria-checked')).toBe('false');
    // Alt+↑ at the top of a section: to the end of the one before.
    row('size').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }));
    expect(ids('codeL')).toEqual(['code', 'files', 'folder', 'branch', 'messages', 'size']);
    row('case').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    expect(ids('viewC')).toEqual(['case', 'client', 'changes', 'problems']);
    const saved = JSON.parse(localStorage.getItem('mahmail.studio.status')!);
    expect(saved.hidden).toEqual(['size']);
    expect(saved.zones.viewC[0]).toBe('case');
    $('[data-reset]').click();
    expect(ids('codeR')).toEqual(['size', 'errors', 'compat']);
    expect(status('size').hidden).toBe(false);
    await flush();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect($('[data-status-menu]')).toBeNull();
    expect($('.mhw')).not.toBeNull();
  });

  test('Format lays the HTML out again as one edit; only whitespace changes', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('m.html', '<table><tr><td>#if($a)<p>A</p>#end</td></tr></table>')]);
    await flush(10);
    const formatBtn = $('[data-code-head] [data-format]') as HTMLButtonElement;
    formatBtn.click();
    await flush();
    expect(($('.mhw-fallback-input') as HTMLTextAreaElement).value).toBe(
      '<table>\n  <tr>\n    <td>\n      #if($a)\n        <p>A</p>\n      #end\n    </td>\n  </tr>\n</table>',
    );
    expect(message()).toMatch(/^Formatted/);
    formatBtn.click();
    expect(message()).toBe('Already formatted');
  });

  test('switching files and back reuses the drawn preview (no second draw)', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', '<p>a</p>'), file('b.html', '<p>b</p>')]);
    await flush(20);
    const draws = () => vi.mocked(drawEmail).mock.calls.length;
    const slotA = $('.mhw-slot:not([hidden])');
    expect(slotA).toBeTruthy();
    const before = draws();
    page.openPath('b.html');
    await flush(20);
    expect(page.activePath()).toBe('b.html');
    expect(draws()).toBe(before + 1);
    expect($('.mhw-slot:not([hidden])')).not.toBe(slotA);
    page.openPath('a.html');
    await flush(20);
    expect(draws()).toBe(before + 1);
    expect($('.mhw-slot:not([hidden])')).toBe(slotA);
  });

  test('Input / Output / Split, and /minify opens in Split', async () => {
    page = openStudio(editor, { mode: 'split' });
    await flush();
    expect($$('[data-code-head] [role="radio"]').map((b) => b.textContent!.trim())).toEqual(['Input', 'Output', 'Split']);
    expect(choice('Code', 'Split').getAttribute('aria-checked')).toBe('true');
    expect($('.mhw-code-split').dataset.mode).toBe('split');
    choice('Code', 'Output').click();
    expect($('.mhw-code-split').dataset.mode).toBe('output');
    expect(($('.mhw-input-box') as HTMLElement).hidden).toBe(true);
  });

  test('turning a tool off re-runs the output', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', INPUT)]);
    await flush(10);
    expect(page.output()).not.toMatch(/\n\s+</);
    $('[data-tools] [role="switch"][aria-label^="Minify"]').click();
    await flush(10);
    expect(page.output()).toMatch(/\n\s+</);
  });

  test('the switch beside Tools turns every tool on or off', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', INPUT)]);
    await flush(10);
    const all = $('[data-tools] [role="switch"][aria-label^="Turn every tool"]');
    const rows = () => $$('[data-tool] [role="switch"]').map((s) => s.getAttribute('aria-checked'));
    // Inline CSS is off by default: some on.
    expect(all.getAttribute('aria-checked')).toBe('mixed');
    all.click();
    await flush(10);
    expect(rows().every((c) => c === 'true')).toBe(true);
    expect(all.getAttribute('aria-checked')).toBe('true');
    all.click();
    await flush(10);
    expect(rows().every((c) => c === 'false')).toBe(true);
    expect(all.getAttribute('aria-checked')).toBe('false');
    expect(page.output()).toBe(INPUT);
    // The fold still works on its own.
    $('[data-tools] [data-fold]').click();
    expect($('[data-tools] [data-fold]').getAttribute('aria-expanded')).toBe('false');
    expect(rows()).toEqual([]);
  });

  test('Send: a modal of everyone sent to before; tick, select all, add more, send', async () => {
    localStorage.setItem('mahmail.sendRecent', JSON.stringify(['a@x.test', 'b@x.test', 'c@x.test']));
    localStorage.setItem('mahmail.sendLast', JSON.stringify(['b@x.test']));
    localStorage.setItem('mahmail.sendNames', JSON.stringify({ 'a@x.test': 'Ana' }));
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', '<!doctype html><html><head><title>Spring sale</title></head><body><a href="https://x.test">Shop</a></body></html>')]);
    await flush(10);
    $('[data-send]').click();
    expect($('[data-subject]').textContent).toBe('Spring sale');
    const rows = () => $$('[data-person]');
    const addrs = () => rows().map((r) => r.dataset.person);
    const ticks = () => rows().map((r) => r.querySelector('[role="checkbox"]')!.getAttribute('aria-checked'));
    // Everyone listed; last time's recipients ticked; names shown.
    expect(addrs()).toEqual(['a@x.test', 'b@x.test', 'c@x.test']);
    expect(rows()[0].textContent).toMatch(/Ana\s*a@x.test/);
    expect(ticks()).toEqual(['false', 'true', 'false']);
    expect($('[data-all]').getAttribute('aria-checked')).toBe('mixed');
    $('[data-all]').click();
    expect(ticks()).toEqual(['true', 'true', 'true']);
    rows()[2].querySelector<HTMLElement>('[role="checkbox"]')!.click();
    expect(ticks()).toEqual(['true', 'true', 'false']);
    // Add more: a pasted list goes on top, ticked, and is remembered; a bad one is refused.
    const input = $('[data-send-dialog] input') as HTMLInputElement;
    const enter = () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    type(input, 'nope');
    enter();
    expect($('[data-send-dialog] [role="alert"]').textContent).toBe('Not an address: nope');
    type(input, 'd@x.test, e@x.test');
    enter();
    expect(addrs()).toEqual(['d@x.test', 'e@x.test', 'a@x.test', 'b@x.test', 'c@x.test']);
    expect(JSON.parse(localStorage.getItem('mahmail.sendRecent')!)).toContain('e@x.test');
    // Typing finds.
    type(input, 'ana');
    expect(rows()).toHaveLength(1);
    type(input, '');
    // Forget one.
    rows()[4].querySelector<HTMLElement>('[data-forget]')!.click();
    expect(rows()).toHaveLength(4);
    expect(JSON.parse(localStorage.getItem('mahmail.sendRecent')!)).not.toContain('c@x.test');
    const go = $('[data-go]');
    expect(go.textContent!.trim()).toBe('Send to 4');
    go.click();
    await flush(10);
    const post = fetchMock.mock.calls.find((c: any[]) => c[1]?.method === 'POST')!;
    const body = JSON.parse(post[1].body);
    expect(body.to).toEqual(['d@x.test', 'e@x.test', 'a@x.test', 'b@x.test']);
    expect(body.subject).toBe('Spring sale');
    expect(body.html).toBe(page!.output());
    expect(body.text).toContain('Shop');
    expect(message()).toMatch(/Sent to d@x.test/);
    expect($('[data-send-dialog]')).toBeNull();
  });

  test('Send: Escape and the backdrop close it', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('a.html', '<p>Hi</p>')]);
    await flush(10);
    $('[data-send]').click();
    expect($('[data-hint]').textContent).toMatch(/No addresses yet/);
    expect(($('[data-go]') as HTMLButtonElement).disabled).toBe(true);
    $('[data-send-dialog] input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect($('[data-send-dialog]')).toBeNull();
    $('[data-send]').click();
    $('[data-send-dialog]').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect($('[data-send-dialog]')).toBeNull();
  });

  const stored = () => Object.values(JSON.parse(localStorage.getItem('mahmail.studio.data')!).byDoc) as Array<{ xmlName: string; prelude: string; xml: string }>;

  test('the file tree’s open and closed folders come back after a reload, even around the open email', async () => {
    const row = (dir: string) => $('.mhw-tree file-tree-container').shadowRoot!.querySelector<HTMLElement>(`[data-item-path="${dir}"]`);
    const open = (dir: string) => row(dir)?.getAttribute('aria-expanded');
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('letter.vm', MOCK_TEMPLATE), file('promo-1.html', '<p>1</p>'), file('promo-2.html', '<p>2</p>')]);
    await page.loadData(file('job.xml', MOCK_XML, 'application/xml'));
    await flush(30);
    expect([open('letter.vm/'), open('letter.vm/cases/'), open('promo/')]).toEqual(['true', 'true', 'false']);
    row('letter.vm/cases/')!.click();
    row('promo/')!.click();
    await flush(30);
    page.close();
    page = openStudio(editor);
    await flush(30);
    expect([open('letter.vm/'), open('letter.vm/cases/'), open('promo/')]).toEqual(['true', 'false', 'true']);
    // The folder of the email that reopens stays closed too…
    // Its name opens the email, its chevron what is under it.
    row('letter.vm/')!.querySelector<HTMLElement>('[data-item-section="icon"]')!.click();
    await flush(30);
    page.close();
    page = openStudio(editor);
    await flush(30);
    expect($('.mhw').textContent).toContain('letter.vm');
    expect(open('letter.vm/')).toBe('false');
    // …until a file in it is picked.
    page.openPath('letter.vm/derived.vm');
    await flush(30);
    expect(open('letter.vm/')).toBe('true');
  });

  test('XML test data: the email becomes a folder (email, XML, derived.vm, cases); each case previews as a mock', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('letter.vm', MOCK_TEMPLATE), file('other.html', '<p>x</p>')]);
    await flush(10);
    expect(page.treePaths()).toEqual(['letter.vm', 'other.html']);
    await page.loadData(file('job.xml', MOCK_XML, 'application/xml'));
    await flush(10);
    expect(page.treePaths()).toEqual([
      'letter.vm/',
      'letter.vm/job.xml',
      'letter.vm/derived.vm',
      'letter.vm/cases/',
      'letter.vm/cases/A-Case1',
      'letter.vm/cases/A-Case2',
      'other.html',
    ]);
    // The code keeps the Velocity; the preview has the case's values.
    expect(page.output()).toContain('$addresseeFirstName');
    expect(page.previewHtml()).toContain('Hello Ana,');
    expect(page.previewHtml()).toContain('Half: 50');
    expect(page.previewHtml()).toContain('<p>Registered');
    expect($('[data-case-name]').textContent).toBe('A-Case1');
    expect($('[data-case-n]').textContent).toBe('1/2');
    // Drafted from the names: the template's extra values.
    expect(stored()[0].prelude).toContain('#set($fundVal50per');
    $('[data-next-case]').click();
    await flush(10);
    expect(page.previewHtml()).toContain('Hello Bo,');
    expect(page.previewHtml()).toContain('Not registered');
    // A case row in the tree picks it.
    page.openPath('letter.vm/cases/A-Case1');
    await flush(10);
    expect(page.previewHtml()).toContain('Hello Ana,');
    // derived.vm opens in the code editor (Input only; the mode comes back with the email).
    page.setMode('split');
    page.openPath('letter.vm/derived.vm');
    await flush(10);
    expect(page.pane()).toBe('derived');
    expect(page.activePath()).toBe('letter.vm/derived.vm');
    expect($('[data-crumb]').textContent!.replace(/\s/g, '')).toBe('letter.vm›derived.vm');
    expect($('.mhw-code-split').dataset.mode).toBe('input');
    const ta = $('.mhw-fallback-input') as HTMLTextAreaElement;
    expect(ta.value).toContain('#set($fundVal50per');
    // Edits run the preview again.
    ta.value = `${ta.value}\n#set($addresseeFirstName = "Zed")`;
    ta.dispatchEvent(new Event('input'));
    await flush(360);
    expect(page.previewHtml()).toContain('Hello Zed,');
    expect(stored()[0].prelude).toContain('"Zed"');
    $('[data-crumb] button').click();
    await flush(10);
    expect(page.pane()).toBe('doc');
    expect($('.mhw-code-split').dataset.mode).toBe('split');
    expect(ta.value).toBe(MOCK_TEMPLATE);
    // The other email has no data: no case to step through.
    page.openPath('other.html');
    await flush(10);
    expect($('[data-case-name]')).toBeNull();
    expect(page.previewHtml()).toBe(page.output());
  });

  test('a case’s data: the test data panel in the editor’s place; a value changed there goes into the XML', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('letter.vm', MOCK_TEMPLATE)]);
    await flush(10);
    await page.loadData(file('job.xml', MOCK_XML, 'application/xml'));
    await flush(10);
    const caseData = $('[data-case-data]');
    caseData.click();
    await flush(10);
    expect(page.pane()).toBe('case');
    expect(page.activePath()).toBe('letter.vm/cases/A-Case1');
    expect($('[data-case-view]').hidden).toBe(false);
    expect($('[data-crumb]').textContent!.replace(/\s/g, '')).toBe('letter.vm›A-Case1');
    expect(caseData.getAttribute('aria-pressed')).toBe('true');
    const panel = $('[data-case-view] [data-test-data]');
    expect(panel.querySelector('[data-case]')!.textContent).toContain('A-Case1');
    expect(panel.querySelector('[data-derived]')!.textContent).toMatch(/addresseeFirstName\s*Ana/);
    const field = (value: string) => Array.from(panel.querySelectorAll<HTMLInputElement>('input')).find((i) => i.value === value);
    expect(field('Ana')).toBeTruthy();
    // The next case: the panel follows.
    $('[data-next-case]').click();
    await flush(10);
    expect(page.activePath()).toBe('letter.vm/cases/A-Case2');
    expect(panel.querySelector('[data-case]')!.textContent).toContain('A-Case2');
    const name = field('Bo')!;
    name.value = 'Cleo';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    name.dispatchEvent(new Event('change', { bubbles: true }));
    await flush(360);
    expect(page.previewHtml()).toContain('Cleo');
    // Again: back to the code.
    caseData.click();
    await flush(10);
    expect(page.pane()).toBe('doc');
    expect($('[data-case-view]').hidden).toBe(true);
    expect(($('.mhw-fallback-input') as HTMLTextAreaElement).value).toBe(MOCK_TEMPLATE);
  });

  test('test data started by hand: a first case with a value for everything, kept as an XML file', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('letter.vm', '<p>Hi $firstName#if($isGold), gold#end</p>')]);
    await flush(10);
    $('[data-case-label]').click();
    await flush(10);
    const panel = $('[data-case-view] [data-test-data]');
    const press = (label: RegExp) => Array.from(panel.querySelectorAll('button')).find((b) => label.test(`${b.textContent} ${b.getAttribute('aria-label') || ''}`))!.click();
    press(/Start by hand/);
    await flush(360);
    expect(page.treePaths()).toContain('letter.vm/test-data.xml');
    expect($('[data-case-n]').textContent).toBe('1/1');
    press(/New case/);
    await flush(360);
    expect($('[data-case-name]').textContent).toBe('Case 2');
    expect($('[data-case-n]').textContent).toBe('2/2');
  });

  test('a case exports as a .eml: that case’s values, its title as the subject, HTML and plain text', async () => {
    const blobs: Blob[] = [];
    (URL as any).createObjectURL = vi.fn((b: Blob) => (blobs.push(b), 'blob:test/eml'));
    (URL as any).revokeObjectURL = vi.fn();
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('letter.vm', MOCK_TEMPLATE.replace('<body>', '<head><title>Hi $firstName</title></head><body>'))]);
    await flush(10);
    await page.loadData(file('job.xml', MOCK_XML, 'application/xml'));
    await flush(10);
    $('[data-next-case]').click();
    $('[data-case-data]').click();
    await flush(10);
    const exportBtn = $$('[data-case-view] button').find((b) => b.textContent!.trim() === '.eml') as HTMLButtonElement;
    exportBtn.click();
    for (let i = 0; i < 6; i++) await flush(5);
    expect(blobs).toHaveLength(1);
    const eml = await blobs[0].text();
    expect(eml).toContain('Subject: Hi Bo');
    expect(eml).toContain('multipart/alternative');
    const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\r\n/g, '')), (ch) => ch.charCodeAt(0)));
    const parts = Array.from(eml.matchAll(/base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)/g)).map((m) => decode(m[1]));
    expect(parts.some((t) => t.includes('Hello Bo,') && t.includes('<p>'))).toBe(true);
    expect(parts.some((t) => t.includes('Hello Bo,') && !t.includes('<p>'))).toBe(true);
    expect(message()).toBe('Exported letter-A-Case2.eml');
  });

  test('image library: cid images take their pictures; a message carries them under the template’s cid', async () => {
    (URL as any).createObjectURL = vi.fn((b: Blob) => `blob:test/${(b as File).name}`);
    (URL as any).revokeObjectURL = vi.fn();
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('nest.html', '<title>T</title><p><img src="cid:logo" width="40" height="20"><img src="cid:Banner" width="60" height="20"><img src="img/pie.png"></p>')]);
    await flush(10);
    // An email with cid: images: the library shows (empty) so it can say what's missing.
    expect(page.treePaths()).toEqual(['nest.html', 'Image library/']);
    const pic = (name: string) => new File([`PNG:${name}`], name, { type: 'image/png' });
    await page.addImages([pic('LOGO.png'), pic('banner.png'), pic('pie.png'), file('notes.txt', 'x', 'text/plain')]);
    await flush(10);
    expect(page.treePaths()).toEqual(['nest.html', 'Image library/', 'Image library/banner.png', 'Image library/LOGO.png', 'Image library/pie.png']);
    const msg = await page.message();
    expect(msg.html).toContain('src="cid:logo"');
    expect(msg.html).toContain('src="cid:Banner"');
    expect(msg.html).toContain('src="cid:pie.png"');
    const byCid = new Map(msg.inline.map((p) => [p.cid, p]));
    expect(byCid.get('logo')).toMatchObject({ filename: 'LOGO.png', contentType: 'image/png', data: btoa('PNG:LOGO.png') });
    expect(byCid.get('Banner')?.data).toBe(btoa('PNG:banner.png'));
    expect(byCid.get('pie.png')?.filename).toBe('pie.png');
    expect(message()).toBe('3 images in the image library');
  });

  test('XML can be pasted: into an empty XML file in the editor, or ⌘V outside the code', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('letter.vm', MOCK_TEMPLATE)]);
    await flush(10);
    page.pasteData('<job><letter>');
    expect(message()).toMatch(/Not valid XML/);
    expect(page.treePaths()).toEqual(['letter.vm']);
    // + → Paste test data: an empty XML file opens in the editor, ready for ⌘V.
    $('[data-add]').click();
    const item = $$('.mjws-menu-item').find((b) => b.textContent!.includes('Paste test data'))!;
    item.click();
    await flush(10);
    expect(page.pane()).toBe('xml');
    expect(page.treePaths()).toContain('letter.vm/test-data.xml');
    const ta = $('.mhw-fallback-input') as HTMLTextAreaElement;
    expect(ta.value).toBe('');
    ta.value = MOCK_XML;
    ta.dispatchEvent(new Event('input'));
    await flush(360);
    // Named from its type once it reads as XML.
    expect(page.treePaths()).toContain('letter.vm/A.xml');
    expect(page.activePath()).toBe('letter.vm/A.xml');
    expect(page.previewHtml()).toContain('Hello Ana,');
    expect(stored()[0].prelude).toContain('#set($fundVal50per');
    // ⌘V on the page (not in the code): replaces the data, derived values stay.
    const prelude = stored()[0].prelude;
    const ev = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(ev, 'clipboardData', { value: { getData: () => MOCK_XML.replace(/Ana/, 'Cy') } });
    document.body.dispatchEvent(ev);
    await flush(10);
    expect(ev.defaultPrevented).toBe(true);
    expect(page.previewHtml()).toContain('Hello Cy,');
    expect(stored()[0].prelude).toBe(prelude);
  });

  test('test data belongs to its email and is kept for next time', async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([file('letter.vm', MOCK_TEMPLATE)]);
    await flush(10);
    page.pasteData(MOCK_XML);
    await flush(10);
    page.close();
    page = openStudio(editor);
    await flush(30);
    expect(page.treePaths()).toContain('letter.vm/A.xml');
    expect(page.previewHtml()).toContain('Hello Ana,');
  });

  describe('real Classic Outlook: the Windows worker', () => {
    const WORKER = 'http://127.0.0.1:24818';
    const row = (n: string) => $$('[data-client]').find((r) => r.textContent!.trim() === n)!;
    const workerCalls = () => fetchMock.mock.calls.filter((c: any[]) => String(c[0]).startsWith(WORKER));
    const posts = () => workerCalls().filter((c: any[]) => c[1]?.method === 'POST');
    const lineText = () => $('[data-worker]').textContent!.trim();
    const shown = (sel: string) => document.querySelector(`.mhw-slot:not([hidden]) ${sel}`) as HTMLElement | null;
    const settle = async () => {
      for (let i = 0; i < 8; i++) await flush(2);
    };
    let online = true;

    beforeEach(() => {
      online = true;
      (URL as any).createObjectURL = vi.fn(() => 'blob:test/render');
      (URL as any).revokeObjectURL = vi.fn();
      const base = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (url: string, init?: any) => {
        const u = String(url);
        if (u.startsWith(WORKER)) {
          if (!online) throw new TypeError('Failed to fetch');
          if (u.endsWith('/status')) return { ok: true, json: async () => ({ ok: true, app: 'mahmail-worker', version: '1.0', engines: { word: true, outlook: true }, slots: { word: 4, outlook: 1 } }) };
          const headers: Record<string, string> = { 'X-Outlook-Mode': 'word', 'X-Outlook-Ms': '1200' };
          return { ok: true, blob: async () => new Blob(['png']), headers: { get: (h: string) => headers[h] || null } };
        }
        return base(url, init);
      });
    });

    test('no Wine entry; nobody is asked until a real client is picked; then it renders, once', async () => {
      page = openStudio(editor);
      await flush();
      await page.addFiles([file('a.html', '<title>Spring sale</title><p>Hi</p>')]);
      await settle();
      expect(lineText()).toBe('Windows · Not checked');
      expect($$('[data-worker]')).toHaveLength(1);
      expect($$('[data-client]').some((n) => /Wine/.test(n.textContent || ''))).toBe(false);
      expect(workerCalls()).toHaveLength(0);
      row('Classic (Windows · Word)').click();
      await settle();
      expect(posts()[0][0]).toBe(`${WORKER}/render`);
      expect(JSON.parse(posts()[0][1].body)).toMatchObject({ mode: 'word', width: 820 });
      expect(shown('img.mjcp-img')!.getAttribute('src')).toBe('blob:test/render');
      expect($('[data-summary]').textContent).toBe('Real Word · 1.2 s');
      expect(lineText()).toBe('Windows · Running · Word + Outlook');
      // Coming back to it shows the same render.
      row('Classic (emulated)').click();
      await settle();
      row('Classic (Windows · Word)').click();
      await settle();
      expect(posts()).toHaveLength(1);
    });

    test('Re-render with test data: this case now, then every other case in the background, skipping the cache', async () => {
      page = openStudio(editor);
      await flush();
      await page.addFiles([file('letter.vm', MOCK_TEMPLATE)]);
      await flush(10);
      await page.loadData(file('job.xml', MOCK_XML, 'application/xml'));
      await settle();
      row('Classic (Windows · Word)').click();
      await settle();
      const sent = () => posts().map((c: any[]) => JSON.parse(c[1].body)).map((b: any) => `${/Hello (\w+)/.exec(b.html)?.[1]}:${b.fresh}`);
      expect(sent()).toEqual(['Ana:false']);
      // Ahead, in the background: the next case.
      await flush(1500);
      expect(sent()).toEqual(['Ana:false', 'Bo:false']);
      $('[data-clients-card] button[aria-label^="Render again"]').click();
      await settle();
      expect(sent().slice(2)).toEqual(['Ana:true']);
      expect(message()).toContain('the other 1 case in the background');
      await flush(1500);
      expect(sent().slice(2)).toEqual(['Ana:true', 'Bo:true']);
      expect(message()).toBe('1 other case rendered again');
      // Done: going to it shows that render (no other request).
      $('[data-next-case]').click();
      await settle();
      expect(posts()).toHaveLength(4);
    }, 10000);

    test('worker not running: says so, offers the emulator; Check renders once it is back', async () => {
      online = false;
      page = openStudio(editor);
      await flush();
      await page.addFiles([file('a.html', '<p>Hi</p>')]);
      await settle();
      row('Classic (Windows · Outlook)').click();
      await settle();
      expect(shown('.mjcp-notice')!.textContent).toContain('isn’t running');
      expect(lineText()).toBe('Windows · Not running');
      online = true;
      $('[data-worker] button[aria-label^="Check"]').click();
      await settle();
      expect(lineText()).toBe('Windows · Running · Word + Outlook');
      expect(shown('img.mjcp-img')).toBeTruthy();
      expect(shown('.mjcp-notice')).toBeNull();
    });
  });
});
