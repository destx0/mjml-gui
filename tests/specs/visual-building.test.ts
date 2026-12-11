/**
 * Phase 3: building production emails visually — body gutter, element
 * defaults, lang/dir, custom fonts, per-device column/dot/button/text values,
 * presets with per-device values, social links, editable dots, image aspect
 * ratio, rich text (brand swatches, clear formatting, list spacing) and data
 * tokens.
 */
import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { dotLabel, setDotLabel } from '../../src/components/Dot';
import { commitImageSize, ownImageHeight, setImageSize } from '../../src/components/IconCard';
import { createDesignPanel } from '../../src/inspector';
import { addMjFont, elementDefaultsBinding, listMjFonts, removeMjFont, setDocumentAttr } from '../../src/inspector/emailSettings';
import { captureStyle, updatePresetFromSelection } from '../../src/inspector/library';
import { parseSocialName, socialName } from '../../src/inspector/socialSection';
import { Preset, presetsMeta, presetsToClasses, setLibraryActions, setLibraryContext } from '../../src/library/context';
import { getOverrides, getResponsive } from '../../src/responsive';
import { TEXT_SWATCHES, clearFormatting, listGapOf, setListGap, textSwatches } from '../../src/richText';
import { setTemplateDataStore } from '../../src/templating';
import { dataPaths, scenarioPaths } from '../../src/templating/tokens';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const doc = (body: string, head = '') => `<mjml>${head ? `<mj-head>${head}</mj-head>` : ''}<mj-body>${body}</mj-body></mjml>`;
const one = (editor: Editor, type: string): Component => editor.getWrapper()!.findType(type)[0];

