/** Panels in docks: where they are, what moves them, what is kept, and the line between two rows. */
import { CENTER_MIN, type DockState, SIZE_LIMITS, activateTab, collapseSide, createDockState, findPanel, movePanel, normalizeDock, openSide, resetDock, resizeSide, setRailSide, splitPanel, visiblePanels } from '../../src/ui/dock/model';
import { DOCK_PANELS, DOCK_PRESETS, presetSpec, presetState } from '../../src/ui/dock/presets';
import { clearLayout, layoutKey, loadLayout, parseLayout, saveLayout } from '../../src/ui/dock/store';
import { DRAGGING_CLASS, DRAGGING_Y_CLASS, attachSplitter } from '../../src/ui/splitter';

const SPEC = { left: { groups: [['files', 'search', 'git']] }, right: { groups: ['design', 'data'] } };
const IDS = ['files', 'search', 'git', 'design', 'data'];
const start = () => createDockState(SPEC);
const tabs = (s: DockState) => ({ left: s.left.groups.map((g) => g.tabs), right: s.right.groups.map((g) => g.tabs), bottom: s.bottom.groups.map((g) => g.tabs) });
const shares = (s: DockState, side: 'left' | 'right' | 'bottom') => s[side].groups.reduce((n, g) => n + g.share, 0);
const frozen = <T,>(v: T): T => (v && typeof v === 'object' && (Object.values(v).forEach(frozen), Object.freeze(v)), v);

describe('moving panels', () => {
  test('starts as asked: a dock without panels is closed, every group shows its first tab', () => {
    const s = start();
    expect(tabs(s)).toEqual({ left: [['files', 'search', 'git']], right: [['design'], ['data']], bottom: [] });
    expect([s.left.open, s.right.open, s.bottom.open]).toEqual([true, true, false]);
    expect(visiblePanels(s)).toEqual(['files', 'design', 'data']);
    expect([s.left.railSide, s.right.railSide, s.bottom.railSide]).toEqual(['left', 'right', 'top']);
  });

  test('left → bottom → right → left: always in one place, on screen, and the state it came from as it was', () => {
    const s = frozen(start());
    const below = frozen(movePanel(s, 'search', 'bottom'));
    expect(tabs(below)).toEqual({ left: [['files', 'git']], right: [['design'], ['data']], bottom: [['search']] });
    expect(below.bottom.open).toBe(true);
    const right = frozen(movePanel(below, 'search', 'right', 1, 0));
    expect(tabs(right)).toEqual({ left: [['files', 'git']], right: [['design'], ['search', 'data']], bottom: [] });
    expect(right.right.groups[1].active).toBe('search');
    // The last one left: nothing to show there.
    expect(right.bottom.open).toBe(false);
    const back = movePanel(right, 'search', 'left', 0, 1);
    expect(tabs(back)).toEqual(tabs(s));
    expect(tabs(s).left).toEqual([['files', 'search', 'git']]);
  });

  test('its neighbour takes its place where it was open', () => {
    const s = activateTab(start(), 'search');
    expect(movePanel(s, 'search', 'bottom').left.groups[0].active).toBe('git');
    expect(movePanel(activateTab(s, 'git'), 'git', 'bottom').left.groups[0].active).toBe('search');
  });

  test('within its group: another place in the order; past the last group: one of its own', () => {
    expect(tabs(movePanel(start(), 'files', 'left', 0, 1)).left).toEqual([['search', 'files', 'git']]);
    expect(tabs(movePanel(start(), 'files', 'left', 0, 99)).left).toEqual([['search', 'git', 'files']]);
    expect(tabs(movePanel(start(), 'files', 'right', 9)).right).toEqual([['design'], ['data'], ['files']]);
    // Alone where it goes: it stays, and is shown.
    const s = collapseSide(start(), 'right');
    expect(tabs(movePanel(s, 'data', 'right', 1)).right).toEqual([['design'], ['data']]);
    expect(movePanel(s, 'data', 'right', 1).right.open).toBe(true);
  });

  test('a group that empties before the one it goes to doesn’t shift it to another', () => {
    const s = createDockState({ right: { groups: ['a', 'b', 'c'] } });
    expect(tabs(movePanel(s, 'a', 'right', 2)).right).toEqual([['b'], ['c', 'a']]);
  });
});

