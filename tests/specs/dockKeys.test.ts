/** The code view: its editors' own keys, what opening it shows, and what waits for a moment with nothing to do. */
import type { Editor } from 'grapesjs';
import { type CodeDockDeps, createCodeDock } from '../../src/codeEditor/dock';
import { deliverySection } from '../../src/compat/deliveryPanel';
import * as compatUi from '../../src/compat/ui';
import { whenIdle } from '../../src/core/idle';
import { formatMah } from '../../src/mah/format';

const VALID = '<body>\n  <p>Hello</p>\n</body>\n';
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const S = 2048 | 49;
const TICK = 2048 | 91;
const FORMAT = 1024 | 512 | 36;

/**
 * Monaco's keys as it has them: an action's work in its editor, until it is
 * disposed; a command's (`addCommand`) are one list for the page, the last one
 * made wins in every editor, for good.
 */
function fakeMonaco() {
  const actions: { ed: any; keys: number[]; run: () => void }[] = [];
  const commands: { key: number; run: () => void }[] = [];
  const editors: any[] = [];
  const sub = () => ({ dispose() {} });
  const create = (_host: HTMLElement, o: any) => {
    let value = String(o.value ?? '');
    const gone: (() => void)[] = [];
    const changed: ((e: any) => void)[] = [];
    const model: any = { getValue: () => value, getLanguageId: () => o.language, getLineCount: () => 1, getVersionId: () => 1, getValueLength: () => value.length, getPositionAt: () => ({ lineNumber: 1, column: 1 }), getOffsetAt: () => 0, isDisposed: () => false, uri: { toString: () => String(editors.length) } };
    const known: Record<string, unknown> = {
      language: o.language,
      getModel: () => model,
      getValue: () => value,
      setValue: (v: string) => ((value = v), changed.forEach((fn) => fn({ isFlush: true }))),
      deltaDecorations: () => [],
      getPosition: () => null,
      saveViewState: () => null,
      getVisibleRanges: () => [],
      addAction: (a: any) => {
        const entry = { ed, keys: a.keybindings || [], run: a.run };
        actions.push(entry);
        return { dispose: () => void actions.splice(actions.indexOf(entry), 1) };
      },
      addCommand: (key: number, run: () => void) => commands.push({ key, run }),
      onDidChangeModelContent: (fn: (e: any) => void) => (changed.push(fn), sub()),
      onDidDispose: (fn: () => void) => (gone.push(fn), sub()),
      dispose: () => gone.splice(0).forEach((fn) => fn()),
    };
    const ed: any = new Proxy(known, { get: (t, k) => (k in t ? t[k as string] : typeof k === 'string' && k !== 'then' ? sub : undefined) });
    editors.push(ed);
    return ed;
  };
  const anything: any = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? k.length : undefined) });
  const api = {
    KeyMod: { CtrlCmd: 2048, Shift: 1024, Alt: 512, WinCtrl: 256 },
    KeyCode: new Proxy({ KeyS: 49, KeyF: 36, Backquote: 91 } as Record<string, number>, { get: (t, k: string) => t[k] ?? 0 }),
    Range: class {},
    MarkerSeverity: { Error: 8, Warning: 4, Info: 2 },
    editor: { create, defineTheme() {}, setTheme() {}, setModelLanguage() {}, setModelMarkers() {}, getModelMarkers: () => [], registerCommand: sub, onDidChangeMarkers: sub, EditorOption: anything, OverviewRulerLane: anything, TrackedRangeStickiness: anything, MouseTargetType: anything },
    languages: new Proxy({}, { get: (_, k) => (k === 'getLanguages' ? () => [] : /^(register|set)/.test(String(k)) ? sub : k === 'then' ? undefined : anything) }),
  };
  const press = (ed: any, key: number) => {
    const hit = commands.filter((c) => c.key === key).pop() ?? actions.filter((a) => a.ed === ed && a.keys.includes(key)).pop();
    hit?.run();
    return !!hit;
  };
  return { api, actions, commands, editors, press, of: (language: string) => editors.find((e) => e.language === language) };
}

function setup(over: Partial<CodeDockDeps> = {}) {
  const mount = document.createElement('div');
  document.body.append(mount);
  const m = fakeMonaco();
  const writeSource = vi.fn();
  const onCloseRequest = vi.fn();
  const editor = { getContainer: () => mount, trigger() {}, runCommand() {} } as unknown as Editor;
  const dock = createCodeDock(editor, {}, { loadMonaco: async () => m.api, readSource: () => VALID, compile: () => ({ html: '<html></html>', errors: [] }), format: formatMah, writeSource, onCloseRequest, mountTo: () => mount, ...over });
  return { dock, m, writeSource, onCloseRequest, mount };
}
const sheet = () => ({ path: 'styles/a.scss', scope: 'project' as const, content: '.a { color: red; }', validate: async () => [], save: vi.fn(async () => true) });
const until = async (done: () => unknown) => {
  for (let i = 0; i < 200 && !done(); i++) await wait(10);
};

