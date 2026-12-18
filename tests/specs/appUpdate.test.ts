import { vi } from 'vitest';

describe('app update (portable copy)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  test('the menu offers Check for updates only when the local server can update', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ can: true, supervised: true, here: { version: '1.0.0', commit: 'abc1234' }, updating: false }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { probeAppUpdate, canUpdateApp } = await import('../../src/workspace/appUpdate');
    expect(canUpdateApp()).toBe(false);
    await probeAppUpdate();
    expect(fetchMock).toHaveBeenCalledWith('/api/update/local', expect.objectContaining({ headers: expect.objectContaining({ 'X-Mahmail': 'update' }) }));
    expect(canUpdateApp()).toBe(true);
    const { appMenuItems } = await import('../../src/workspace/ui/appMenu');
    const editor = { runCommand() {}, stopCommand() {}, Commands: { isActive: () => false } } as any;
    expect(appMenuItems(editor, document.createElement('button')).map((i) => i.label)).toContain('Check for updates');
  });

  test('no update item where the server has no update API (hosted app, dev server)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not found', { status: 404 })));
    const { probeAppUpdate, canUpdateApp } = await import('../../src/workspace/appUpdate');
    await probeAppUpdate();
    expect(canUpdateApp()).toBe(false);
  });
});