describe('visual building (phase 3)', () => {
  let editor: Editor;

  beforeEach((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await tick();
    setLibraryActions(null, editor);
    setLibraryContext({}, editor);
    setTemplateDataStore(null, editor);
    editor.destroy();
  });

  const mjml = () => String(editor.runCommand(cmdGetMjml));
  const html = async () => ((await editor.runCommand(cmdGetMjmlToHtml)) as { html: string }).html;

  describe('email settings', () => {
    test('element defaults write <mj-attributes> tags and compile', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text>Hi</mj-text></mj-column></mj-section>'));
      elementDefaultsBinding(editor, 'mj-text').set({ color: '#123456', 'font-size': '15px' });
      expect(mjml()).toMatch(/<mj-attributes>[\s\S]*<mj-text[^>]*color="#123456"[^>]*>/);
      expect(await html()).toMatch(/color:#123456/);
      elementDefaultsBinding(editor, 'mj-text').set({ color: '' });
      expect(mjml()).not.toContain('#123456');
    });

    test('lang and dir go on <mjml> and into the exported <html>', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text>Hi</mj-text></mj-column></mj-section>'));
      setDocumentAttr(editor, 'lang', 'de');
      setDocumentAttr(editor, 'dir', 'rtl');
      expect(mjml()).toMatch(/<mjml[^>]*lang="de"/);
      expect(mjml()).toMatch(/<mjml[^>]*dir="rtl"/);
      const out = await html();
      expect(out).toMatch(/<html[^>]*lang="de"/);
      expect(out).toMatch(/<html[^>]*dir="rtl"/);
    });

    test('custom <mj-font> entries can be added and removed', () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text>Hi</mj-text></mj-column></mj-section>'));
      addMjFont(editor, 'Inter', 'https://fonts.googleapis.com/css2?family=Inter');
      expect(listMjFonts(editor)).toEqual([{ name: 'Inter', href: 'https://fonts.googleapis.com/css2?family=Inter' }]);
      expect(mjml()).toContain('<mj-font name="Inter"');
      removeMjFont(editor, 'Inter');
      expect(listMjFonts(editor)).toEqual([]);
    });

    test('the body gutter (padding) is editable per device', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text>Hi</mj-text></mj-column></mj-section>'));
      const host = document.createElement('div');
      document.body.appendChild(host);
      const panel = createDesignPanel(editor, host);
      editor.select(undefined as any);
      await tick(30);
      expect(host.querySelector('[data-attr="padding"]')).toBeTruthy();
      expect(host.textContent).toContain('Document');
      panel.destroy();
      host.remove();
    });
  });

  describe('per-device values', () => {
    test('column padding, fill and radius override per tier in the export CSS', async () => {
      editor.setComponents(doc('<mj-section><mj-column padding="8px" background-color="#ffffff"><mj-text>A</mj-text></mj-column></mj-section>'));
      const col = one(editor, 'mj-column');
      const ctrl = getResponsive(editor);
      const tier = ctrl.overrideTiers()[0];
      ctrl.setTierStyle(col, tier, { 'padding-left': '24px', 'background-color': '#eeeeee', 'border-radius': '12px', 'inner-background-color': '#f0f0f0' });
      const out = await html();
      const media = (out.match(/@media[^{]*\{[\s\S]*?\}\s*\}/g) || []).join('\n');
      expect(media).toMatch(/padding-left:\s*24px/);
      expect(media).toMatch(/background-color:\s*#eeeeee/);
      expect(media).toMatch(/border-radius:\s*12px/);
      expect(media).toMatch(/#f0f0f0/);
    });

    test('dot width, button align and text height have responsive targets', async () => {
      const { RESPONSIVE_TARGETS } = await import('../../src/responsive/targets');
      const attrs = (type: string) => Object.keys((RESPONSIVE_TARGETS as any)[type] || {});
      expect(attrs('mah-dot')).toEqual(expect.arrayContaining(['width', 'padding']));
      expect(attrs('mj-button')).toEqual(expect.arrayContaining(['align', 'border']));
      expect(attrs('mj-text')).toContain('height');
      expect(attrs('mj-column')).toEqual(expect.arrayContaining(['padding', 'padding-top', 'background-color', 'border-radius', 'inner-background-color', 'inner-border-radius']));
    });

    test('image size: width and a fixed height change together, as one undo step', () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-image src="cid:hero" width="200px" height="100px" /></mj-column></mj-section>'));
      const img = one(editor, 'mj-image');
      const ctrl = getResponsive(editor);
      const base = ctrl.baseTier();
      expect(ownImageHeight(editor, img, base)).toBe(100);
      commitImageSize(editor, img, base, { width: 300, height: 150 }, { width: 200, height: 100 });
      expect(img.getAttributes()).toMatchObject({ width: '300px', height: '150px' });
      const tier = ctrl.overrideTiers()[0];
      setImageSize(editor, img, tier, { width: 120, height: 60 });
      expect(getOverrides(img)[tier]).toMatchObject({ width: '120px', height: '60px' });
      setImageSize(editor, img, tier, { width: null, height: null });
      expect(getOverrides(img)[tier] || {}).toEqual({});
      // A non-px height (auto) never scales.
      img.addAttributes({ height: 'auto' });
      expect(ownImageHeight(editor, img, base)).toBeNull();
    });

    test('images: full width on mobile and link target', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-image src="cid:hero" fluid-on-mobile="true" href="https://x.test" target="_self" /></mj-column></mj-section>'));
      const out = await html();
      expect(out).toContain('target="_self"');
      expect(out).toMatch(/mj-full-width-mobile/);
      const traits = one(editor, 'mj-image').getTraits().map((t: any) => t.get('name'));
      expect(traits).toContain('target');
    });
  });

  describe('inspector', () => {
    const fieldsFor = async (cmp: Component) => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const panel = createDesignPanel(editor, host);
      editor.select(cmp);
      await tick(30);
      const attrs = Array.from(host.querySelectorAll('[data-attr]')).map((el) => el.getAttribute('data-attr')!);
      return { host, attrs, done: () => (editor.select(undefined as any), panel.destroy(), host.remove()) };
    };
    const dupes = (list: string[]) => list.filter((a, i) => list.indexOf(a) !== i);

    test('rows and their columns show each field once', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mah-row gap="12px"><mj-column sizing="hug"><mj-text>a</mj-text></mj-column><mj-column><mj-text>b</mj-text></mj-column></mah-row></mj-column></mj-section>'));
      for (const cmp of [one(editor, 'mah-row'), editor.getWrapper()!.findType('mj-column').find((c) => c.parent()?.get('type') === 'mah-row')!]) {
        const { attrs, done } = await fieldsFor(cmp);
        done();
        expect(dupes(attrs)).toEqual([]);
      }
    });

    test('a dot has a Label field that edits its badge text', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mah-dot background-color="#e00">3</mah-dot></mj-column></mj-section>'));
      const dot = one(editor, 'mah-dot');
      expect(dotLabel(dot)).toBe('3');
      const { host, done } = await fieldsFor(dot);
      const input = host.querySelector('[data-attr="dot-label"] input') as HTMLInputElement;
      expect(input.value).toBe('3');
      input.value = 'New';
      input.dispatchEvent(new Event('change'));
      expect(dotLabel(dot)).toBe('New');
      expect(mjml()).toMatch(/<mah-dot[^>]*>New<\/mah-dot>/);
      setDotLabel(dot, '');
      expect(dotLabel(dot)).toBe('');
      done();
    });

    test('social links: direct by default, share as an option; inner padding', async () => {
      expect(parseSocialName('facebook-noshare')).toEqual({ network: 'facebook', share: false });
      expect(parseSocialName('facebook')).toEqual({ network: 'facebook', share: true });
      expect(socialName('x', false)).toBe('x-noshare');
      expect(socialName('custom', false)).toBe('custom');
      editor.setComponents(doc('<mj-section><mj-column><mj-social inner-padding="4px 8px"><mj-social-element name="linkedin-noshare" href="https://linkedin.com/company/acme">In</mj-social-element></mj-social></mj-column></mj-section>'));
      const out = await html();
      expect(out).toContain('href="https://linkedin.com/company/acme"');
      expect(out).not.toContain('sharing/share-offsite');
      expect(out).toMatch(/padding:4px 8px/);
    });

    test('the social group block has no Google+ and links directly', async () => {
      const block = editor.Blocks.get('mj-social-group');
      const content = JSON.stringify(block?.get('content'));
      expect(content).not.toMatch(/google/i);
      expect(content).toContain('-noshare');
    });
  });

  describe('presets', () => {
    const saved: Preset[] = [];
    const useActions = () => {
      saved.length = 0;
      setLibraryActions(
        {
          savePreset: async (p) => void saved.push(p),
          deletePreset: async () => undefined,
          globalPresets: async () => [],
          usePreset: async () => undefined,
        },
        editor,
      );
    };

    test('capture takes base values and per-device overrides', () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text color="#ff0000" href="x">Hi</mj-text></mj-column></mj-section>'));
      const text = one(editor, 'mj-text');
      const ctrl = getResponsive(editor);
      const tier = ctrl.overrideTiers()[0];
      ctrl.setTierStyle(text, tier, { 'font-size': '20px' });
      const captured = captureStyle(editor, text);
      expect(captured.attrs).toEqual({ color: '#ff0000' });
      expect(captured.tiers[tier]).toEqual({ 'font-size': '20px' });
    });

    test('update preset from selection folds own values in, then clears them', async () => {
      const card: Preset = { name: 'card', attrs: { 'background-color': '#ffffff', padding: '16px' } };
      setLibraryContext({ presets: presetsToClasses([card]), presetMeta: presetsMeta([card]) }, editor);
      useActions();
      editor.setComponents(doc('<mj-section><mj-column mj-class="card" padding="24px"><mj-text>Hi</mj-text></mj-column></mj-section>'));
      const col = one(editor, 'mj-column');
      const ctrl = getResponsive(editor);
      const tier = ctrl.overrideTiers()[0];
      ctrl.setTierStyle(col, tier, { padding: '32px' });
      await updatePresetFromSelection(editor, col, 'card');
      expect(saved).toHaveLength(1);
      expect(saved[0].attrs).toEqual({ 'background-color': '#ffffff', padding: '24px' });
      expect(saved[0].tiers?.[tier]).toEqual({ padding: '32px' });
      expect(saved[0].mode).toBe(ctrl.getMode() === 'mobile-first' ? undefined : ctrl.getMode());
      expect(col.getAttributes().padding).toBeUndefined();
      expect(col.getAttributes()['mj-class']).toBe('card');
      expect(getOverrides(col)[tier]?.padding).toBeUndefined();
    });
  });

  describe('rich text', () => {
    test('swatches come from the project brand colors, else neutrals', () => {
      expect(textSwatches(editor)).toEqual(TEXT_SWATCHES);
      setLibraryContext({ brandColors: ['#28465f', '#e35205', 'nope'] }, editor);
      expect(textSwatches(editor)).toEqual(['#28465f', '#e35205', '#ffffff', '#000000']);
    });

    test('list item spacing: margin on every item but the last', () => {
      const ul = document.createElement('ul');
      ul.innerHTML = '<li>a</li><li>b</li><li>c</li>';
      setListGap(ul, 8);
      expect(Array.from(ul.children).map((li) => (li as HTMLElement).style.marginBottom)).toEqual(['8px', '8px', '0px']);
      expect(listGapOf(ul)).toBe(8);
      setListGap(ul, 0);
      expect(ul.innerHTML).toBe('<li>a</li><li>b</li><li>c</li>');
    });

    test('clear formatting keeps text, links and lists', () => {
      const el = document.createElement('div');
      el.innerHTML = '<p style="color:red"><b>Bold</b> <span style="font-size:20px">big</span> <a href="https://x.test" style="color:blue"><u>link</u></a></p><ul style="margin:0"><li><i>item</i></li></ul>';
      clearFormatting(el);
      expect(el.innerHTML).toBe('<p>Bold big <a href="https://x.test">link</a></p><ul style="margin:0"><li>item</li></ul>');
    });
  });

  describe('tokens', () => {
    test('data paths of sample data (lists stop at the list)', () => {
      expect(dataPaths({ lead: { FirstName: 'A', tier: { name: 'Gold' } }, items: [{ a: 1 }], 'bad key': 1 })).toEqual(['lead.FirstName', 'lead.tier.name', 'items']);
    });

    test('Insert token reads paths from every Data tab scenario', async () => {
      const text = JSON.stringify({ $active: 'A', $scenarios: { A: { lead: { FirstName: 'Ann' } }, B: { lead: { FirstName: 'Bo', Plan: 'Gold' }, offers: [] } } });
      setTemplateDataStore({ load: async () => text, save: async () => undefined, key: () => 'k' }, editor);
      expect(await scenarioPaths(editor)).toEqual(['lead.FirstName', 'lead.Plan', 'offers']);
    });
  });
});
