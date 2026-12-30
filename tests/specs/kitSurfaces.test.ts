/** The kit's surfaces (rails, bodies, rows, the header with tabs), what they say of themselves for the Looks to paint, and DESIGN.md. */
import fs from 'node:fs';
import path from 'node:path';
import { createRawSnippet, flushSync } from 'svelte';
import { ICON_PACKS } from '../../src/icons/packs';
import { DS_TOKENS, dsTokens, type DsToken } from '../../src/ui/designSystem';
import AppHeader from '../../src/ui/kit/AppHeader.svelte';
import Button from '../../src/ui/kit/Button.svelte';
import EmptyState from '../../src/ui/kit/EmptyState.svelte';
import NavRow from '../../src/ui/kit/NavRow.svelte';
import OptionCard from '../../src/ui/kit/OptionCard.svelte';
import PageBody from '../../src/ui/kit/PageBody.svelte';
import PageRail from '../../src/ui/kit/PageRail.svelte';
import Segmented from '../../src/ui/kit/Segmented.svelte';
import { mountComponent } from '../../src/ui/kit/mount';
import { LOOKS } from '../../src/ui/looks';
import { setActiveViewController } from '../../src/ui/views/bridge';

const strip = vi.hoisted(() => ({ multi: (_on: boolean) => {} }));
vi.mock('../../src/ui/views/ViewStrip', () => ({
  mountViewStrip: (_ctrl: unknown, o: { onMultiChange: (multi: boolean) => void }) => {
    strip.multi = o.onMultiChange;
    const el = document.createElement('div');
    el.setAttribute('role', 'tablist');
    return { el, paint: () => {}, destroy: () => el.remove() };
  },
}));

const words = (text: string) => createRawSnippet(() => ({ render: () => `<span>${text}</span>` }));
const q = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector<T>(sel)!;
let mounted: { destroy: () => void }[] = [];
const show = (component: any, props: Record<string, unknown>) => {
  mounted.push(mountComponent(component, props));
  flushSync();
};

afterEach(() => {
  mounted.forEach((m) => m.destroy());
  mounted = [];
  setActiveViewController(null);
  flushSync();
});

describe('what a control says of itself', () => {
  test.each([
    [{}, 'secondary'],
    [{ variant: 'primary' }, 'default'],
    [{ variant: 'ghost', size: 'sm' }, 'ghost'],
  ])('a button names its variant and size: %o', (props, variant) => {
    show(Button, { ...props, children: words('Save') });
    const b = q('button');
    expect(b.dataset.slot).toBe('button');
    expect(b.dataset.variant).toBe(variant);
    expect(b.dataset.size).toBeTruthy();
  });

  test('one of a few may have none chosen', () => {
    show(Segmented, { label: 'Fit', value: '', onchange: () => {}, options: [{ value: 'fit', label: 'Fit', icon: 'fitIn' }, { value: 'fill', label: 'Fill' }] });
    expect(document.querySelectorAll('[role="radio"]')).toHaveLength(2);
    expect(q('[aria-checked="true"]')).toBeNull();
    expect(q('[role="radio"] svg')).toBeTruthy();
  });

  test('a card to choose is a radio with its name and what it is', () => {
    const onchoose = vi.fn();
    show(OptionCard, { on: true, name: 'Classic', detail: 'Crisp hairlines', onchoose, children: words('picture') });
    const card = q<HTMLButtonElement>('[data-ds="option"]');
    expect(card.getAttribute('role')).toBe('radio');
    expect(card.getAttribute('aria-checked')).toBe('true');
    expect(card.textContent).toContain('Crisp hairlines');
    card.click();
    expect(onchoose).toHaveBeenCalledOnce();
  });
});

describe('a page', () => {
  test('its rail has a name, a side and one of three widths', () => {
    show(PageRail, { label: 'Categories', as: 'nav', children: words('rows') });
    const rail = q('nav[aria-label="Categories"]');
    expect(rail.dataset.rail).toBe('nav');
    expect(rail.className).toContain('w-60');
    show(PageRail, { label: 'Settings', side: 'right', width: 'tools', class: 'p-0', children: words('controls') });
    const tools = q('aside[aria-label="Settings"]');
    expect(tools.className).toContain('w-72');
    expect(tools.className).toContain('border-l');
    // The caller's own padding replaces the rail's.
    expect(tools.className).not.toMatch(/\bp-2\b/);
  });

  test('its body is the page’s main part, with the title on top', () => {
    show(PageBody, { title: 'Appearance', column: 'max-w-[720px]', children: words('rows') });
    expect(q('main h2').textContent).toBe('Appearance');
    expect(q('main [data-page-body]').className).toContain('max-w-[720px]');
  });

  test('a row to go to is a link or a button, and says which one is shown', () => {
    const onclick = vi.fn();
    show(NavRow, { icon: 'settings', current: 'page', onclick, children: words('General') });
    const row = q<HTMLButtonElement>('button[data-ds="row"]');
    expect(row.type).toBe('button');
    expect(row.getAttribute('aria-current')).toBe('page');
    expect(row.className).toContain('whitespace-nowrap');
    row.click();
    expect(onclick).toHaveBeenCalledOnce();
    show(NavRow, { href: '#v1', current: true, children: words('1.0') });
    expect(q('a[data-ds="row"]').getAttribute('aria-current')).toBe('true');
    show(NavRow, { href: '#v2', children: words('2.0') });
    expect(q('a[href="#v2"]').hasAttribute('aria-current')).toBe(false);
  });

  test('an empty place says what it is, and offers one thing', () => {
    show(EmptyState, { scene: 'search', title: 'No settings match', text: 'Try another word.', children: words('Show all') });
    const empty = q('[data-empty]');
    expect(empty.querySelector('h2')!.textContent).toBe('No settings match');
    expect(empty.textContent).toContain('Try another word.');
    expect(empty.textContent).toContain('Show all');
    expect(empty.querySelector('svg')).toBeTruthy();
  });
});

