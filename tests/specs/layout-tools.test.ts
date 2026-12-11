/**
 * Phase 4: layout tools — per-side borders, show/hide per device, the
 * `mah-box` card, per-device row gaps / column widths / card gaps, and
 * background images picked from the project.
 */
import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { boxCanvasHtml } from '../../src/components/Box';
import { createBinding } from '../../src/inspector/binding';
import { sidedBorderField } from '../../src/inspector/fields';
import { assetSource, imageSourceField, pickImageInto } from '../../src/inspector/imageSource';
import { createDesignPanel } from '../../src/inspector';
import { getResponsive, hiddenTiers, setHidden } from '../../src/responsive';
import { tierRangeQuery, visibilityCss, wrapOutlookHidden } from '../../src/responsive/visibility';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const doc = (body: string) => `<mjml><mj-body>${body}</mj-body></mjml>`;
const one = (editor: Editor, type: string): Component => editor.getWrapper()!.findType(type)[0];

describe('layout tools (phase 4)', () => {
  let editor: Editor;

  beforeEach((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await tick();
    editor.destroy();
  });

  const mjml = () => String(editor.runCommand(cmdGetMjml));
  const html = async () => ((await editor.runCommand(cmdGetMjmlToHtml)) as { html: string }).html;

  describe('per-side borders', () => {
    test('All ⇄ Individual keeps what is drawn', () => {
      editor.setComponents(doc('<mj-section border="2px solid #ff0000"><mj-column><mj-text>A</mj-text></mj-column></mj-section>'));
      const section = one(editor, 'mj-section');
      const field = sidedBorderField(createBinding(editor, section), { attr: 'border' });
      const seg = (v: string) => field.el.querySelector(`[data-value="${v}"]`) as HTMLButtonElement;
      seg('sides').click();
      expect(section.getAttributes()).toMatchObject({
        'border-top': '2px solid #ff0000',
        'border-right': '2px solid #ff0000',
        'border-bottom': '2px solid #ff0000',
        'border-left': '2px solid #ff0000',
      });
      expect(section.getAttributes().border).toBeUndefined();
      section.addAttributes({ 'border-top': '1px dashed #00ff00', 'border-right': '', 'border-left': '' });
      section.removeAttributes(['border-right', 'border-left']);
      seg('all').click();
      expect(section.getAttributes().border).toBe('1px dashed #00ff00');
      expect(section.getAttributes()['border-top']).toBeUndefined();
    });

    test('side borders compile on sections, columns, images and buttons', async () => {
      editor.setComponents(
        doc(`<mj-section border-bottom="1px solid #111111"><mj-column border-left="3px solid #222222">
          <mj-image src="cid:a" border-top="2px solid #333333" />
          <mj-button border-bottom="4px solid #444444">Go</mj-button>
        </mj-column></mj-section>`),
      );
      const out = await html();
      ['border-bottom:1px solid #111111', 'border-left:3px solid #222222', 'border-top:2px solid #333333', 'border-bottom:4px solid #444444'].forEach((css) => expect(out).toContain(css));
    });

    test('the Border section shows the switch only where MJML has side borders', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text>A</mj-text><mj-image src="cid:a" /></mj-column></mj-section>'));
      const host = document.createElement('div');
      document.body.appendChild(host);
      const panel = createDesignPanel(editor, host);
      editor.select(one(editor, 'mj-image'));
      await tick(30);
      expect(host.querySelector('[data-attr="border:sides"]')).toBeTruthy();
      expect(host.querySelectorAll('[data-attr="border-top"]').length).toBe(1);
      editor.select(undefined as any);
      panel.destroy();
      host.remove();
    });
  });

  describe('show / hide per device', () => {
    test('tokens in css-class, toggled per tier', () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text css-class="x">A</mj-text></mj-column></mj-section>'));
      const text = one(editor, 'mj-text');
      setHidden(text, 'mobile', true);
      setHidden(text, 'desktop', true);
      expect(hiddenTiers(text)).toEqual(['mobile', 'desktop']);
      expect(text.getAttributes()['css-class']).toBe('x mah-hide-mobile mah-hide-desktop');
      setHidden(text, 'mobile', false);
      expect(hiddenTiers(text)).toEqual(['desktop']);
    });

    test('tier ranges and CSS', () => {
      const bp = { tablet: 768, desktop: 992 };
      expect(tierRangeQuery('mobile', bp)).toBe('only screen and (max-width: 767px)');
      expect(tierRangeQuery('tablet', bp)).toBe('only screen and (min-width: 768px) and (max-width: 991px)');
      expect(tierRangeQuery('desktop', bp)).toBe('only screen and (min-width: 992px)');
      const css = visibilityCss(['mobile', 'desktop'] as const, bp);
      expect(css).toContain('.mah-hide-mobile');
      expect(css).toContain('display:none !important');
      expect(css).toContain('.mah-hide-desktop { mso-hide:all; }');
      expect(css).not.toContain('mah-hide-tablet');
    });

    test('hidden on Desktop is wrapped away from Outlook where raw markup is allowed', () => {
      const src = '<mj-column><mj-text css-class="mah-hide-desktop">A <b>b</b></mj-text><mj-text>keep</mj-text><mj-image css-class="mah-hide-desktop" src="x" /></mj-column>';
      const out = wrapOutlookHidden(src);
      expect(out).toBe(
        '<mj-column><mj-raw><!--[if !mso]><!--></mj-raw><mj-text css-class="mah-hide-desktop">A <b>b</b></mj-text><mj-raw><!--<![endif]--></mj-raw><mj-text>keep</mj-text><mj-raw><!--[if !mso]><!--></mj-raw><mj-image css-class="mah-hide-desktop" src="x" /><mj-raw><!--<![endif]--></mj-raw></mj-column>',
      );
      // A section's column can't take raw siblings: CSS (mso-hide) only.
      const col = '<mj-section><mj-column css-class="mah-hide-desktop"><mj-text>A</mj-text></mj-column></mj-section>';
      expect(wrapOutlookHidden(col)).toBe(col);
    });

    test('export: media queries per tier, Outlook wrapper, hidden content still in the HTML', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text css-class="mah-hide-mobile">Desktop only</mj-text><mj-text css-class="mah-hide-desktop">Phones only</mj-text></mj-column></mj-section>'));
      const out = await html();
      const bp = getResponsive(editor).getBreakpoints();
      expect(out).toContain(`@media only screen and (max-width: ${bp.tablet - 1}px)`);
      expect(out).toContain(`@media only screen and (min-width: ${bp.desktop}px)`);
      expect(out).toMatch(/<!--\[if !mso\]><!-->[\s\S]*Phones only[\s\S]*<!--<!\[endif\]-->/);
      expect(out).toContain('Desktop only');
      // Round trip: reloading the export absorbs the generated wrapper and CSS (no pile-up).
      const exported = mjml();
      expect(exported.match(/<mj-raw><!--\[if !mso\]><!--><\/mj-raw>/g)).toHaveLength(1);
      editor.setComponents(exported);
      expect(editor.getWrapper()!.findType('mj-raw')).toHaveLength(0);
      expect(editor.getWrapper()!.findType('mj-style')).toHaveLength(0);
      expect(mjml()).toBe(exported);
    });

    test('the inspector toggles devices and never hides on all of them', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text>A</mj-text></mj-column></mj-section>'));
      const text = one(editor, 'mj-text');
      const host = document.createElement('div');
      document.body.appendChild(host);
      const panel = createDesignPanel(editor, host);
      editor.select(text);
      await tick(30);
      const btn = (tier: string) => host.querySelector(`[data-attr="visibility"] [data-value="${tier}"]`) as HTMLButtonElement;
      btn('mobile').click();
      btn('tablet').click();
      btn('desktop').click();
      expect(hiddenTiers(text)).toEqual(['mobile', 'tablet']);
      editor.select(undefined as any);
      panel.destroy();
      host.remove();
    });
  });

  describe('box', () => {
    test('compiles to one table: fill, radius, border, inner padding, stacked content', async () => {
      editor.setComponents(
        doc(`<mj-section><mj-column>
          <mah-box background-color="#f4f6f7" border-radius="8px" border-top="2px solid #000000" inner-padding="20px" padding="0 0 24px">
            <mj-text padding="0">Inside</mj-text>
            <mj-image src="cid:wide" padding="0" />
          </mah-box>
        </mj-column></mj-section>`),
      );
      const out = await html();
      expect(out).toContain('style="width:100%;background-color:#f4f6f7;border-top:2px solid #000000;border-radius:8px;border-collapse:separate;" bgcolor="#f4f6f7"');
      expect(out).toMatch(/class="mah-box-cell" style="padding:20px;border-radius:8px;"/);
      expect(out).toContain('Inside');
      // Content width: 600 − 2×20 inner padding (images size to it).
      expect(out).toMatch(/<img[^>]*width="560"/);
    });

    test('loads in the editor, nests, holds template markers and round-trips', async () => {
      const src = doc(`<mj-section><mj-column>
        <mah-box background-color="#ffffff">
          <!--[vm #if($a)]-->
          <mj-text>Yes</mj-text>
          <!--[vm #end]-->
          <mah-box inner-padding="8px"><mj-text>Nested</mj-text></mah-box>
        </mah-box>
      </mj-column></mj-section>`);
      editor.setComponents(src);
      const boxes = editor.getWrapper()!.findType('mah-box');
      expect(boxes).toHaveLength(2);
      expect(boxes[0].components().map((c: Component) => c.get('type'))).toEqual(['mah-if', 'mah-box']);
      expect(boxes[0].components().at(0).components().map((c: Component) => c.get('type'))).toEqual(['mj-text']);
      const out = await html();
      expect(out).toContain('#if($a)');
      expect(out).not.toContain('<!--[vm');
      const exported = mjml();
      editor.setComponents(exported);
      expect(mjml()).toBe(exported);
    });

    test('canvas markup mirrors the box', () => {
      const html = boxCanvasHtml({ 'background-color': '#eee', 'border-radius': '8px', 'inner-padding': '12px 16px', padding: '0 0 24px' });
      expect(html).toContain('padding:0 0 24px');
      expect(html).toContain('background-color:#eee');
      expect(html).toContain('border-radius:8px;overflow:hidden');
      expect(html).toContain('padding:12px 16px');
      expect(html).toContain('class="mahbox-track"');
    });

    test('inner padding and fill change per device', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mah-box inner-padding="24px"><mj-text>A</mj-text></mah-box></mj-column></mj-section>'));
      const ctrl = getResponsive(editor);
      ctrl.setTierStyle(one(editor, 'mah-box'), ctrl.overrideTiers()[0], { 'inner-padding': '8px', 'background-color': '#abcdef' });
      const out = await html();
      expect(out).toMatch(/\.mjr-c\d+ > table > tbody > tr > td \{ padding: 8px !important; \}/);
      expect(out).toMatch(/\.mjr-c\d+ > table \{ background-color: #abcdef !important; \}/);
    });

    test('the Box block is available', () => {
      expect(editor.Blocks.get('mah-box')).toBeTruthy();
    });
  });

  describe('per-device rows and cards', () => {
    test('row gap and a column width change per tier', async () => {
      editor.setComponents(
        doc('<mj-section><mj-column><mah-row gap="24px"><mj-column><mj-text>A</mj-text></mj-column><mj-column><mj-text>B</mj-text></mj-column></mah-row></mj-column></mj-section>'),
      );
      const ctrl = getResponsive(editor);
      const tier = ctrl.overrideTiers()[0];
      const cells = editor.getWrapper()!.findType('mj-column').filter((c) => c.parent()?.get('type') === 'mah-row');
      ctrl.setTierStyle(one(editor, 'mah-row'), tier, { gap: '8px' });
      ctrl.setTierStyle(cells[0], tier, { width: '30%' });
      const out = await html();
      expect(out).toMatch(/td\.mahr-gap \{ width: 8px !important; min-width: 8px !important; \}/);
      expect(out).toMatch(/td\.mahr-col0 \{ width: 30% !important; \}/);
      expect(out).not.toMatch(/\{\s+\}/);
    });

    test('stacking on a tier uses that tier’s gap', async () => {
      editor.setComponents(
        doc('<mj-section><mj-column><mah-row gap="24px"><mj-column><mj-text>A</mj-text></mj-column><mj-column><mj-text>B</mj-text></mj-column></mah-row></mj-column></mj-section>'),
      );
      const ctrl = getResponsive(editor);
      ctrl.setTierStyle(one(editor, 'mah-row'), ctrl.overrideTiers()[0], { layout: 'stack', gap: '12px' });
      const out = await html();
      expect(out).toMatch(/td\.mahr-gap \{ display: block !important;[^}]*height: 12px !important;/);
    });

    test('icon card gap per tier', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-icon-card icon-position="left" gap="16px"><mj-image src="cid:i" width="40px" /><mj-text>T</mj-text></mj-icon-card></mj-column></mj-section>'));
      const ctrl = getResponsive(editor);
      ctrl.setTierStyle(one(editor, 'mj-icon-card'), ctrl.overrideTiers()[0], { gap: '4px' });
      const out = await html();
      expect(out).toMatch(/td\.mjic-icon \{[^}]*padding:0 4px 0 0 !important;/);
    });
  });

  describe('background images', () => {
    test('project images go in as cid:, URLs as they are; position compiles', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text>A</mj-text></mj-column></mj-section>'));
      const section = one(editor, 'mj-section');
      expect(assetSource({ get: (k: string) => (k === 'mjwsPath' ? 'assets/img/Hero.jpg' : undefined) })).toBe('cid:Hero');
      expect(assetSource({ getSrc: () => 'https://x.test/a.png', get: () => undefined })).toBe('https://x.test/a.png');
      const run = jest.spyOn(editor, 'runCommand').mockImplementation(((_: string, opts: any) => opts.select({ get: (k: string) => (k === 'mjwsPath' ? 'assets/bg.png' : undefined) }, false)) as any);
      pickImageInto(editor, section, 'background-url');
      run.mockRestore();
      expect(section.getAttributes()['background-url']).toBe('cid:bg');
      const field = imageSourceField(editor, section, undefined, 'background-url');
      expect((field.el.querySelector('input') as HTMLInputElement).value).toBe('cid:bg');
      section.addAttributes({ 'background-position': 'bottom right', 'background-size': 'cover' });
      const out = await html();
      expect(out).toMatch(/background-position:(bottom right|right bottom)/);
      expect(out).toContain('cid:bg');
    });
  });
});