describe('splitting', () => {
  test('a group of its own, half of the last one’s length', () => {
    const s = splitPanel(start(), 'git', 'left');
    expect(tabs(s).left).toEqual([['files', 'search'], ['git']]);
    expect(s.left.groups.map((g) => g.share)).toEqual([0.5, 0.5]);
    const more = splitPanel(s, 'search', 'left');
    expect(more.left.groups.map((g) => g.share)).toEqual([0.5, 0.25, 0.25]);
    expect(new Set(more.left.groups.map((g) => g.id)).size).toBe(3);
  });
  test('into an empty dock it is all of it; alone already it stays', () => {
    const s = splitPanel(start(), 'files', 'bottom');
    expect(s.bottom).toMatchObject({ open: true, groups: [{ tabs: ['files'], active: 'files', share: 1 }] });
    expect(tabs(splitPanel(s, 'files', 'bottom')).bottom).toEqual([['files']]);
  });
  test('shares always add up to 1', () => {
    let s = start();
    for (const [id, side] of [['git', 'right'], ['files', 'bottom'], ['search', 'bottom'], ['design', 'bottom'], ['git', 'bottom']] as const) {
      s = splitPanel(s, id, side);
      for (const at of ['left', 'right', 'bottom'] as const) if (s[at].groups.length) expect(shares(s, at)).toBeCloseTo(1, 9);
    }
    expect(s.left).toMatchObject({ open: false, groups: [] });
  });
});

describe('open, size, rail', () => {
  test('folds and opens with its tabs and size kept; an empty dock doesn’t open', () => {
    const s = activateTab(resizeSide(start(), 'left', 340), 'git');
    const back = openSide(collapseSide(s, 'left'), 'left');
    expect(back).toEqual(s);
    expect(openSide(s, 'bottom')).toBe(s);
    // Asking for a tab opens its dock.
    expect(activateTab(collapseSide(s, 'left'), 'files').left.open).toBe(true);
    expect(activateTab(s, 'nothing')).toBe(s);
  });

  test('a size stays in its limits, and in a window leaves the center its room', () => {
    expect(resizeSide(start(), 'left', 10).left.size).toBe(SIZE_LIMITS.left.min);
    expect(resizeSide(start(), 'bottom', 1e6).bottom.size).toBe(SIZE_LIMITS.bottom.max);
    expect(resizeSide(start(), 'left', NaN).left.size).toBe(SIZE_LIMITS.left.usual);
    const s = resizeSide(start(), 'left', 900, 1280);
    expect(1280 - s.left.size - s.right.size).toBe(CENTER_MIN);
    // The other one closed: its room too.
    expect(resizeSide(collapseSide(start(), 'right'), 'left', 900, 1280).left.size).toBe(900);
  });

  test('the rail of each dock goes to any edge and is remembered', () => {
    const s = setRailSide(setRailSide(start(), 'left', 'bottom'), 'bottom', 'right');
    expect([s.left.railSide, s.right.railSide, s.bottom.railSide]).toEqual(['bottom', 'right', 'right']);
    saveLayout('editor', 'rails', s);
    const kept = loadLayout({ surface: 'editor', workspace: 'rails', validIds: IDS, viewportWidth: 1600 }, start());
    expect([kept.left.railSide, kept.right.railSide, kept.bottom.railSide]).toEqual(['bottom', 'right', 'right']);
    expect(resetDock(SPEC)).toEqual(start());
    clearLayout('editor', 'rails');
  });
});

