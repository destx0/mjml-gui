/**
 * Design panel tools: property search, Elements search, named conditions,
 * looks for new blocks, list props, several blocks → one component, recent
 * colors, highlight and alignment, email-wide link and phone text settings.
 */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetHtml, cmdGetSource } from '../../src/commands';
import { createDesignPanel } from '../../src/inspector';
import { rememberColor, recentColors } from '../../src/inspector/recentColors';
import { matchesWords, searchWords } from '../../src/inspector/panelSearch';
import { setLibraryActions } from '../../src/library/context';
import { projectSettings, setProjectSettings } from '../../src/library/projectSettings';
import { loadMahSource } from '../../src/mah/editor';
import { applyBlockDefaults, lookOf } from '../../src/mah/editor/blockDefaults';
import { blockWords } from '../../src/mah/editor/blocks';
import { canvasCss } from '../../src/mah/editor/canvas';
import { conditionBadges, conditionOf, setCondition } from '../../src/mah/editor/conditions';
import { createMahComponentFrom, extractRange, mahSourceOf } from '../../src/mah/editor/extract';
import { alignSelection } from '../../src/richText';
import { createDataTree } from '../../src/templating/dataTree';

const MAH = `<body class="email" link-hover="#ff0000" link-underline="hover" phone-text="16">
  <section>
    <p style="font-size: 14px; line-height: 20px;">Hello <a href="https://a.com/">there</a></p>
    <btn href="https://a.com/" class="cta" style="background-color: #112233; border-radius: 6px;">Go</btn>
    <p>Bye</p>
  </section>
</body>
`;
const FEATURES = `<table class="features">
  <each>
    <tr>
      <td>{{title}}</td>
    </tr>
  </each>
  <tr>
    <td><slot /></td>
  </tr>
</table>
`;

const frame = () => new Promise((r) => setTimeout(r, 60));

