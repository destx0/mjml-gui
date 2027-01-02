import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Bench, SETTINGS_KEY } from '../../src/finalTouch/bench.svelte';
import loadFinalTouch, { type FinalTouch, cmdFinalTouch, evFinalTouch } from '../../src/finalTouch/page';
import { placesOf } from '../../src/finalTouch/places';

const EMAIL = `<html><head><style>.a { color: red }
.unused { color: blue }</style></head><body>
<p class="a">Hello</p>
<a href="https://example.com/my menu.pdf">Menu</a>>
</body></html>`;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('the bench', () => {
  test('runs the tools, and says what each did', async () => {
    const b = new Bench();
    b.open({ name: 'a.vm', text: EMAIL });
    const html = (await b.fresh())!;
    expect(html).toContain('my%20menu.pdf');
    expect(html).not.toContain('</a>>');
    expect(b.steps.links).toBe('1 fixed');
    expect(b.steps.brackets).toBe('1 fixed');
    expect(b.steps.mso).toBeUndefined();
    expect(b.steps.unused).toMatch(/^−\d+ B$/);
    b.stop();
  });

  test('fresh waits for what was just typed or switched', async () => {
    const b = new Bench();
    b.open({ name: '', text: EMAIL });
    await b.fresh();
    b.edit(EMAIL.replace('Hello', 'Goodbye'));
    expect(await b.fresh()).toContain('Goodbye');
    b.tool('links');
    expect(await b.fresh()).toContain('my menu.pdf');
    b.stop();
  });

  test('keeps its switches apart from Studio’s, and the email over a reload', async () => {
    const b = new Bench();
    b.open({ name: 'a.vm', text: EMAIL });
    b.tool('minify');
    b.stop();
    expect(localStorage.getItem('mahmail.htmlTools')).toBeNull();
    expect(localStorage.getItem(SETTINGS_KEY)).toContain('minify');
    expect(localStorage.getItem(SETTINGS_KEY)).not.toContain('Hello');
    const again = new Bench();
    expect(again.settings.tools.minify).toBe(false);
    expect(again.email).toEqual({ name: 'a.vm', text: EMAIL });
    again.stop();
  });

  test('shows where one tool worked, in both', async () => {
    const b = new Bench();
    b.open({ name: '', text: EMAIL });
    const html = (await b.fresh())!;
    b.point('links');
    await vi.waitFor(() => expect(b.places).toBeTruthy());
    const cut = (s: string, r: { start: number; end: number }[]) => r.map((x) => s.slice(x.start, x.end)).join('|');
    expect(cut(EMAIL, b.places!.input)).toContain('menu');
    expect(cut(html, b.places!.output)).toMatch(/20/);
    b.next('links');
    expect(b.at).toBe(0);
    b.point(null);
    expect(b.places).toBeNull();
    // Right away, before the places are known.
    b.next('brackets');
    await vi.waitFor(() => expect(b.at).toBe(0));
    b.stop();
  });

  test('places: nothing where nothing changed', () => {
    expect(placesOf({ input: '<p>a</p>', alone: '<p>a</p>', without: '<p>a</p>', output: '<p>a</p>' })).toEqual({ input: [], output: [] });
  });
});

describe('the page', () => {
  const setup = () => {
    const commands = new Map<string, any>();
    const active = new Set<string>();
    const on = new Map<string, (() => void)[]>();
    const events: unknown[] = [];
    const editor: any = {
      Commands: { add: (id: string, c: any) => commands.set(id, c), isActive: (id: string) => active.has(id) },
      runCommand: (id: string, o?: any) => (active.add(id), commands.get(id)?.run(editor, null, o)),
      stopCommand: (id: string) => active.delete(id) && commands.get(id)?.stop(editor),
      on: (e: string, f: () => void) => on.set(e, [...(on.get(e) || []), f]),
      trigger: (e: string, v: unknown) => e === evFinalTouch && events.push(v),
    };
    loadFinalTouch(editor);
    return { editor, events };
  };
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  test('input, output and every tool; Send is only a button, and its window opens from there', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ enabled: true, from: 'me@example.com' }), { headers: { 'content-type': 'application/json' } })));
    const { editor, events } = setup();
    const page = editor.runCommand(cmdFinalTouch) as FinalTouch;
    await page.addFiles([new File([EMAIL], 'menu.vm')]);
    const root = document.querySelector<HTMLElement>('[data-page="final"]')!;
    await vi.waitFor(() => expect(root.querySelector('.mhw-fallback-output')!.textContent).toContain('my%20menu.pdf'));
    expect(root.querySelector<HTMLTextAreaElement>('.mhw-fallback-input')!.value).toBe(EMAIL);
    expect(root.querySelectorAll('[data-tool]')).toHaveLength(11);
    expect(root.querySelector('[data-send-dialog]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-open-send]')!.click();
    await vi.waitFor(() => expect(root.querySelector('[data-send-dialog]')).toBeTruthy());
    // Escape closes the window first, then the page.
    const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    esc();
    await vi.waitFor(() => expect(root.querySelector('[data-send-dialog]')).toBeNull());
    expect(events).toEqual([true]);
    esc();
    expect(document.querySelector('[data-page="final"]')).toBeNull();
    expect(events).toEqual([true, false]);
  });
});
