import { appMenuButton, appMenuItems, setAppMenuContext } from '../../src/workspace/ui/appMenu';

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
  setAppMenuContext(editor, {
    session: { state: { get project() { return project; } } } as any,
    isHome: () => home,
    goHome: () => calls.push('home'),
    settings: () => calls.push('settings'),
  });
  setAppMenuContext(editor, { session: { state: { get project() { return project; } } } as any, openFiles: () => calls.push('files'), saveVersion: () => calls.push('save') });

  beforeEach(() => {
    commands.length = 0;
    calls.length = 0;
  });

  test('projects screen: every page, Send needs an open email', () => {
    home = true;
    project = null;
    const items = appMenuItems(editor, anchor);
    expect(labels()).toEqual(['Projects', 'Send test', 'Studio', 'PNG fixer', 'Compatibility guide', 'Theme…', 'Settings…', 'Release log', 'Install on a PC…']);
    expect(items.find((i) => i.label === 'Projects')!.checked).toBe(true);
    expect(items.find((i) => i.label === 'Send test')!.disabled).toBe(true);
    items.find((i) => i.label === 'Studio')!.run!();
    expect(commands).toEqual(['mah-studio']);
    items.find((i) => i.label === 'PNG fixer')!.run!();
    expect(commands).toEqual(['mah-studio', 'mah-png-fixer']);
  });

  test('editing an email: its places and shortcuts too, registered by home and top bar alike', () => {
    home = false;
    project = {};
    active.add('mjml-code-dock');
    const items = appMenuItems(editor, anchor);
    expect(labels()).toEqual(['Projects', 'Send test', 'Studio', 'PNG fixer', 'Compatibility guide', 'Files…', 'Code view', 'Full-page code', 'Preview', 'Save version', 'Export…', 'Theme…', 'Settings…', 'Release log', 'Install on a PC…']);
    const code = items.find((i) => i.label === 'Code view')!;
    expect(code.checked).toBe(true);
    expect(code.hint).toMatch(/`$/);
    expect(items.find((i) => i.label === 'Save version')!.hint).toMatch(/S$/);
    code.run!();
    items.find((i) => i.label === 'Files…')!.run!();
    items.find((i) => i.label === 'Save version')!.run!();
    items.find((i) => i.label === 'Projects')!.run!();
    items.find((i) => i.label === 'Send test')!.run!();
    expect(commands).toEqual(['stop:mjml-code-dock', 'mjml-send-panel']);
    expect(calls).toEqual(['files', 'save', 'home']);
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