describe('the header with tabs', () => {
  const withViews = (n: number) => setActiveViewController({ getActiveSet: () => ({ views: Array.from({ length: n }) }) } as any);
  const title = () => q('header h1');

  test('one view: the title is there to read', () => {
    withViews(1);
    show(AppHeader, { title: 'Compatibility', icon: 'guide' });
    expect(title().classList.contains('sr-only')).toBe(false);
  });

  test('several: the tabs name the page, its title is for screen readers', () => {
    withViews(2);
    show(AppHeader, { title: 'Compatibility', icon: 'guide' });
    expect(document.querySelectorAll('header h1')).toHaveLength(1);
    expect(title().classList.contains('sr-only')).toBe(true);
    // Down to one again.
    strip.multi(false);
    flushSync();
    expect(document.querySelectorAll('header h1')).toHaveLength(1);
    expect(title().classList.contains('sr-only')).toBe(false);
  });

  test('a page that has no tab still says its name, after them', () => {
    withViews(2);
    show(AppHeader, { title: 'Settings', icon: 'settings', tabless: true });
    expect(document.querySelectorAll('header h1')).toHaveLength(1);
    expect(title().classList.contains('sr-only')).toBe(false);
    expect(q('[role="tablist"]').compareDocumentPosition(title()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('the page’s search takes the place of the palette’s button, as wide', () => {
    show(AppHeader, { title: 'Settings', center: words('search') });
    expect(q('header .palette-slot')).toBeNull();
    expect(q('header [data-center]').className).toContain('w-55');
    show(AppHeader, { title: 'PNG fixer' });
    expect(q('header .palette-slot').className).toContain('w-55');
  });
});

describe('the sources', () => {
  const files = ['src/ui/kit', 'src/lib', 'src/workspace/ui/home', 'src/settings', 'src/compat/view', 'src/pngFixer', 'src/forensics', 'src/send', 'src/releases', 'src/versions'].flatMap((dir) =>
    fs
      .readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.svelte'))
      .map((f) => path.join(dir, f)),
  );

  test.each([
    ['a corner by hand', /\brounded-\[/],
    ['a shadow by hand', /(?<!box-)\bshadow-\[/],
    ['a text size by hand', /\btext-\[[\d.]+(px|r?em)\]/],
    ['a focus ring', /\bfocus-visible:ring\b/],
  ])('no page has %s', (_what, never) => {
    expect(files.length).toBeGreaterThan(60);
    expect(files.filter((f) => never.test(fs.readFileSync(f, 'utf8')))).toEqual([]);
  });
});

describe('DESIGN.md', () => {
  const doc = fs.readFileSync('DESIGN.md', 'utf8');
  const cells = (row: string) => row.split('|').slice(1, -1).map((c) => c.trim());

  test('names every Look, icon pack and token', () => {
    for (const look of LOOKS) {
      expect(doc).toContain(look.name);
      expect(doc).toContain(`\`${look.id}\``);
    }
    for (const pack of ICON_PACKS) expect(doc).toContain(pack.name);
    expect(Object.keys(DS_TOKENS).filter((t) => !doc.includes(`\`${t}\``))).toEqual([]);
  });

  test('its table of sizes is what the Looks have', () => {
    const rows = doc.split('\n').map(cells);
    const head = rows.find((r) => r[0] === 'Token')!.slice(1);
    expect(head).toHaveLength(LOOKS.length);
    let checked = 0;
    for (const row of rows) {
      const token = row[0]?.match(/^`(--ds-[\w-]+)`/)?.[1] as DsToken | undefined;
      if (!token || row.length !== head.length + 1) continue;
      LOOKS.forEach((look, i) => {
        const value = dsTokens(look.id)[token];
        // Those that come from a Look's own `--mj-*` are computed by the browser.
        if (!/^\d+px$/.test(value)) return;
        expect(`${look.id} ${token} ${row[i + 1]}`).toBe(`${look.id} ${token} ${value === '9999px' ? 'full' : parseInt(value)}`);
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(25);
  });

  test.each(['Surfaces', 'Type', 'The eight Looks', 'Roles', 'Pages', 'Focus', 'Motion', 'Icons', 'Never', 'Adding a control', 'Adding a Look'])('has a part on %s', (part) => {
    expect(doc).toContain(`\n## ${part}\n`);
  });

  test('the files it names exist', () => {
    const named = [...doc.matchAll(/`((?:src|tests)\/[\w./]+\.(?:ts|css|svelte))`/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(8);
    expect(named.filter((f) => !fs.existsSync(f))).toEqual([]);
  });
});
