import grapesjs, { Editor } from 'grapesjs';
import { flushSync } from 'svelte';
import mahmail from '../../src';
import { loadMahSource } from '../../src/mah/editor';
import { parseCss, printCss } from '../../src/mah/css';
import { appPreferences } from '../../src/settings/preferences';
import { ElementsPanelHandle, RECENT_KEY, mountElements } from '../../src/ui/elements';
import { componentGroup, componentNote, listElements, readableName } from '../../src/ui/elements/catalog';
import { createPreviews, flattenMedia, mediaHolds } from '../../src/ui/elements/preview';

const FILES = {
  'components/Hero.mah': '<!-- The top\n  banner. -->\n<section style="background-color:#f8e7e7"><h1>{{title}}</h1><img src="{{image}}" width="80" height="60" onerror="boom()"></section>\n',
  'components/FeatureCard.mah': '<box style="background-color:#eeeeee"><p>{{title}}</p><content /></box>\n',
  'components/CardList.mah': '<div><content><FeatureCard title="An option" /></content></div>\n',
  'components/IconStat.mah': '<row><col><p class="big">{{value}}</p></col></row>\n',
  'styles/main.css': '.big { font-size: 24px; }\n@media (max-width: 480px) { .big { font-size: 18px; } }\n',
};
const EMAIL = `<body>
  <Hero title="Ready to start?" image="cid:Banner" />
  <IconStat value="$member.total" />
  <IconStat value="12" />
</body>
`;

describe('Elements: names and groups', () => {
  test('component names read as words', () => {
    expect(['FeatureCard', 'Hero', 'FAQList', 'CTA', 'my-card'].map(readableName)).toEqual(['Feature card', 'Hero', 'FAQ list', 'CTA', 'My card']);
  });

  test('a component’s group comes from its outer tag, through the components it is made of', () => {
    const group = (name: string) => componentGroup(`components/${name}.mah`, FILES);
    expect([group('Hero'), group('FeatureCard'), group('CardList'), group('IconStat')]).toEqual(['sections', 'cards', 'cards', 'parts']);
    // One that uses itself doesn't go round for ever.
    expect(componentGroup('components/A.mah', { 'components/A.mah': '<div><A /></div>' })).toBe('parts');
  });

  test('its note is the comment it starts with, but not an instruction to the checker', () => {
    expect(componentNote(FILES['components/Hero.mah'])).toBe('The top banner.');
    expect(componentNote('<!-- mah-ignore link -->\n<p>x</p>')).toBe('');
    expect(componentNote('<p>x</p>')).toBe('');
  });
});

describe('Elements: styles at the picture’s width', () => {
  test('width queries are decided, others never hold', () => {
    expect(mediaHolds('(max-width: 480px)', 340)).toBe(true);
    expect(mediaHolds('only screen and (max-width: 300px)', 340)).toBe(false);
    expect(mediaHolds('(min-width: 600px), (max-width: 480px)', 340)).toBe(true);
    expect(mediaHolds('(prefers-color-scheme: dark)', 340)).toBe(false);
  });

  test('rules that hold lose their @media, the rest go', () => {
    const css = printCss(flattenMedia(parseCss('.a{color:red}@media (max-width:480px){.a{color:blue}}@media (min-width:600px){.a{color:green}}'), 340));
    expect(css).toContain('blue');
    expect(css).not.toContain('green');
    expect(css).not.toContain('@media');
  });
});

