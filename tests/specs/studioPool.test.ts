/** Studio's instances and the tabs they belong to. */
import type { Editor } from 'grapesjs';
import { getStudioPool } from '../../src/workspace/views/studioPool';

const made: Array<{ isActive: () => boolean; close: ReturnType<typeof vi.fn> }> = [];
vi.mock('../../src/htmlTools/studio', () => ({
  openStudio: (_: unknown, opts: { isActive: () => boolean }) => {
    const studio = { isActive: opts.isActive, close: vi.fn(), setVisible: vi.fn(), setMode: vi.fn() };
    made.push(studio);
    return studio;
  },
}));

describe('Studio pool', () => {
  beforeEach(() => void (made.length = 0));
  const pool = (onEmpty?: () => void) => getStudioPool({ on: () => {} } as unknown as Editor, onEmpty);

  it('opened without a tab it becomes its tab’s own: coming back builds no second one', async () => {
    const p = pool();
    const opening = p.open();
    p.adopt('tab-1');
    const studio = await opening;
    expect(p.activeId()).toBe('tab-1');
    expect(made[0].isActive()).toBe(true);
    p.parkAll();
    expect(made[0].isActive()).toBe(false);
    expect(await p.open('tab-1')).toBe(studio);
    // Asked for by its first name it is the same one still.
    expect(await p.open('default')).toBe(studio);
    expect(made).toHaveLength(1);
    expect(p.size()).toBe(1);
  });

  it('closed by either name it is gone, and the first name is free again', async () => {
    const empty = vi.fn();
    const p = pool(empty);
    await p.open();
    p.adopt('tab-1');
    p.closeInstance('default');
    expect(made[0].close).toHaveBeenCalled();
    expect(empty).toHaveBeenCalled();
    expect(p.size()).toBe(0);
    await p.open();
    expect(p.activeId()).toBe('default');
    expect(made).toHaveLength(2);
  });
});
