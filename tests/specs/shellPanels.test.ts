import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdCodeDock, getCodeDock, isCodeMode, setCodeMode } from '../../src/codeEditor/toggleCodeDock';
import { LEFT_TAB_KEY, RIGHT_OPEN_KEY, mountShell, Shell } from '../../src/ui/shell';
import { getLayout } from '../../src/ui/layout';
import { DESK_COLOR_KEY, DESK_KEY, currentDesk, currentDeskColor, deskItems, mountCanvasDesk } from '../../src/ui/canvasDesk';

const flush = () => new Promise((r) => setTimeout(r, 20));

// One editor for the file: the shell's panels defer work past a destroy.
describe('shell: code sidebar and Design panel toggles', () => {
  let editor: Editor;
  let shell: Shell;
  const leftToggle = () => shell.status.el.querySelector('.mjf-status-pane-l > .mjf-status-toggle') as HTMLButtonElement;
  const rightToggle = () => shell.status.el.querySelector('.mjf-status-lenses > .mjf-status-toggle') as HTMLButtonElement;

  beforeAll(() => new Promise<void>((done) => {
    localStorage.clear();
    // Room for both side panels.
    Object.defineProperty(window, 'innerWidth', { value: 1600, configurable: true, writable: true });
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => {
      // jsdom never fires the editor's ready callbacks: mount by hand.
      shell = mountShell(editor, {} as any);
      mountCanvasDesk();
      flush().then(() => done());
    });
  }));

  test('no Layers | Code switch in the top bar; the left panel is the code view', () => {
    const top = editor.Panels.getPanel('commands')?.view?.el as HTMLElement;
    expect(top.querySelector('.mjf-tabs')).toBeNull();
    expect(shell.left.querySelector('.mjf-tab')).toBeNull();
    expect(shell.left.contains(shell.codeHost)).toBe(true);
  });

  test('the code sidebar starts closed and its status toggle shows it', () => {
    expect(shell.isCodeOpen()).toBe(false);
    expect(shell.left.hidden).toBe(true);
    leftToggle().click();
    expect(editor.Commands.isActive(cmdCodeDock)).toBe(true);
    expect(shell.isCodeOpen()).toBe(true);
    expect(shell.left.hidden).toBe(false);
    expect(leftToggle().getAttribute('aria-pressed')).toBe('true');

    leftToggle().click();
    expect(editor.Commands.isActive(cmdCodeDock)).toBe(false);
    expect(shell.left.hidden).toBe(true);
    expect(getLayout(editor).getLeftWidth()).toBe(0);
    expect(leftToggle().getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem(LEFT_TAB_KEY)).toBeNull();

    leftToggle().click();
    expect(editor.Commands.isActive(cmdCodeDock)).toBe(true);
    expect(getLayout(editor).getLeftWidth()).toBeGreaterThan(0);
    expect(localStorage.getItem(LEFT_TAB_KEY)).toBe('open');
  });

  test('on a laptop the code takes the Design panel’s room, and gives it back', () => {
    window.innerWidth = 1280;
    leftToggle().click();
    leftToggle().click();
    expect(shell.isCodeOpen()).toBe(true);
    expect(shell.isRightOpen()).toBe(false);
    leftToggle().click();
    expect(shell.isRightOpen()).toBe(true);
    window.innerWidth = 1600;
    leftToggle().click();
  });

  test('the code sidebar views (Files, Changes, Graph) sit at the far left, by its toggle', () => {
    const pane = shell.status.el.querySelector('.mjf-status-pane-l') as HTMLElement;
    expect(pane.children[0]).toBe(leftToggle());
    expect(pane.children[1]).toBe(shell.status.views);
    expect(shell.status.views.querySelector('.mjml-dock-activity')).not.toBeNull();
    expect(shell.status.code.querySelector('.mjml-dock-activity')).toBeNull();
  });

  test('the Design panel toggle hides and shows the right panel', () => {
    expect(shell.isRightOpen()).toBe(true);
    rightToggle().click();
    expect(shell.isRightOpen()).toBe(false);
    expect(shell.right.hidden).toBe(true);
    expect(getLayout(editor).getViewsWidth()).toBe(0);
    expect(localStorage.getItem(RIGHT_OPEN_KEY)).toBe('closed');
    rightToggle().click();
    expect(shell.right.hidden).toBe(false);
    expect(getLayout(editor).getViewsWidth()).toBeGreaterThan(0);
    expect(localStorage.getItem(RIGHT_OPEN_KEY)).toBeNull();
  });

  test('the viewport and the preview lenses sit together under the canvas', () => {
    const centre = shell.status.el.querySelector('.mjf-status-canvas') as HTMLElement;
    expect(centre.contains(shell.status.canvas)).toBe(true);
    expect(centre.contains(shell.status.lenses)).toBe(true);
    // The right end: the code view's status (problems, compatibility), then the Design panel toggle.
    const right = shell.status.el.querySelector('.mjf-status-lenses') as HTMLElement;
    expect(right.contains(shell.status.code)).toBe(true);
    expect(right.lastElementChild?.classList.contains('mjf-status-toggle')).toBe(true);
    expect(right.querySelectorAll('.mjml-dock-problems')).toHaveLength(1);
  });

  test('code mode covers the canvas, and leaves the sidebar as it was', () => {
    const full = () => shell.left.classList.contains('mjf-left-full');
    setCodeMode(editor, true);
    expect(isCodeMode(editor)).toBe(true);
    expect(full()).toBe(true);
    setCodeMode(editor, false);
    expect(full()).toBe(false);
    expect(shell.isCodeOpen()).toBe(true);

    // Hidden before: hidden again, unless the code has edits to apply.
    shell.setCodeOpen(false);
    setCodeMode(editor, true);
    expect(full() && shell.isCodeOpen()).toBe(true);
    setCodeMode(editor, false);
    expect(shell.isCodeOpen()).toBe(false);
    setCodeMode(editor, true);
    const dock = getCodeDock(editor)!;
    const was = dock.getSource();
    dock.setSource(`${was}<p>edited</p>`);
    setCodeMode(editor, false);
    expect(full()).toBe(false);
    expect(shell.isCodeOpen()).toBe(true);
    dock.setSource(was);
  });

  test('code over the canvas lays nothing out: the email keeps its size, and where it was scrolled to', async () => {
    window.innerWidth = 1280;
    shell.setCodeOpen(false);
    const { root } = getLayout(editor);
    const sizes = () => ['--mjml-left-w', '--mjml-views-w'].map((v) => root.style.getPropertyValue(v)).join();
    const before = sizes();
    const seen: string[] = [];
    const watch = new MutationObserver(() => seen.push(sizes()));
    const set = vi.spyOn(getLayout(editor), 'setLeftWidth');
    watch.observe(root, { attributes: true, attributeFilter: ['style'] });
    setCodeMode(editor, true);
    await flush();
    expect(shell.isCodeOpen() && isCodeMode(editor)).toBe(true);
    expect(shell.isRightOpen()).toBe(true);
    setCodeMode(editor, false);
    await flush();
    expect(shell.isCodeOpen() || isCodeMode(editor)).toBe(false);
    expect(set).not.toHaveBeenCalled();
    expect(seen.filter((s) => s !== before)).toEqual([]);

    // The sidebar stays (edits to apply): only now does it take its room.
    setCodeMode(editor, true);
    const dock = getCodeDock(editor)!;
    const was = dock.getSource();
    dock.setSource(`${was}<p>edited</p>`);
    expect(sizes()).toBe(before);
    setCodeMode(editor, false);
    expect(parseInt(sizes(), 10)).toBeGreaterThan(0);
    expect(shell.isRightOpen()).toBe(false);
    dock.setSource(was);
    shell.setCodeOpen(false);
    expect(shell.isRightOpen()).toBe(true);
    watch.disconnect();
    set.mockRestore();
    window.innerWidth = 1600;
    shell.setCodeOpen(true);
  });

  test('docks opened or closed while the code covered them are laid out once it is gone', () => {
    const { root } = getLayout(editor);
    const px = (name: string) => parseInt(root.style.getPropertyValue(name), 10) || 0;
    const sizes = () => ['--mjml-left-w', '--mjml-views-w', '--mjml-bottom-h'].map(px);
    // "Code first" puts panels away with the code over everything; back, the others are to be seen.
    expect(shell.isRightOpen()).toBe(true);
    const before = sizes();
    expect(before[1]).toBeGreaterThan(0);
    shell.setCodeFullscreen(true);
    shell.dockHost.setSideOpen('right', false);
    expect(sizes()).toEqual(before);
    shell.setCodeFullscreen(false);
    expect(sizes()).toEqual([before[0], 0, before[2]]);
    shell.setCodeFullscreen(true);
    shell.dockHost.setSideOpen('right', true);
    shell.setCodeFullscreen(false);
    expect(sizes()).toEqual(before);
    // Held to less room by a wide Design panel: its own width again.
    shell.setCodeFullscreen(true);
    getLayout(editor).setLeftWidth(60);
    shell.setCodeFullscreen(false);
    expect(sizes()).toEqual(before);
  });

  /** The canvas menu's Pattern or Color list. */
  const desk = (label: string) => deskItems().filter((i) => !i.separator && ('swatch' in i) === (label === 'Color')) as { label: string; checked?: boolean; swatch?: string; run: () => void }[];

  test('the canvas menu picks a dotted desk, and it is remembered', () => {
    expect(currentDesk()).toBe('dots');
    expect(desk('Pattern').map((i) => i.label)).toEqual(['Dots', 'Fine dots', 'Large dots', 'Graph paper', 'Staggered dots']);
    expect(desk('Pattern')[0].checked).toBe(true);
    desk('Pattern')[3].run();
    expect(document.documentElement.getAttribute('data-mj-desk')).toBe('graph');
    expect(localStorage.getItem(DESK_KEY)).toBe('graph');
    expect(desk('Pattern')[3].checked).toBe(true);
  });

  test('the canvas menu picks a desk color, and it is remembered', () => {
    expect(currentDeskColor()).toBe('grey');
    expect(desk('Color').map((i) => i.label)).toEqual(['Grey', 'Charcoal', 'Light grey', 'Warm grey', 'Blue grey', 'Sage']);
    expect(desk('Color').every((i) => !!i.swatch)).toBe(true);
    desk('Color')[3].run();
    expect(currentDeskColor()).toBe('warm');
    expect(localStorage.getItem(DESK_COLOR_KEY)).toBe('warm');
    expect(document.head.querySelector('style[data-mj-desk-colors]')?.textContent).toContain('[data-mj-desk-color="warm"]');
    // Back to the default: no attribute, nothing stored.
    desk('Color')[0].run();
    expect(document.documentElement.hasAttribute('data-mj-desk-color')).toBe(false);
    expect(localStorage.getItem(DESK_COLOR_KEY)).toBeNull();
  });

  test('tearing the editor down does not remember the sidebar as hidden', async () => {
    expect(shell.isCodeOpen()).toBe(true);
    await flush();
    editor.destroy();
    expect(localStorage.getItem(LEFT_TAB_KEY)).toBe('open');
  });
});
