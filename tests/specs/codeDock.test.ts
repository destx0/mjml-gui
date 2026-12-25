import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdCodeDock } from '../../src/codeEditor/toggleCodeDock';
import { mountDeviceBar } from '../../src/deviceBar';
import { getLayout } from '../../src/ui/layout';
import { createCodeDock, CodeDockDeps, readStoredWidth } from '../../src/codeEditor/dock';
import { registerMahLanguage, setCompletionContext } from '../../src/codeEditor/mahLanguage';
import { formatMah } from '../../src/mah/format';
import type { Mock } from 'vitest';

const VALID = '<body>\n  <p>Hello</p>\n</body>\n';
const COMPILED_HTML = `<html><body>Hello</body></html>`;

function stubEditor(mount: HTMLElement) {
  return { getContainer: () => mount } as unknown as Editor;
}

function stubDeps(overrides: Partial<CodeDockDeps> = {}): CodeDockDeps & { writeSource: Mock } {
  const writeSource = vi.fn();
  return {
    loadMonaco: () => new Promise(() => {}), // never resolves -> fallback textareas
    readSource: () => VALID,
    compile: () => ({ html: COMPILED_HTML, errors: [] }),
    format: formatMah,
    ...overrides,
    writeSource: (overrides.writeSource ?? writeSource) as Mock,
  };
}

describe('codeDock command wiring', () => {
  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

  afterEach(() => {
    editor.destroy();
  });

  test('registers the code view command', () => {
    expect(editor.Commands.get(cmdCodeDock)).toBeTruthy();
  });

  test('keeps the top commands panel clean (code view lives in the left Code tab)', () => {
    const cmdBtns = editor.Panels.getPanel('commands')?.get('buttons');
    expect(cmdBtns?.length).toBe(0);
    expect(editor.Panels.getButton('commands', cmdCodeDock)).toBeFalsy();
    expect(editor.Panels.getButton('options', cmdCodeDock)).toBeFalsy();
  });

  test('mounts viewport controls as a floating dock inside the canvas (not in the top bar)', () => {
    expect(editor.Panels.getPanel('devices-c')).toBeFalsy();
    const bar = mountDeviceBar(editor, {} as any);
    expect(bar).toBeTruthy();
    const dock = editor.Canvas.getElement().querySelector('.mjd-dock');
    expect(dock).toBeTruthy();
    expect(dock?.querySelector('.mjd')).toBeTruthy();
    bar?.destroy();
    expect(editor.Canvas.getElement().querySelector('.mjd-dock')).toBeFalsy();
  });

  test('dock command activates and deactivates cleanly', () => {
    editor.runCommand(cmdCodeDock);
    expect(editor.Commands.isActive(cmdCodeDock)).toBe(true);
    editor.stopCommand(cmdCodeDock);
    expect(editor.Commands.isActive(cmdCodeDock)).toBe(false);
  });

  test('dock reports its width to the shared layout, never restyles the host page', () => {
    editor.runCommand(cmdCodeDock);
    const layout = getLayout(editor);
    expect(layout.getDockWidth()).toBeGreaterThan(0);
    editor.stopCommand(cmdCodeDock);
    expect(layout.getDockWidth()).toBe(0);
    expect(document.body.style.display).toBe('');
  });
});

