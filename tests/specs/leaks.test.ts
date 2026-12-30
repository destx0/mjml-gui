/** What is taken away with what made it, and what isn't read again for nothing. */
import grapesjs, { Editor } from 'grapesjs';
import { flushSync } from 'svelte';
import mahmail from '../../src';
import { CLIENT_VARIANTS } from '../../src/clientPreview/clients';
import { resetEmulators, setEmulatorsHidden } from '../../src/clientPreview/emulators';
import Clients from '../../src/clientPreview/view/Clients.svelte';
import { attachClassLinks } from '../../src/codeEditor/classLinks';
import * as cssClasses from '../../src/codeEditor/cssClasses';
import { createCodePane } from '../../src/codeEditor/codePane';
import * as htmlLanguage from '../../src/codeEditor/htmlLanguage';
import { createSections } from '../../src/codeEditor/sections';
import { loadMahSource } from '../../src/mah/editor';
import { mountComponent } from '../../src/ui/kit/mount';

const monaco = vi.hoisted(() => ({ current: undefined as any }));
vi.mock('../../src/codeEditor/monacoLoader', () => ({ loadMonaco: async () => monaco.current, whenMonaco: () => undefined }));

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));

/** As much of Monaco as the code pane asks for, counting what is made and disposed. */
function fakeMonaco() {
  const models: any[] = [];
  const actions = new Set<string>();
  const commands: number[] = [];
  let n = 0;
  const sub = () => ({ dispose() {} });
  const model = (value: string, language: string) => {
    const m: any = { disposed: false, value, language, getValue: () => m.value, setValue: (v: string) => (m.value = v), getLanguageId: () => m.language, getLineCount: () => 1, getVersionId: () => 1, getPositionAt: () => ({ lineNumber: 1, column: 1 }), getOffsetAt: () => 0, dispose: () => (m.disposed = true), isDisposed: () => m.disposed };
    models.push(m);
    return m;
  };
  const editor = (_host: unknown, o: any) => {
    const gone: (() => void)[] = [];
    const known: Record<string, unknown> = {
      getModel: () => o.model, setModel: (m: unknown) => (o.model = m), getValue: () => o.model.value, deltaDecorations: () => [], getPosition: () => null, saveViewState: () => null,
      addAction: ({ id }: { id: string }) => {
        const key = `${id}#${n++}`;
        actions.add(key);
        return { dispose: () => actions.delete(key) };
      },
      addCommand: () => commands.push(1),
      onDidDispose: (fn: () => void) => (gone.push(fn), sub()),
      dispose: () => gone.forEach((fn) => fn()),
    };
    // The rest does nothing.
    return new Proxy(known, { get: (t, k) => (k in t ? t[k as string] : typeof k === 'string' && k !== 'then' ? sub : undefined) });
  };
  const anything: any = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? k.length : undefined) });
  const api = {
    KeyMod: anything, KeyCode: anything, Range: class {},
    editor: { createModel: model, create: editor, defineTheme: () => {}, setTheme: () => {}, setModelLanguage: (m: any, l: string) => (m.language = l), EditorOption: anything, OverviewRulerLane: anything, TrackedRangeStickiness: anything },
    languages: new Proxy({}, { get: (_, k) => (k === 'getLanguages' ? () => [] : /^(register|set)/.test(String(k)) ? sub : k === 'then' ? undefined : anything) }),
  };
  return { api, models, actions, commands };
}

describe('the code pane', () => {
  beforeEach(() => void vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('a browser'));
  afterEach(() => vi.restoreAllMocks());

  test('its models and keys go with it, the one shown without a file too', async () => {
    const m = fakeMonaco();
    monaco.current = m.api;
    const pane = createCodePane({ onChange: () => {}, onSave: () => {}, onFormat: () => {}, onPinToggle: () => {} } as any);
    await wait();
    expect(m.models).toHaveLength(2);
    expect(m.actions.size).toBeGreaterThan(2);
    // Nothing that can't be taken back.
    expect(m.commands).toEqual([]);
    // A file, and none again: the model without a file is used again.
    pane.setFile('a.html', '<p>a</p>', '');
    pane.setFile(null, '', '');
    expect(m.models).toHaveLength(3);
    pane.dispose();
    expect(m.models.filter((x) => !x.disposed)).toEqual([]);
    expect([...m.actions]).toEqual([]);
  });
});

describe('the clients’ list', () => {
  afterEach(() => resetEmulators());
  test('follows Settings until it is taken away', () => {
    const host = document.createElement('div');
    const pick = vi.fn();
    const list = mountComponent(Clients, { current: null, onpick: pick }, host);
    const aol = () => host.querySelector('[data-group="AOL"]');
    const hide = (on: boolean) => {
      setEmulatorsHidden(CLIENT_VARIANTS, CLIENT_VARIANTS.filter((v) => v.group === 'AOL').map((v) => v.id), on);
      flushSync();
    };
    expect(aol()).toBeTruthy();
    hide(true);
    expect(aol()).toBeNull();
    list.destroy();
    expect(host.innerHTML.replace(/<!---->/g, '')).toBe('');
    hide(false);
    expect(aol()).toBeNull();
  });
});