describe('Elements panel', () => {
  let editor: Editor;
  let host: HTMLElement;
  let panel: ElementsPanelHandle;
  const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  const all = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel));
  const ids = (sel = '[data-elements] [data-mah-block]') => all(sel).map((e) => e.dataset.mahBlock!);
  const view = (v: 'compact' | 'pictures' | 'shelf') => {
    appPreferences.set({ elementsView: v });
    flushSync();
  };
  const type = (q: string) => {
    const input = host.querySelector('input')!;
    input.value = q;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    return input;
  };

  beforeEach(async () => {
    localStorage.clear();
    appPreferences.reset();
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    await new Promise<void>((done) => editor.on('change:readyLoad', () => done()));
    loadMahSource(editor, { path: 'emails/T.mah', src: EMAIL, files: FILES });
    host = document.body.appendChild(document.createElement('div'));
    panel = mountElements(editor, host);
    panel.show();
    await wait(5);
    flushSync();
  });
  afterEach(async () => {
    panel.destroy();
    host.remove();
    await wait();
    editor.destroy();
  });

  test('every block has its place, in all three views', () => {
    const every = editor.Blocks.getAll().map((b: any) => String(b.id)).sort();
    expect(every).toContain('mahb-inc-Hero');
    expect(ids().sort()).toEqual(every);
    view('pictures');
    expect(ids().sort()).toEqual(every);
    view('shelf');
    const seen = all('[data-shelf-group]').flatMap((g) => {
      g.click();
      flushSync();
      return ids('[data-shelf] [data-mah-block]');
    });
    expect(seen.sort()).toEqual(every);
  });

  test('built-in elements each have a drawing of their own', () => {
    const drawings = all('[data-group="content"] button svg, [data-group="layout"] button svg').map((s) => s.innerHTML);
    expect(drawings.length).toBeGreaterThan(20);
    expect(new Set(drawings).size).toBe(drawings.length);
  });

  test('the switcher changes the view and it is remembered', () => {
    expect(host.querySelector('[data-elements]')!.getAttribute('data-elements')).toBe('compact');
    host.querySelector<HTMLElement>('[data-view="compact"]')!.click();
    Array.from(document.querySelectorAll<HTMLElement>('.mjml-menu button')).find((b) => b.textContent === 'Pictures')!.click();
    flushSync();
    expect(host.querySelector('[data-elements]')!.getAttribute('data-elements')).toBe('pictures');
    expect(appPreferences.get().elementsView).toBe('pictures');
    expect(all('[data-jump]').map((b) => b.dataset.jump)).toEqual(['content', 'sections', 'cards', 'parts', 'layout', 'code']);
  });

  test('search finds by use, name and group; Enter adds the first', async () => {
    const input = type('cta');
    expect(ids()).toEqual(['mahb-btn']);
    type('feature card');
    expect(ids()).toEqual(['mahb-inc-FeatureCard']);
    type('zzzz');
    expect(host.textContent).toContain('No elements match');
    type('cta');
    const before = editor.getWrapper()!.components().length;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(editor.getWrapper()!.components().length).toBe(before + 1);
    expect(JSON.parse(localStorage.getItem(RECENT_KEY)!).ids).toEqual(['mahb-btn']);
  });

  test('the shelf: a click opens and closes a group, Escape closes, leaving the tab too', () => {
    view('shelf');
    const group = (id: string) => host.querySelector<HTMLElement>(`[data-shelf-group="${id}"]`)!;
    const open = () => all('[data-shelf]').length;
    expect(open()).toBe(0);
    group('cards').click();
    flushSync();
    expect(ids('[data-shelf] [data-mah-block]')).toEqual(['mahb-inc-CardList', 'mahb-inc-FeatureCard']);
    group('cards').click();
    flushSync();
    expect(open()).toBe(0);
    group('code').click();
    flushSync();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(open()).toBe(0);
    group('code').click();
    flushSync();
    panel.hide();
    flushSync();
    expect(open()).toBe(0);
  });

  test('the shelf view lists what the email uses, most used first', () => {
    view('shelf');
    const used = ids().filter((id) => id.startsWith('mahb-inc-'));
    expect(used).toEqual(['mahb-inc-IconStat', 'mahb-inc-Hero']);
  });

  test('a picture shows the component as the project uses it, in its styles, and runs nothing', async () => {
    const previews = createPreviews(editor);
    previews.refresh();
    const of = (tag: string) => listElements(editor).find((i) => i.component?.tag === tag)!;
    const hero = (await previews.get(of('Hero')))!;
    expect(hero.textContent).toContain('Ready to start?');
    const img = hero.querySelector('img')!;
    expect(img.getAttribute('src')).toMatch(/^data:image\/svg/);
    expect(img.hasAttribute('onerror')).toBe(false);
    // The use without Velocity in it, at a phone's size.
    const stat = (await previews.get(of('IconStat')))!;
    expect(stat.querySelector('.big')!.textContent!.trim()).toBe('12');
    expect(stat.querySelector('style')!.textContent).toContain('18px');
    // Kept until the project changes.
    expect(previews.refresh()).toBe(false);
    expect(await previews.get(of('Hero'))).toBe(hero);
    previews.destroy();
  });
});