describe('createCodeDock (fallback textareas, no Monaco)', () => {
  let mount: HTMLElement;

  beforeEach(() => {
    mount = document.createElement('div');
    document.body.appendChild(mount);
  });

  afterEach(() => {
    mount.remove();
  });

  test('refresh fills formatted source + HTML and starts clean', () => {
    const deps = stubDeps();
    const dock = createCodeDock(stubEditor(mount), {}, { ...deps, mountTo: () => mount });
    dock.open();
    expect(dock.isOpen()).toBe(true);
    expect(dock.getSource()).toBe(formatMah(VALID));
    expect(dock.isDirty()).toBe(false);
    dock.destroy();
  });

  test('editing marks dirty, valid apply writes to canvas', async () => {
    const deps = stubDeps();
    const dock = createCodeDock(stubEditor(mount), {}, { ...deps, mountTo: () => mount });
    dock.open();
    dock.setSource(`${VALID} `);
    expect(dock.isDirty()).toBe(true);
    const result = await dock.apply();
    expect(result).toEqual({ applied: true, errors: [] });
    expect(deps.writeSource).toHaveBeenCalledTimes(1);
    expect(dock.isDirty()).toBe(false);
    dock.destroy();
  });

  test('invalid source blocks apply and shows banner', async () => {
    const errors = [{ message: '<foo> is not allowed', line: 2 }];
    const deps = stubDeps({ compile: () => ({ html: '', errors }) });
    const dock = createCodeDock(stubEditor(mount), {}, { ...deps, mountTo: () => mount });
    dock.open();
    const result = await dock.apply();
    expect(result.applied).toBe(false);
    expect(result.errors).toBe(errors);
    expect(deps.writeSource).not.toHaveBeenCalled();
    expect(dock.el.textContent).toContain('Apply blocked');
    dock.destroy();
  });

  test('toggle opens and closes', () => {
    const dock = createCodeDock(stubEditor(mount), {}, { ...stubDeps(), mountTo: () => mount });
    expect(dock.toggle()).toBe(true);
    expect(dock.toggle()).toBe(false);
    dock.destroy();
  });

  test('uses native GrapesJS chrome (themed panel classes, gjs primary button)', () => {
    const dock = createCodeDock(stubEditor(mount), {}, { ...stubDeps(), mountTo: () => mount });
    // Same background class as the GrapesJS top bar (themed via gjs-one-bg).
    expect(dock.el.querySelectorAll('.gjs-one-bg').length).toBeGreaterThanOrEqual(2);
    expect(dock.el.classList.contains('gjs-two-color')).toBe(true);
    // Apply is the one primary action; the rest are compact icon buttons with tooltips.
    expect(dock.el.querySelector('.mjml-dock-apply.gjs-btn-prim')).toBeTruthy();
    const icons = Array.from(dock.el.querySelectorAll('.mjml-dock-icon')) as HTMLElement[];
    expect(icons.length).toBeGreaterThanOrEqual(5);
    icons.forEach((b) => expect(b.title).toBeTruthy());
    dock.destroy();
  });

  test('Apply is disabled until the code differs from the canvas', () => {
    const dock = createCodeDock(stubEditor(mount), {}, { ...stubDeps(), mountTo: () => mount });
    dock.open();
    const apply = dock.el.querySelector('.mjml-dock-apply') as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    dock.setSource(`${VALID} `);
    expect(apply.disabled).toBe(false);
    dock.destroy();
  });

  test('mounts on the left by default, right on request', () => {
    const left = createCodeDock(stubEditor(mount), {}, { ...stubDeps(), mountTo: () => mount });
    expect(mount.firstChild).toBe(left.el);
    left.destroy();

    const right = createCodeDock(stubEditor(mount), { side: 'right' }, { ...stubDeps(), mountTo: () => mount });
    expect(mount.lastChild).toBe(right.el);
    expect(right.el.classList.contains('mjml-code-dock--right')).toBe(true);
    right.destroy();
  });

  test('opens project and shared library stylesheets in stylesheet mode with override banner & save', async () => {
    const dock = createCodeDock(stubEditor(mount), {}, { ...stubDeps(), mountTo: () => mount });
    const save = vi.fn(async () => true);
    const onOverride = vi.fn(async () => {});
    dock.openStylesheet({
      path: 'styles/global.scss',
      scope: 'library',
      content: '$brand: #111;\n',
      validate: async () => [],
      save,
      onOverrideInProject: onOverride,
    });
    expect(dock.isOpen()).toBe(true);
    expect(dock.getOpenStylesheet()).toEqual({ path: 'styles/global.scss', scope: 'library' });
    expect(dock.el.textContent).toContain('Shared library style system');
    const overrideBtn = dock.el.querySelector('.mjml-dock-banner-btn') as HTMLButtonElement;
    expect(overrideBtn.hidden).toBe(false);
    overrideBtn.click();
    expect(onOverride).toHaveBeenCalledTimes(1);

    const styleArea = dock.el.querySelector('textarea[aria-label="styles/global.scss"]') as HTMLTextAreaElement;
    styleArea.value = '$brand: #222;\n';
    styleArea.dispatchEvent(new Event('input'));
    const saveBtn = dock.el.querySelector('.mjml-dock-apply') as HTMLButtonElement;
    expect(saveBtn.textContent).toBe('Save');
    expect(saveBtn.disabled).toBe(false);
    saveBtn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(save).toHaveBeenCalledWith('$brand: #222;\n', []);

    dock.closeStylesheet();
    expect(dock.getOpenStylesheet()).toBeNull();
    dock.destroy();
  });

  test('mounts and toggles a collapsible file explorer sidebar', () => {
    const dock = createCodeDock(stubEditor(mount), {}, { ...stubDeps(), mountTo: () => mount });
    const sidebar = document.createElement('div');
    sidebar.textContent = 'Tree';
    dock.mountSidebar(sidebar);
    dock.setSidebarOpen(true);
    expect(dock.isSidebarOpen()).toBe(true);
    expect(dock.el.querySelector('.mjml-dock-sidebar')?.contains(sidebar)).toBe(true);
    dock.setSidebarOpen(false);
    expect(dock.isSidebarOpen()).toBe(false);
    dock.destroy();
  });

  test('sidebar views: activity bar in the bottom bar, toggle, badge, source label and tabs', () => {
    global.localStorage.removeItem('mjml-code-sidebar-view');
    global.localStorage.removeItem('mjml-code-sidebar-open');
    const dock = createCodeDock(stubEditor(mount), {}, { ...stubDeps(), mountTo: () => mount });
    const files = document.createElement('div');
    const changes = document.createElement('div');
    const onChanges = vi.fn();
    dock.mountViews([
      { id: 'files', label: 'Files', icon: '<svg></svg>', el: files },
      { id: 'changes', label: 'Changes', icon: '<svg></svg>', el: changes, onShow: onChanges },
    ]);
    const status = dock.el.querySelector('.mjml-dock-status')!;
    const buttons = status.querySelectorAll<HTMLButtonElement>('.mjml-dock-act');
    expect(buttons).toHaveLength(2);
    // Opens on Files; the bottom bar spans the dock (not only the editor column).
    expect(dock.getView()).toBe('files');
    expect(status.parentElement).toBe(dock.el);
    expect(files.hidden).toBe(false);
    expect(changes.hidden).toBe(true);

    buttons[1].click();
    expect(dock.getView()).toBe('changes');
    expect(onChanges).toHaveBeenCalledTimes(1);
    expect(files.hidden).toBe(true);
    // Clicking the open view again hides the sidebar.
    buttons[1].click();
    expect(dock.getView()).toBeNull();
    expect(dock.isSidebarOpen()).toBe(false);
    expect((dock.el.querySelector('.mjml-dock-sidebar') as HTMLElement).hidden).toBe(true);
    dock.setView('changes');
    expect(onChanges).toHaveBeenCalledTimes(2);

    dock.setViewBadge('changes', 3);
    const badge = buttons[1].querySelector('.mjml-dock-act-badge') as HTMLElement;
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe('3');
    dock.setViewBadge('changes', 0);
    expect(badge.hidden).toBe(true);

    dock.setSourceLabel('Welcome.mah');
    const tabs = dock.toolbar.querySelectorAll('.mjml-dock-tab');
    expect(tabs[0].textContent).toBe('Welcome.mah');
    expect(dock.getActiveTab()).toBe('source');
    dock.showTab('html');
    expect(dock.getActiveTab()).toBe('html');
    dock.showTab('source');
    expect(dock.getActiveTab()).toBe('source');
    dock.destroy();
  });

  const pointer = (type: string, clientX: number, target: EventTarget = document) =>
    target.dispatchEvent(new MouseEvent(type, { clientX, bubbles: true, button: 0 }));

  test('drag on the grip resizes, reports to the layout and persists width', () => {
    global.localStorage.removeItem('mjml-code-dock-width');
    const onLayout = vi.fn((s: any) => s.width);
    const dock = createCodeDock(stubEditor(mount), { width: 400 }, { ...stubDeps(), mountTo: () => mount, onLayout, maxWidth: () => 900 });
    dock.open();
    expect(onLayout).toHaveBeenLastCalledWith({ open: true, width: 400, side: 'left' });
    const grip = dock.el.querySelector('.mjml-code-dock-resize') as HTMLElement;
    expect(grip).toBeTruthy();

    pointer('pointerdown', 100, grip);
    pointer('pointermove', 180);
    pointer('pointerup', 180);

    expect(dock.getWidth()).toBe(480);
    expect(dock.el.style.width).toBe('480px');
    expect(onLayout).toHaveBeenLastCalledWith({ open: true, width: 480, side: 'left' });
    expect(global.localStorage.getItem('mjml-code-dock-width')).toBe('480');
    dock.close();
    expect(onLayout).toHaveBeenLastCalledWith({ open: false, width: 0, side: 'left' });
    dock.destroy();
    global.localStorage.removeItem('mjml-code-dock-width');
  });

  test('resize clamps to the minimum and to the space the layout allows', () => {
    const dock = createCodeDock(stubEditor(mount), { width: 400 }, { ...stubDeps(), mountTo: () => mount, maxWidth: () => 600 });
    const grip = dock.el.querySelector('.mjml-code-dock-resize') as HTMLElement;

    pointer('pointerdown', 500, grip);
    pointer('pointermove', 0);
    pointer('pointerup', 0);
    expect(dock.getWidth()).toBe(280);

    pointer('pointerdown', 0, grip);
    pointer('pointermove', 2000);
    pointer('pointerup', 2000);
    expect(dock.getWidth()).toBe(600);
    dock.destroy();
    global.localStorage.removeItem('mjml-code-dock-width');
  });

  test('double-click on the grip resets to the default width', () => {
    const dock = createCodeDock(stubEditor(mount), { width: 700 }, { ...stubDeps(), mountTo: () => mount, maxWidth: () => 900 });
    const grip = dock.el.querySelector('.mjml-code-dock-resize') as HTMLElement;
    grip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(dock.getWidth()).toBe(480);
    dock.destroy();
  });

  test('close button asks the owner to stop the command (keeps the toolbar in sync)', () => {
    const onCloseRequest = vi.fn();
    const dock = createCodeDock(stubEditor(mount), {}, { ...stubDeps(), mountTo: () => mount, onCloseRequest });
    dock.open();
    (dock.el.querySelector('.mjml-dock-close') as HTMLElement).click();
    expect(onCloseRequest).toHaveBeenCalledTimes(1);
    dock.destroy();
  });

  test('canvas change reloads a clean dock', () => {
    let canvas = VALID;
    const dock = createCodeDock(stubEditor(mount), {}, { ...stubDeps({ readSource: () => canvas }), mountTo: () => mount });
    dock.open();
    canvas = VALID.replace('Hello', 'Changed');
    dock.notifyCanvasChanged();
    expect(dock.getSource()).toContain('Changed');
    expect(dock.hasConflict()).toBe(false);
    dock.destroy();
  });

  test('canvas change under unsaved code edits → conflict; apply refused until forced', async () => {
    let canvas = VALID;
    const deps = stubDeps({ readSource: () => canvas });
    const dock = createCodeDock(stubEditor(mount), {}, { ...deps, mountTo: () => mount });
    dock.open();
    dock.setSource(VALID.replace('Hello', 'From code'));
    canvas = VALID.replace('Hello', 'From canvas');
    dock.notifyCanvasChanged();
    expect(dock.hasConflict()).toBe(true);
    expect(dock.getSource()).toContain('From code'); // edits are kept
    expect(dock.el.querySelector('.mjml-dock-banner--warn.is-on')).toBeTruthy();

    expect(await dock.apply()).toEqual({ applied: false, errors: [], conflict: true });
    expect(deps.writeSource).not.toHaveBeenCalled();

    expect((await dock.apply({ force: true })).applied).toBe(true);
    expect(deps.writeSource).toHaveBeenCalledTimes(1);
    expect(dock.hasConflict()).toBe(false);
    dock.destroy();
  });

  test('own apply does not count as a canvas change', async () => {
    let canvas = VALID;
    const writeSource = vi.fn((m: string) => (canvas = m));
    const dock = createCodeDock(stubEditor(mount), {}, { ...stubDeps({ readSource: () => canvas, writeSource }), mountTo: () => mount });
    dock.open();
    dock.setSource(VALID.replace('Hello', 'Applied'));
    await dock.apply();
    dock.setSource(`${dock.getSource()}\n<!-- still typing -->`);
    dock.notifyCanvasChanged();
    expect(dock.hasConflict()).toBe(false);
    expect(dock.getSource()).toContain('still typing');
    dock.destroy();
  });

  test('Ctrl+S in the editor applies only when dirty', async () => {
    const deps = stubDeps();
    const dock = createCodeDock(stubEditor(mount), {}, { ...deps, mountTo: () => mount });
    dock.open();
    const ta = dock.el.querySelector('textarea') as HTMLTextAreaElement;
    const ctrlS = () => ta.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }));
    ctrlS();
    await Promise.resolve();
    expect(deps.writeSource).not.toHaveBeenCalled();
    dock.setSource(`${VALID} `);
    ctrlS();
    await Promise.resolve();
    expect(deps.writeSource).toHaveBeenCalledTimes(1);
    dock.destroy();
  });

  test('readStoredWidth ignores missing and invalid values', () => {
    global.localStorage.removeItem('mjml-code-dock-width');
    expect(readStoredWidth()).toBeNull();
    global.localStorage.setItem('mjml-code-dock-width', 'junk');
    expect(readStoredWidth()).toBeNull();
    global.localStorage.removeItem('mjml-code-dock-width');
  });
});