describe('the toolbar of the selected block', () => {
  let editor: Editor;
  beforeEach(() => new Promise<void>((done) => {
    localStorage.clear();
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));
  afterEach(() => editor.destroy());

  test('the buttons shown before are gone, and listen to nothing', async () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: '<body>\n<box>\n<p>1</p>\n<p>2</p>\n</box>\n</body>', files: {} });
    await wait();
    const { default: ToolbarView } = await import('../../libs/grapesjs-core/src/dom_components/view/ToolbarView');
    const { default: Toolbar } = await import('../../libs/grapesjs-core/src/dom_components/model/Toolbar');
    const collection = new (Toolbar as any)([{ command: 'tlb-move' }, { command: 'tlb-delete' }]);
    const view: any = new (ToolbarView as any)({ collection, em: editor.getModel() });
    view.render();
    const first = [...view.items];
    expect(first).toHaveLength(2);
    const stopped = first.map((item: any) => vi.spyOn(item, 'remove'));
    for (let i = 0; i < 5; i++) collection.reset([{ command: 'tlb-move' }]);
    expect(view.items).toHaveLength(1);
    expect(view.el.children).toHaveLength(1);
    stopped.forEach((s) => expect(s).toHaveBeenCalledTimes(1));
    view.clearItems();
    expect(view.items).toEqual([]);
  });
});

describe('links from a class to its rule', () => {
  test('the file is read once until it changes', () => {
    const read = vi.spyOn(cssClasses, 'cssIndex');
    let version = 1;
    let text = '<p class="note">x</p>';
    const model = { getValue: () => text, getVersionId: () => version, getOffsetAt: (p: { column: number }) => p.column - 1, getPositionAt: (o: number) => ({ lineNumber: 1, column: o + 1 }) };
    const on: Record<string, (e: any) => void> = {};
    const listen = (name: string) => (fn: (e: any) => void) => ((on[name] = fn), { dispose() {} });
    const set = vi.fn();
    const ed: any = new Proxy(
      { getModel: () => model, getPosition: () => ({ column: 12 }), deltaDecorations: (_: unknown, next: unknown[]) => next.map(String), createContextKey: () => ({ set, reset() {} }), addAction: () => ({ dispose() {} }) } as Record<string, unknown>,
      { get: (t, k: string) => t[k] ?? (k.startsWith('on') ? listen(k) : () => undefined) },
    );
    class Range {}
    const off = attachClassLinks({ languages: { registerHoverProvider: () => ({ dispose() {} }) }, Range, KeyMod: {}, KeyCode: {}, editor: { MouseTargetType: {} } }, ed, { files: () => ({ 'styles/a.scss': '.note { color: red; }' }), open: () => {} });
    const ask = () => Object.entries(on).filter(([k]) => /CursorPosition|MouseMove/.test(k)).forEach(([, fn]) => fn({ position: { column: 12 }, target: { position: { column: 12 } }, event: { ctrlKey: true } }));
    ask();
    const once = read.mock.calls.length;
    expect(once).toBe(1);
    for (let i = 0; i < 10; i++) ask();
    expect(read).toHaveBeenCalledTimes(1);
    version++;
    text = '<p class="other">x</p>';
    ask();
    ask();
    expect(read).toHaveBeenCalledTimes(2);
    off();
    read.mockRestore();
  });
});

describe('the outline of the code', () => {
  test('is read once a moment after typing, never for a scroll', async () => {
    const read = vi.spyOn(htmlLanguage, 'outlineOf');
    let text = '<table class="hero">\n<tr><td><h1>Hi</h1></td></tr>\n</table>\n';
    const code: any = new Proxy({ getInputValue: () => text, getTopLine: () => 2, lineOfOffset: () => 1, offsetOfLine: () => 0 } as Record<string, unknown>, { get: (t, k: string) => t[k] ?? (() => undefined) });
    const sections = createSections({ code: () => code, active: () => true, shown: () => false, say: () => {} });
    sections.mountSticky(document.createElement('div'), () => true);
    sections.scrolled();
    await wait(40);
    const start = read.mock.calls.length;
    for (let i = 0; i < 10; i++) {
      sections.scrolled();
      await wait(2);
    }
    await wait(40);
    expect(read).toHaveBeenCalledTimes(start);
    for (let i = 0; i < 8; i++) {
      text += '<p>x</p>\n';
      sections.refreshSoon();
      sections.scrolled();
      await wait(10);
    }
    expect(read).toHaveBeenCalledTimes(start);
    await wait(220);
    expect(read).toHaveBeenCalledTimes(start + 1);
    expect(read).toHaveBeenLastCalledWith(text);
    sections.dispose();
    read.mockRestore();
  });
});