describe('what is kept, made fit to show', () => {
  test('panels that are gone go, doubles too; the tab beside one that was open is shown', () => {
    const s = activateTab(createDockState({ left: { groups: [['files', 'old', 'git']] }, right: { groups: ['gone', 'design'] } }), 'old');
    s.bottom = { ...s.bottom, open: true, groups: [{ id: 'g1', tabs: ['files'], active: 'files', share: 1 }] };
    const n = normalizeDock(s, IDS, 1600);
    expect(tabs(n)).toEqual({ left: [['files', 'git']], right: [['design']], bottom: [] });
    expect(n.left.groups[0].active).toBe('files');
    expect(n.right.groups[0].share).toBe(1);
    expect(n.bottom.open).toBe(false);
  });

  test('something showed: something still does', () => {
    let s = createDockState({ left: { groups: ['old'] }, right: { groups: [['design', 'data']], open: false } });
    expect(visiblePanels(s)).toEqual(['old']);
    s = normalizeDock(s, IDS, 1600);
    expect(visiblePanels(s)).toEqual(['design']);
    // All folded away on purpose: it stays so.
    const zen = normalizeDock(collapseSide(collapseSide(start(), 'left'), 'right'), IDS, 1600);
    expect(visiblePanels(zen)).toEqual([]);
  });

  test.each([1600, 1280, 1024, 800, 700, 500, 360])('in a window of %i px the center has its 320', (width) => {
    const wide = resizeSide(resizeSide(start(), 'left', 900), 'right', 700);
    const n = normalizeDock(wide, IDS, width);
    const taken = (n.left.open ? n.left.size : 0) + (n.right.open ? n.right.size : 0);
    // Under 320 there isn't that much to have.
    expect(width - taken).toBeGreaterThanOrEqual(Math.min(CENTER_MIN, width));
    for (const side of ['left', 'right'] as const) if (n[side].open) expect(n[side].size).toBeGreaterThanOrEqual(SIZE_LIMITS[side].min);
    // Closed for want of room, nothing is lost.
    expect(tabs(n)).toEqual(tabs(wide));
  });

  test('numbers and shares that make no sense are put right', () => {
    const s = start();
    const bad = { ...s, left: { ...s.left, size: -5, railSide: 'nowhere' as any }, right: { ...s.right, groups: s.right.groups.map((g, i) => ({ ...g, share: i ? 0 : 50 })) } };
    const n = normalizeDock(bad, IDS, 1600);
    expect(n.left).toMatchObject({ size: SIZE_LIMITS.left.min, railSide: 'left' });
    expect(shares(n, 'right')).toBeCloseTo(1, 9);
    expect(Math.min(...n.right.groups.map((g) => g.share))).toBeGreaterThan(0.01);
  });
});