afterEach(() => void (document.body.innerHTML = ''));

describe('keys of the code view’s editors', () => {
  test('Ctrl+S applies the code, also after a stylesheet was opened, and saves that in its own editor', async () => {
    const { dock, m, writeSource, onCloseRequest } = setup();
    dock.open();
    await until(() => m.of('mah'));
    await wait();
    const code = m.of('mah');
    const edit = () => code.setValue(VALID.replace('Hello', `Hello ${Math.random()}`));
    edit();
    expect(m.press(code, S)).toBe(true);
    await wait();
    expect(writeSource).toHaveBeenCalledTimes(1);

    const target = sheet();
    dock.openStylesheet(target as any);
    await until(() => m.of('scss'));
    const style = m.of('scss');
    style.setValue('.a { color: blue; }');
    m.press(style, S);
    await wait();
    expect(target.save).toHaveBeenCalledTimes(1);
    expect(writeSource).toHaveBeenCalledTimes(1);

    // P0-2: this went to the stylesheet's.
    dock.showTab('source');
    edit();
    m.press(code, S);
    await wait();
    expect(writeSource).toHaveBeenCalledTimes(2);
    expect(target.save).toHaveBeenCalledTimes(1);

    // Another page's editor (Studio) has its own: none of these are its.
    expect(m.press({}, S)).toBe(false);
    expect(m.commands).toEqual([]);

    [code, style, m.of('html')].forEach((ed) => expect(m.press(ed, TICK)).toBe(true));
    expect(onCloseRequest).toHaveBeenCalledTimes(3);
    expect([m.press(code, FORMAT), m.press(style, FORMAT)]).toEqual([true, true]);
    dock.destroy();
  });

  test('they go with the dock', async () => {
    const { dock, m } = setup();
    dock.open();
    dock.openStylesheet(sheet() as any);
    await until(() => m.of('scss'));
    await wait();
    expect(m.actions.length).toBeGreaterThan(6);
    dock.destroy();
    expect(m.actions).toEqual([]);
  });
});

describe('what is on screen', () => {
  const view = (id: string) => ({ id, label: id, icon: '', el: document.createElement('div'), onShow: vi.fn() });

  test('Files reads its files when the code opens, not while that is closed', () => {
    const { dock } = setup({ loadMonaco: () => new Promise(() => {}) });
    const [files, search] = [view('files'), view('search')];
    dock.mountViews([files, search]);
    dock.setView('files');
    expect(files.onShow).not.toHaveBeenCalled();
    dock.open();
    expect(files.onShow).toHaveBeenCalledTimes(1);
    // Asked again: it is there already.
    dock.setView('files');
    expect(files.onShow).toHaveBeenCalledTimes(1);
    dock.setView('search');
    expect(search.onShow).toHaveBeenCalledTimes(1);
    dock.close();
    dock.open();
    expect([files.onShow.mock.calls.length, search.onShow.mock.calls.length]).toEqual([1, 2]);
    dock.destroy();
  });

  test('typing doesn’t count the email’s compatibility again; another tab does', () => {
    const count = vi.spyOn(compatUi, 'issueCounts');
    const emailIssues = vi.fn(() => []);
    const { dock } = setup({ loadMonaco: () => new Promise(() => {}), emailIssues });
    dock.open();
    const before = emailIssues.mock.calls.length;
    const area = dock.el.querySelector('textarea')!;
    for (let i = 0; i < 20; i++) {
      area.value += ' ';
      area.dispatchEvent(new Event('input'));
    }
    expect(emailIssues).toHaveBeenCalledTimes(before);
    dock.showTab('html');
    expect(emailIssues).toHaveBeenCalledTimes(before + 1);
    dock.paintCompat();
    expect(emailIssues).toHaveBeenCalledTimes(before + 2);
    count.mockRestore();
    dock.destroy();
  });
});

describe('when there is time', () => {
  let due: (() => void)[] = [];
  beforeEach(() => {
    due = [];
    vi.stubGlobal('requestIdleCallback', (fn: () => void) => due.push(fn));
    vi.stubGlobal('cancelIdleCallback', (id: number) => (due[id - 1] = () => undefined));
  });
  afterEach(() => vi.unstubAllGlobals());

  test('called off, it doesn’t run', () => {
    const run = vi.fn();
    whenIdle(run)();
    due.forEach((fn) => fn());
    expect(run).not.toHaveBeenCalled();
  });

  test('Delivery compiles nothing before that, nor for a panel drawn again since', async () => {
    const run = vi.fn(() => ({ html: '' }));
    const editor = { Commands: { run } } as unknown as Editor;
    const [old, now] = [deliverySection(editor), deliverySection(editor)];
    document.body.append(now);
    await wait(5);
    expect(run).not.toHaveBeenCalled();
    due.forEach((fn) => fn());
    await wait(5);
    expect(run).toHaveBeenCalledTimes(1);
    expect(old.hidden).toBe(true);
  });
});
