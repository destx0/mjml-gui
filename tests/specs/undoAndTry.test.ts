import { TRY, tryOnHover, tryValue } from '../../src/inspector/tryOut';
import { recentFiles, rememberFile } from '../../src/workspace/recent';
import { undoToast } from '../../src/workspace/ui/kit';
import { createWorkspace } from '../../src/workspace/workspace';
import { memRoot } from '../helpers/memoryFsa';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('a message with Undo', () => {
  const undoButton = () => Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Undo')!;

  test('left alone, it is final once', () => {
    const undo = vi.fn();
    const gone = vi.fn();
    undoToast('Deleted', undo, gone);
    vi.advanceTimersByTime(7900);
    expect(gone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60000);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(undo).not.toHaveBeenCalled();
  });

  test('undone, it never becomes final', () => {
    const undo = vi.fn();
    const gone = vi.fn();
    undoToast('Deleted', undo, gone);
    undoButton().click();
    vi.advanceTimersByTime(60000);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(gone).not.toHaveBeenCalled();
  });
});

describe('trying a value', () => {
  const setup = (inherited: boolean) => {
    const writes: [string, boolean][] = [];
    const binding: any = {
      get: () => ({ value: '#111111', inherited }),
      set: (v: Record<string, string>, o?: { transient?: boolean }) => writes.push([v.color, !!o?.transient]),
    };
    const pop = document.createElement('div');
    pop.innerHTML = `<button ${TRY}="#aaaaaa"><span></span></button><button ${TRY}="#bbbbbb"></button>`;
    document.body.append(pop);
    const back = tryOnHover(pop, tryValue(binding, 'color'));
    const over = (i: number) => {
      pop.children[i].dispatchEvent(new Event('pointerover', { bubbles: true }));
    };
    return { writes, pop, back, over };
  };

  test('shows what is rested on, and leaving puts the old one back, nothing to undo', () => {
    const t = setup(false);
    t.over(0);
    t.over(1);
    vi.advanceTimersByTime(100);
    expect(t.writes).toEqual([['#bbbbbb', true]]);
    t.over(0);
    vi.advanceTimersByTime(100);
    t.pop.dispatchEvent(new Event('pointerleave'));
    expect(t.writes.slice(1)).toEqual([['#aaaaaa', true], ['#111111', true]]);
    t.back();
    expect(t.writes).toHaveLength(3);
  });

  test('a value from elsewhere goes back to being inherited', () => {
    const t = setup(true);
    t.over(0);
    vi.advanceTimersByTime(100);
    t.back();
    expect(t.writes.at(-1)).toEqual(['', true]);
  });
});

test('recent files: newest first, once each, apart per folder', () => {
  rememberFile('A', 'p', { kind: 'email', name: 'one.mah' });
  rememberFile('A', 'p', { kind: 'email', name: 'two.mah' });
  rememberFile('A', 'p', { kind: 'email', name: 'one.mah' });
  rememberFile('B', 'p', { kind: 'component', name: 'c.mah' });
  expect(recentFiles('A').map((f) => f.name)).toEqual(['one.mah', 'two.mah']);
  expect(recentFiles('B')).toHaveLength(1);
  localStorage.setItem('mjml-recent-files', 'broken');
  expect(recentFiles('A')).toEqual([]);
});

test('a project on its way out is no project for anyone, until it is wanted back', async () => {
  vi.useRealTimers();
  const ws = createWorkspace(memRoot());
  const { id } = await ws.createProject('One', { start: 'empty' });
  ws.setLeaving(id, true);
  expect(await ws.projectIds()).toEqual([]);
  expect(await ws.hasProject(id)).toBe(false);
  ws.setLeaving(id, false);
  expect(await ws.projectIds()).toEqual([id]);
  ws.setLeaving(id, true);
  await ws.deleteProject(id);
  expect(await ws.projectIds()).toEqual([]);
});