describe('design tools', () => {
  let editor: Editor;
  const open = (src: string, files: Record<string, string> = {}) => loadMahSource(editor, { path: 'emails/T.mah', src, files });
  const source = () => String(editor.Commands.run(cmdGetSource));
  const byTag = (tag: string, n = 0): Component => {
    const out: Component[] = [];
    editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === tag && out.push(c)));
    return out[n];
  };

  beforeEach(() => new Promise<void>((done) => {
    localStorage.clear();
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));
  afterEach(() => editor.destroy());

  describe('property search', () => {
    const mount = async (cmp: Component) => {
      const host = document.body.appendChild(document.createElement('div'));
      const panel = createDesignPanel(editor, host);
      editor.select(cmp);
      panel.render();
      await frame();
      const input = host.querySelector<HTMLInputElement>('.mjf-find input')!;
      const type = (q: string) => {
        input.value = q;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return Array.from(host.querySelectorAll('.mjf-row[data-hit]')).flatMap((r) => Array.from(r.querySelectorAll('[data-attr]')).map((n) => n.getAttribute('data-attr')));
      };
      return { host, panel, type };
    };

    test('words start words, whatever the spelling', () => {
      expect(matchesWords('style:background-color', searchWords('back col'))).toBe(true);
      expect(matchesWords('Text color', searchWords('colour'))).toBe(true);
      expect(matchesWords('Text color', searchWords('ext'))).toBe(false);
    });

    test('keeps only the fields that match, and gives every other CSS property one', async () => {
      open(MAH);
      const { host, panel, type } = await mount(byTag('btn'));
      expect(type('radius').join()).toContain('radius');
      expect(host.querySelectorAll('.mjf-row[data-miss]').length).toBeGreaterThan(3);
      // No field of its own: one under "More CSS", and it edits the block.
      expect(type('text-shadow')).toEqual(['style:text-shadow']);
      const field = host.querySelector<HTMLInputElement>('[data-attr="style:text-shadow"] input')!;
      field.value = '1px 1px 0 #000';
      field.dispatchEvent(new Event('change', { bubbles: true }));
      expect(source()).toContain('text-shadow:1px 1px 0 #000');
      type('zzzz');
      expect(host.textContent).toContain('Nothing here is called “zzzz”');
      type('');
      expect(host.querySelector('[data-miss]')).toBeNull();
      panel.destroy();
      host.remove();
    });

    test('Elements finds a block by what it is for', () => {
      open(MAH, { 'components/IconCard.mah': '<p>{{title}}</p>' });
      const hit = (q: string) => editor.Blocks.getAll().filter((b: any) => String(b.id).startsWith('mahb-') && matchesWords(blockWords(b), searchWords(q))).map((b: any) => b.get('label'));
      expect(hit('cta').join()).toMatch(/Button/);
      expect(hit('hr').length).toBeGreaterThan(0);
    });
  });

  test('sample data: search keeps the matching keys and their groups', () => {
    const tree = createDataTree({ onChange: () => undefined });
    tree.set({ lead: { firstName: 'Ann', city: 'Oslo' }, total: 5 }, true);
    const keys = () => Array.from(tree.el.querySelectorAll('[data-path]')).map((n) => JSON.parse((n as HTMLElement).dataset.path!).join('.'));
    tree.filter('oslo');
    expect(keys()).toEqual(['lead', 'lead.city']);
    tree.filter('nothing');
    expect(tree.el.textContent).toContain('No key or value');
    tree.filter('');
    expect(keys()).toEqual(['lead', 'lead.firstName', 'lead.city', 'total']);
  });

  describe('named conditions', () => {
    test('wrap one block, change, and take away', () => {
      open(MAH);
      setProjectSettings(editor, { conditions: [{ name: 'VIP', code: '$lead.tier == "vip"' }] });
      const btn = byTag('btn');
      setCondition(editor, btn, '$lead.tier == "vip"');
      expect(source()).toMatch(/#if\(\$lead\.tier == "vip"\)\s*<btn[\s\S]*?<\/btn>\s*#end/);
      expect(conditionOf(byTag('btn'))).toBe('$lead.tier == "vip"');
      expect(conditionOf(byTag('p'))).toBe('');
      expect(conditionBadges(editor).map((b) => b.label)).toEqual(['VIP']);
      setCondition(editor, byTag('btn'), '$x');
      expect(conditionBadges(editor).map((b) => b.label)).toEqual([]);
      setCondition(editor, byTag('btn'), '');
      expect(source()).toBe(MAH);
    });
  });

  test('new blocks take the look the project keeps for their kind', () => {
    open(MAH);
    const look = lookOf(byTag('btn'));
    expect(look).toEqual({ class: 'cta', style: 'background-color:#112233;border-radius:6px' });
    setProjectSettings(editor, { defaults: { btn: look } });
    const added = byTag('section').append({ type: 'mahl-btn', mahTag: 'btn', mahAttrs: [{ name: 'href', value: 'https://b.com' }], components: [{ type: 'textnode', content: 'New' }] } as any)[0];
    applyBlockDefaults(editor, added, 'mahb-button');
    expect(source()).toMatch(/<btn[^>]*href="https:\/\/b\.com"[^>]*border-radius:\s?6px/);
    expect(Object.keys(projectSettings(editor).defaults)).toEqual(['btn']);
  });

  test('a component’s list: items edited on the panel, slot content kept', async () => {
    open('<body>\n  <Features>\n    <item title="One" />\n    <item title="Two" />\n    <p>In the slot</p>\n  </Features>\n</body>\n', { 'components/Features.mah': FEATURES });
    const before = source();
    expect(before).toContain('<item title="One" />');
    expect(before).toContain('In the slot');
    const host = document.body.appendChild(document.createElement('div'));
    const panel = createDesignPanel(editor, host);
    let use!: Component;
    editor.getWrapper()!.onAll((c) => void (c.get('type') === 'mahl-include' && (use = c)));
    editor.select(use);
    panel.render();
    await frame();
    const field = Array.from(host.querySelectorAll<HTMLInputElement>('.mah-items :is(input, textarea)')).find((i) => i.value === 'Two')!;
    field.value = 'Second';
    field.dispatchEvent(new Event('change', { bubbles: true }));
    expect(source()).toContain('<item title="Second" />');
    expect(source()).toContain('In the slot');
    panel.destroy();
    host.remove();
  });

  test('several blocks become one component', async () => {
    open(MAH);
    const made: Record<string, string> = {};
    setLibraryActions({ createMahComponent: async (name: string, src: string) => ((made[name] = src), `${name}.mah`) } as any, editor);
    const list = [byTag('btn'), byTag('p')];
    expect(extractRange(list)?.map((c) => c.get('mahTag'))).toEqual(['p', 'btn']);
    expect(mahSourceOf(editor, extractRange(list)!)).toMatch(/^<p[\s\S]*<btn/);
    await createMahComponentFrom(editor, list, 'Intro');
    expect(made.Intro).toMatch(/^<p[\s\S]*<\/btn>/);
    expect(source()).toMatch(/<section>\s*<Intro \/>\s*<p>Bye<\/p>/);
    // An #if without its #end is never cut in two.
    open('<body>\n  #if($a)\n  <p>One</p>\n  #end\n  <p>Two</p>\n</body>\n');
    const all = editor.getWrapper()!.components().models;
    expect(extractRange([all[1], all[3]])).toBeUndefined();
    expect(extractRange([all[0], all[3]])?.length).toBe(4);
  });

  test('recent colors: newest first, once each, only real colors', () => {
    ['#ABC', '#112233', '$brand', 'transparent', '#aabbcc'].forEach(rememberColor);
    expect(recentColors()).toEqual(['#aabbcc', '#112233']);
  });

  test('align: the paragraphs selected, else the text itself; again takes it away', () => {
    open(MAH);
    const p = byTag('p');
    editor.select(p);
    const el = document.body.appendChild(document.createElement('div'));
    el.innerHTML = 'plain';
    const rte = { el, doc: document };
    alignSelection(editor, rte, 'center');
    expect(source()).toContain('text-align:center');
    alignSelection(editor, rte, 'center');
    expect(source()).not.toContain('text-align');
    el.remove();
  });

  test('the canvas shows the email-wide link and phone text settings', async () => {
    open(MAH, { 'styles/system.css': '.small { font-size: 14px; line-height: 21px; } .big { font-size: 20px; }' });
    const css = canvasCss(editor);
    expect(css).toMatch(/a \{ text-decoration: none; \}/);
    expect(css).toMatch(/:hover \{ color: #ff0000 !important; text-decoration: underline !important; \}/);
    expect(css).toMatch(/\.small:not\([^)]*\) \{\s*font-size: 16px !important;\s*line-height: 24px !important/);
    expect(css).not.toContain('.big:not');
    const html = (await editor.Commands.run(cmdGetHtml)).html as string;
    expect(html).toMatch(/\.mah-link:hover/);
    expect(html).toMatch(/font-size:\s*16px\s*!important/);
  });
});
