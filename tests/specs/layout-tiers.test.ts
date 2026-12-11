import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { getResponsive } from '../../src/responsive';
import { tierRules } from '../../src/responsive/css';
import { supportsResponsiveProperty } from '../../src/responsive/targets';
import { cardPositionAt } from '../../src/components/IconCard';
import { cardLayoutHtml, cardSettings } from '../../src/components/iconCardMjml';

const meta = (overrides: Record<string, any>, mode = 'desktop-first') =>
  `<mj-head><mj-style>/* grapesjs-mjml:responsive ${JSON.stringify({
    mode,
    breakpoints: mode === 'desktop-first' ? { tablet: 768, desktop: 992 } : { tablet: 480, desktop: 768 },
    overrides,
  })} */</mj-style></mj-head>`;

const two = `<mj-column><mj-text>Left</mj-text></mj-column><mj-column><mj-text>Right</mj-text></mj-column>`;

describe('per-tier layout (M5)', () => {
  let editor: Editor;

  beforeEach((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  const compile = async (mjml: string) => {
    editor.setComponents(mjml);
    const { html, errors } = (await editor.runCommand(cmdGetMjmlToHtml)) as { html: string; errors: any[] };
    expect(errors || []).toEqual([]);
    return html;
  };
  const find = (type: string) => {
    let found: Component | undefined;
    editor.getWrapper()!.forEachChild((cmp: Component) => {
      if (!found && cmp.get('type') === type) found = cmp;
    });
    return found as Component;
  };

  test('a stacked row is one table row per column (Outlook stacks it too)', async () => {
    const html = await compile(`<mjml><mj-body><mj-section><mj-column><mah-row layout="stack" gap="10px">${two}</mah-row></mj-column></mj-section></mj-body></mjml>`);
    expect(html).toMatch(/<tr class="mahr-r mahr-r0"><td class="mahr-col mahr-col0"[^>]*width="100%"/);
    expect(html).toContain('<tr class="mahr-gr"><td class="mahr-gap" style="height:10px;');
    expect(html).toMatch(/<tr class="mahr-r mahr-r1">/);
    expect(html).not.toContain('mahr-l-');
  });

  test('stacked on Desktop, side by side from Tablet down: the row writes its own CSS', async () => {
    const html = await compile(
      `<mjml>${meta({ 'mjr-h': { tablet: { layout: 'row' } } })}<mj-body><mj-section><mj-column><mah-row layout="stack" css-class="mjr-h">${two}</mah-row></mj-column></mj-section></mj-body></mjml>`,
    );
    expect(html).toMatch(/@media only screen and \(max-width:991px\) \{ table\.mahr-layout\.mahr-l-mjr-[\w-]+ > tbody \{ display: table !important;/);
    expect(html).toMatch(/tr\.mahr-r0 \{ display: table-cell !important; width: 50% !important;/);
    expect(html).toMatch(/tr\.mahr-r > td\.mahr-col \{ display: block !important; width: 100% !important;/);
    // The class rides on the layout table (not where padding rules land).
    expect(html).toMatch(/<table class="mahr-layout mahr-l-mjr-[\w-]+"/);
  });

  test('side by side, stacked on Tablet, side by side again on Mobile', async () => {
    const html = await compile(
      `<mjml>${meta({ 'mjr-r': { tablet: { layout: 'stack' }, mobile: { layout: 'row' } } })}<mj-body><mj-section><mj-column><mah-row css-class="mjr-r">${two}</mah-row></mj-column></mj-section></mj-body></mjml>`,
    );
    expect(html).toMatch(/max-width:991px\) \{ table\.mahr-layout\.mahr-l-mjr-[\w-]+ \{ width: 100% !important; \} [^}]*td\.mahr-col \{ display: block !important;/);
    expect(html).toMatch(/max-width:767px\) \{ [^}]*td\.mahr-col \{ display: table-cell !important; max-width: none !important; \}/);
    expect(html).toMatch(/td\.mahr-col0 \{ width: 50% !important; \}/);
  });

  test('mobile-first files: the switch uses min-width queries', async () => {
    const html = await compile(
      `<mjml>${meta({ 'mjr-m': { tablet: { layout: 'row' } } }, 'mobile-first')}<mj-body><mj-section><mj-column><mah-row layout="stack" css-class="mjr-m">${two}</mah-row></mj-column></mj-section></mj-body></mjml>`,
    );
    expect(html).toMatch(/@media only screen and \(min-width:480px\) \{ table\.mahr-layout/);
  });

  test('a row whose columns all hug is placed by align', async () => {
    const hug = `<mj-column sizing="hug"><mj-text>A</mj-text></mj-column><mj-column sizing="hug"><mj-text>B</mj-text></mj-column>`;
    const centered = await compile(`<mjml><mj-body><mj-section><mj-column><mah-row align="center">${hug}</mah-row></mj-column></mj-section></mj-body></mjml>`);
    expect(centered).toContain('cellspacing="0" align="center" style="width:auto;margin:0 auto;');
    const right = await compile(`<mjml><mj-body><mj-section><mj-column><mah-row align="right">${hug}</mah-row></mj-column></mj-section></mj-body></mjml>`);
    expect(right).toContain('style="width:auto;margin:0 0 0 auto;');
    // A filling column takes the row: align has nothing to place.
    const fill = await compile(`<mjml><mj-body><mj-section><mj-column><mah-row align="center">${two}</mah-row></mj-column></mj-section></mj-body></mjml>`);
    expect(fill).not.toContain('width:auto;margin:0 auto;');
  });

  test('section max-width, body gutter and an element class next to its text style', async () => {
    const html = await compile(
      `<mjml><mj-head><mj-attributes><mj-class name="big" css-class="mah-big" font-size="30px" /></mj-attributes></mj-head><mj-body padding="0 8px" css-class="outer"><mj-section max-width="1280px"><mj-column><mj-text mj-class="big" css-class="mine">Hi</mj-text></mj-column></mj-section></mj-body></mjml>`,
    );
    expect(html).toMatch(/<div[^>]*role="article"[^>]*class="outer"[^>]*padding:0 8px;/);
    expect(html).toContain('max-width:1280px');
    // Outlook's fixed table keeps the body width.
    expect(html).toContain('style="width:600px;" width="600"');
    expect(html).toContain('class="mah-big mine"');
  });

  test('icon below the content', () => {
    const layout = cardLayoutHtml(cardSettings({ 'icon-position': 'bottom', gap: '12px' }), '<tr><td>I</td></tr>', '<tr><td>B</td></tr>');
    expect(layout.indexOf('mjic-rb')).toBeLessThan(layout.indexOf('mjic-ri'));
    expect(layout).toContain('<td class="mjic-icon" style="padding-top:12px;">');
  });

  test('icon card: left on Desktop, on top from Tablet down; compiled and on the canvas', async () => {
    const card = `<mj-icon-card icon-position="left" gap="16px" css-class="mjr-k"><mj-image src="a.png" width="40px" padding="0" /><mj-text>Body</mj-text></mj-icon-card>`;
    const html = await compile(`<mjml>${meta({ 'mjr-k': { tablet: { 'icon-position': 'top' } } })}<mj-body><mj-section><mj-column>${card}</mj-column></mj-section></mj-body></mjml>`);
    expect(html).toMatch(/max-width:991px\) \{ [^@]*td\.mjic-icon \{ display:table-header-group !important;/);
    expect(html).toMatch(/td\.mjic-icon > table \{ margin:0 0 16px 0 !important; \}/);
    expect(html).toMatch(/<table class="mjic-layout mjic-l-mjr-[\w-]+"/);

    const cmp = find('mj-icon-card');
    const ctrl = getResponsive(editor);
    expect(cardPositionAt(editor, cmp, 'desktop')).toBe('left');
    expect(cardPositionAt(editor, cmp, 'tablet')).toBe('top');
    expect(cardPositionAt(editor, cmp, 'mobile')).toBe('top');
    ctrl.setTierStyle(cmp, 'mobile', { 'icon-position': 'bottom' });
    const again = (await editor.runCommand(cmdGetMjmlToHtml)) as { html: string };
    expect(again.html).toMatch(/max-width:767px\) \{ [^@]*td\.mjic-icon \{ display:table-footer-group !important;/);
  });

  test('stacked icon card → side by side on a tier', async () => {
    const card = `<mj-icon-card icon-position="bottom" gap="8px" css-class="mjr-s"><mj-image src="a.png" width="40px" padding="0" /><mj-text>Body</mj-text></mj-icon-card>`;
    const html = await compile(`<mjml>${meta({ 'mjr-s': { mobile: { 'icon-position': 'left' } } })}<mj-body><mj-section><mj-column>${card}</mj-column></mj-section></mj-body></mjml>`);
    // Content is first in the markup: right-to-left puts the icon on the left.
    expect(html).toMatch(/max-width:767px\) \{ table\.mjic-l-mjr-[\w-]+ > tbody \{ display:table !important; width:100% !important; direction:rtl !important; \}/);
    expect(html).toMatch(/tr\.mjic-ri \{ display:table-cell !important; width:40px !important;/);
  });

  test('editor: layout and icon position are per-tier; images align per tier', () => {
    expect(supportsResponsiveProperty('mah-row', 'layout')).toBe(true);
    expect(supportsResponsiveProperty('mj-icon-card', 'icon-position')).toBe(true);
    expect(supportsResponsiveProperty('mj-body', 'padding')).toBe(true);
    expect(supportsResponsiveProperty('mj-section', 'max-width')).toBe(true);
    const rules = tierRules({ type: 'mj-image', className: 'mjr-i', overrides: { tablet: { align: 'right', 'max-width': '212px' } } }, 'tablet');
    expect(rules.join(' ')).toContain('.mjr-i > table { margin-left: auto !important; margin-right: 0 !important; max-width: 212px !important; }');

    editor.setComponents(`<mjml><mj-body><mj-section><mj-column><mah-row>${two}</mah-row></mj-column></mj-section></mj-body></mjml>`);
    const row = find('mah-row');
    const ctrl = getResponsive(editor);
    ctrl.setTierStyle(row, 'mobile', { layout: 'stack' });
    expect(ctrl.styleAt(row, 'mobile').layout).toBe('stack');
    expect(ctrl.styleAt(row, 'desktop').layout || 'row').toBe('row');
    // Canvas: the row shows the layout of the tier being edited.
    const view = Object.assign(Object.create((editor.Components.getType('mah-row') as any).view.prototype), { model: row });
    view.el = document.createElement('div');
    view.el.innerHTML = '<div class="mahr"><div class="mahr-track"></div></div>';
    ctrl.setTier('mobile');
    view.paintLayout();
    expect(view.el.querySelector('.mahr').classList.contains('mahr-tier-stack')).toBe(true);
    ctrl.setTier('desktop');
    view.paintLayout();
    expect(view.el.querySelector('.mahr').classList.contains('mahr-tier-stack')).toBe(false);
    const exported = editor.runCommand(cmdGetMjml) as string;
    expect(exported).toMatch(/"mobile":\{"layout":"stack"\}/);
    expect(exported).not.toMatch(/<mah-row[^>]*layout="stack"/);
  });
});