describe('registerMahLanguage', () => {
  function fakeMonaco() {
    return {
      languages: {
        getLanguages: () => [],
        register: vi.fn(),
        setLanguageConfiguration: vi.fn(),
        setMonarchTokensProvider: vi.fn(),
        registerCompletionItemProvider: vi.fn(),
        registerDocumentFormattingEditProvider: vi.fn(),
        IndentAction: { Indent: 1, IndentOutdent: 2 },
        CompletionItemKind: { Snippet: 1 },
        CompletionItemInsertTextRule: { InsertAsSnippet: 1 },
      },
    };
  }

  test('registers language, config, tokens, completions and formatter', () => {
    const monaco = fakeMonaco();
    registerMahLanguage(monaco);
    expect(monaco.languages.register).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'mah' }),
    );
    expect(monaco.languages.setLanguageConfiguration).toHaveBeenCalledWith('mah', expect.objectContaining({
      comments: { blockComment: ['<!--', '-->'] },
    }));
    expect(monaco.languages.setMonarchTokensProvider).toHaveBeenCalledWith('mah', expect.anything());
    expect(monaco.languages.registerCompletionItemProvider).toHaveBeenCalledWith('mah', expect.anything());
    expect(monaco.languages.registerDocumentFormattingEditProvider).toHaveBeenCalledWith('mah', expect.anything());
  });

  test('is idempotent per monaco instance', () => {
    const monaco = fakeMonaco();
    registerMahLanguage(monaco);
    registerMahLanguage(monaco);
    expect(monaco.languages.register).toHaveBeenCalledTimes(1);
  });

  test('completions come from the model’s own project', async () => {
    const monaco = fakeMonaco();
    registerMahLanguage(monaco);
    const provider = (monaco.languages.registerCompletionItemProvider as Mock).mock.calls[0][1];
    const model = (value: string) => ({ getValue: () => value, getOffsetAt: (p: number) => p, getPositionAt: (o: number) => ({ lineNumber: 1, column: o + 1 }) });
    const src = '<p>a</p><>';
    const m = model(src);
    setCompletionContext(m, async () => ({ components: [{ name: 'Card', props: [], lists: [], areas: [''] }] }));
    const { suggestions } = await provider.provideCompletionItems(m, 9);
    const byName = (n: string) => suggestions.find((x: any) => (x.label.label ?? x.label) === n);
    expect(byName('box')).toMatchObject({ insertText: 'box$1>$2</box>$0', insertTextRules: 1, command: { id: 'jumpToNextSnippetPlaceholder' }, range: { startColumn: 10, endColumn: 11 } });
    expect(byName('img').insertText).toContain('/>');
    expect(byName('Card').insertText).toBe('Card>$0</Card>');
    expect((await provider.provideCompletionItems(model('<p>plain text</p>'), 8)).suggestions).toEqual([]);
  });

  test('<style> opens a CSS tokenizer state closed by </style>', () => {
    const monaco = fakeMonaco();
    registerMahLanguage(monaco);
    const grammar = (monaco.languages.setMonarchTokensProvider as Mock).mock.calls[0][1];
    const states = Object.keys(grammar.tokenizer);

    // <style> branches to CSS mode; generic tags are untouched.
    expect(states).toEqual(expect.arrayContaining(['styleContent', 'styleTagBody', 'cssComment']));
    const openTagSrc = grammar.tokenizer.openTag.map((r: any) => String(r[0])).join('\n');
    expect(openTagSrc).toContain('style');

    // CSS state tokenizes selectors, properties, braces and exits on close.
    const styleSrc = grammar.tokenizer.styleContent.map((r: any) => String(r[0])).join('\n');
    expect(styleSrc).toContain('style');
    expect(styleSrc).toContain('[{}]');
    const cssClose = grammar.tokenizer.styleContent[1];
    expect(String(cssClose[0])).toContain('style');
    // Opened from root → openTag → styleTagBody: one @pop would strand it.
    expect(cssClose[1][3]).toMatchObject({ next: '@popall' });
  });

  test('formatting provider delegates to formatMah', () => {
    const monaco = fakeMonaco();
    registerMahLanguage(monaco);
    const provider = (monaco.languages.registerDocumentFormattingEditProvider as Mock).mock.calls[0][1];
    const model = {
      getValue: () => '<body><p>Hi</p></body>',
      getFullModelRange: () => ({ startLineNumber: 1 }),
    };
    expect(provider.provideDocumentFormattingEdits(model)).toEqual([
      { range: { startLineNumber: 1 }, text: formatMah('<body><p>Hi</p></body>') },
    ]);
  });
});

