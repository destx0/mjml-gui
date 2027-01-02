import { appMenuButton, appMenuItems, setAppMenuContext } from '../../src/workspace/ui/appMenu';
import { cmdSettings } from '../../src/core/contracts';
import { setActiveViewController } from '../../src/ui/views/bridge';

describe('app menu', () => {
  const commands: string[] = [];
  const active = new Set<string>();
  const editor = {
    runCommand: (id: string) => commands.push(id),
    stopCommand: (id: string) => commands.push(`stop:${id}`),
    Commands: { isActive: (id: string) => active.has(id) },
  } as any;
  const anchor = document.createElement('button');
  const labels = () => appMenuItems(editor, anchor).filter((i) => !i.separator).map((i) => i.label);
  let home = true;
  let project: unknown = null;
  const calls: string[] = [];
  const flush = async () => void calls.push('flush');
  setAppMenuContext(editor, {
    session: { flush, state: { get project() { return project; } } } as any,
    isHome: () => home,
    goHome: () => calls.push('home'),
    settings: () => calls.push('settings'),
  });
  setAppMenuContext(editor, { session: { flush, state: { get project() { return project; } } } as any, openFiles: () => calls.push('files'), saveVersion: () => calls.push('save') });

  beforeEach(() => {
    commands.length = 0;
    calls.length = 0;
  });

  test('projects screen: every page, Send needs an open email', () => {
    home = true;
    project = null;
    const items = appMenuItems(editor, anchor);
    expect(labels()).toEqual(['Projects', 'Send test', 'Studio', 'Final Touch', 'PNG fixer', 'Email forensics', 'Compatibility guide', 'Theme…', 'Settings…', 'Release log', 'Install on a PC…']);
    expect(items.find((i) => i.label === 'Projects')!.checked).toBe(true);
    expect(items.find((i) => i.label === 'Send test')!.disabled).toBe(true);
  });

  test('a page opens in a tab of the header, never in a new browser tab', () => {
    home = false;
    project = {};
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const opened: unknown[] = [];
    const pick = (label: string) => appMenuItems(editor, anchor).find((i) => i.label === label)!.run!();
    setActiveViewController({ openTarget: async (t: unknown) => void opened.push(t) } as any);
    ['Send test', 'Studio', 'Final Touch', 'PNG fixer', 'Email forensics', 'Compatibility guide', 'Release log'].forEach(pick);
    expect(opened).toEqual([{ kind: 'send' }, { kind: 'studio' }, { kind: 'final' }, { kind: 'png' }, { kind: 'forensics' }, { kind: 'compat', tab: 'features' }, { kind: 'releases' }]);
    // No tab of their own: here, over what is open.
    pick('Projects');
    pick('Settings…');
    expect(calls).toEqual(['home']);
    expect(commands).toEqual([cmdSettings]);
    expect(open).not.toHaveBeenCalled();
    setActiveViewController(null);
    open.mockRestore();
  });

  test('editing an email: its places and shortcuts too, registered by home and top bar alike', () => {
    home = false;
    project = {};
    active.add('mjml-code-dock');
    const items = appMenuItems(editor, anchor);
    expect(labels()).toEqual(['Projects', 'Send test', 'Studio', 'Final Touch', 'PNG fixer', 'Email forensics', 'Compatibility guide', 'Files…', 'Code view', 'Full-page code', 'Preview', 'Save version', 'Export…', 'Theme…', 'Settings…', 'Release log', 'Install on a PC…']);
    const code = items.find((i) => i.label === 'Code view')!;
    expect(code.checked).toBe(true);
    expect(code.hint).toMatch(/`$/);
    expect(items.find((i) => i.label === 'Save version')!.hint).toMatch(/S$/);
    code.run!();
    items.find((i) => i.label === 'Files…')!.run!();
    items.find((i) => i.label === 'Save version')!.run!();
    expect(commands).toEqual(['stop:mjml-code-dock']);
    expect(calls).toEqual(['files', 'save']);
  });

  test('the chevron opens it as a menu', () => {
    const btn = appMenuButton(editor);
    document.body.append(btn);
    btn.click();
    const menu = document.querySelector('[role="menu"]')!;
    expect(menu).toBeTruthy();
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(Array.from(menu.querySelectorAll('[role="menuitem"]')).map((b) => b.textContent)).toContain('Studio');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
});