describe('kept in the browser', () => {
  beforeEach(() => localStorage.clear());
  const at = (workspace?: string) => ({ surface: 'studio' as const, workspace, validIds: IDS, viewportWidth: 1600 });

  test('by surface and workspace, checked when read', () => {
    expect(layoutKey('studio')).toBe('mahmail.layout.v1.studio.default');
    expect(layoutKey('editor', 'p1')).toBe('mahmail.layout.v1.editor.p1');
    const mine = movePanel(start(), 'git', 'bottom');
    saveLayout('studio', 'p1', mine);
    expect(loadLayout(at('p1'), start())).toEqual(normalizeDock(mine, IDS, 1600));
    expect(loadLayout(at('p2'), start())).toEqual(normalizeDock(start(), IDS, 1600));
    clearLayout('studio', 'p1');
    expect(localStorage.length).toBe(0);
  });

  test.each(['', '{', '[]', '"x"', '{"left":{}}', JSON.stringify({ ...start(), right: { size: 'wide', open: true, railSide: 'left', groups: [] } }), JSON.stringify({ ...start(), left: { ...start().left, railSide: 'middle' } })])('not a layout (%s): the default', (raw) => {
    localStorage.setItem(layoutKey('studio'), raw);
    expect(loadLayout(at(), start())).toEqual(normalizeDock(start(), IDS, 1600));
  });

  test('a panel that is new since then is behind what is open, where the default has it', () => {
    const old = createDockState({ left: { groups: [['files']] }, right: { groups: ['design'] } });
    saveLayout('studio', null, old);
    const s = loadLayout(at(), start());
    expect(tabs(s)).toEqual({ left: [['files', 'search', 'git']], right: [['design', 'data']], bottom: [] });
    expect(visiblePanels(s)).toEqual(['files', 'design']);
    expect(parseLayout(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe('ready-made layouts', () => {
  test.each(['editor', 'studio'] as const)('%s: each has every panel once, and fits a small laptop', (surface) => {
    expect(DOCK_PRESETS.map((p) => p.label)).toEqual(['Default', 'Code focus', 'Design focus', 'Review', 'Blender', 'Focus / Zen']);
    DOCK_PRESETS.forEach(({ id }) => {
      const s = presetState(surface, id);
      const all = (['left', 'right', 'bottom'] as const).flatMap((side) => s[side].groups.flatMap((g) => g.tabs));
      expect(all.slice().sort()).toEqual([...DOCK_PANELS[surface]].sort());
      // Nothing to correct.
      expect(normalizeDock(s, DOCK_PANELS[surface], 1280)).toEqual(s);
      DOCK_PANELS[surface].forEach((p) => expect(findPanel(s, p)).toBeTruthy());
      expect(presetSpec(surface, id)).toBeTruthy();
    });
    expect(visiblePanels(presetState(surface, 'zen'))).toEqual([]);
    const blender = presetState(surface, 'blender');
    expect([blender.left.open, blender.right.open, blender.bottom.open]).toEqual([true, true, true]);
    expect(blender.right.railSide).toBe('left');
    expect(blender.bottom.railSide).toBe('top');
  });
});

describe('the line between two rows', () => {
  let handle: HTMLElement;
  beforeEach(() => document.body.append((handle = document.createElement('div'))));
  afterEach(() => handle.remove());
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    handle.dispatchEvent(e);
    return e.defaultPrevented;
  };
  const aria = () => ['orientation', 'valuemin', 'valuemax', 'valuenow'].map((a) => handle.getAttribute(`aria-${a}`));

  /** A bottom dock 200 high, from 120 to 500. */
  const bottom = () => {
    let size = 200;
    let from = 0;
    const off = attachSplitter(
      handle,
      { onStart: () => (from = size), onMove: (by) => (size = Math.max(120, Math.min(500, from - by))), onReset: () => (size = 240) },
      { axis: 'vertical', label: 'Resize the panel', range: () => ({ min: 120, max: 500, now: size, grows: -1 }) },
    );
    return { size: () => size, off };
  };

  test('up and down, Shift, Home, End and Enter; left and right aren’t its keys', () => {
    const d = bottom();
    expect(aria()).toEqual(['horizontal', '120', '500', '200']);
    expect([press('ArrowUp'), d.size()]).toEqual([true, 216]);
    expect([press('ArrowDown', { shiftKey: true }), d.size()]).toEqual([true, 152]);
    expect([press('End'), d.size()]).toEqual([true, 500]);
    expect([press('Home'), d.size()]).toEqual([true, 120]);
    expect([press('Enter'), d.size()]).toEqual([true, 240]);
    expect(aria()[3]).toBe('240');
    expect([press('ArrowLeft'), press('ArrowRight'), press('Tab'), d.size()]).toEqual([false, false, false, 240]);
    d.off();
    expect(press('ArrowUp')).toBe(false);
  });

  test('drags by the height, with the cursor of that way', () => {
    const d = bottom();
    const root = document.documentElement.classList;
    const at = (type: string, clientX: number, clientY: number, to: EventTarget = document) => to.dispatchEvent(new MouseEvent(type, { clientX, clientY, bubbles: true, button: 0 }));
    at('pointerdown', 10, 400, handle);
    expect([root.contains(DRAGGING_CLASS), root.contains(DRAGGING_Y_CLASS)]).toEqual([true, true]);
    at('pointermove', 300, 350);
    expect(d.size()).toBe(250);
    at('pointerup', 300, 350);
    expect([root.contains(DRAGGING_CLASS), root.contains(DRAGGING_Y_CLASS)]).toEqual([false, false]);
    d.off();
  });

  test('without an axis it is the line between columns it was', () => {
    const moves: number[] = [];
    attachSplitter(handle, { onMove: (by) => moves.push(by) }, { range: () => ({ min: 100, max: 300, now: 150 }) });
    expect(aria()[0]).toBe('vertical');
    expect([press('ArrowUp'), press('ArrowRight'), press('Home'), press('End')]).toEqual([false, true, true, true]);
    expect(moves).toEqual([16, -50, 150]);
  });
});
