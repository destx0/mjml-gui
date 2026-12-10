import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { createBinding } from '../../src/inspector/binding';
import { parseRadius, radiusField, radiusShorthand } from '../../src/inspector/fields';
import { createDesignPanel } from '../../src/inspector';
import { getResponsive } from '../../src/responsive';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('nested rounded containers', () => {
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

  const first = (type: string) => editor.getWrapper()!.findType(type)[0] as Component;

  /** jsdom has no canvas: stand-in views run the real view methods. */
  const fakeViews: Component[] = [];
  const fakeView = (cmp: Component) => {
    const proto = (editor.Components.getType(cmp.get('type')!) as any).view.prototype;
    (cmp as any).view = Object.assign(Object.create(proto), { model: cmp });
    fakeViews.push(cmp);
    return (cmp as any).view;
  };
  afterEach(() => fakeViews.splice(0).forEach((cmp) => delete (cmp as any).view));

  test('a wrapper is as wide as the body; its sections get the inner width', async () => {
    editor.setComponents(`<mjml><mj-body width="808px">
      <mj-wrapper background-color="#f4f6f7" border-radius="8px" padding="0 16px">
        <mj-section padding="0"><mj-column><mj-text>Inside</mj-text></mj-column></mj-section>
      </mj-wrapper>
    </mj-body></mjml>`);
    fakeView(first('mj-body'));
    const wrapper = fakeView(first('mj-wrapper'));
    const section = fakeView(first('mj-section'));
    const wrapperHtml: string = await wrapper.getTemplateFromMjml();
    expect(wrapperHtml).toContain('max-width:808px');
    expect(wrapperHtml).toContain('border-radius:8px');
    const sectionHtml: string = await section.getTemplateFromMjml();
    expect(sectionHtml).toContain('max-width:776px');
    // Only the section: not the wrapper's background around it.
    expect(sectionHtml).not.toContain('#f4f6f7');

    // Wider padding → narrower section.
    first('mj-wrapper').addAttributes({ padding: '0 40px' });
    expect(await section.getTemplateFromMjml()).toContain('max-width:728px');
  });

  test('the wrapper is stylable and keeps its attributes through export', async () => {
    const src = '<mj-wrapper background-color="#e8f1f9" border-radius="12px" padding="24px 16px"><mj-section><mj-column><mj-text>x</mj-text></mj-column></mj-section></mj-wrapper>';
    editor.setComponents(`<mjml><mj-body width="808px">${src}</mj-body></mjml>`);
    const stylable = first('mj-wrapper').get('stylable') as unknown as string[];
    expect(stylable).toEqual(expect.arrayContaining(['padding', 'background-color', 'border-radius', 'border']));
    expect(editor.runCommand(cmdGetMjml)).toContain(src);
    const { html } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(html).toMatch(/border-radius:12px;[^"]*overflow:hidden/);
  });

  test('radius shorthand: one value or four corners', () => {
    expect(parseRadius('8px')).toEqual({ tl: '8px', tr: '8px', br: '8px', bl: '8px' });
    expect(parseRadius('0px 0px 12px 12px')).toEqual({ tl: '0px', tr: '0px', br: '12px', bl: '12px' });
    expect(parseRadius('8px 0')).toEqual({ tl: '8px', tr: '0', br: '8px', bl: '0' });
    expect(radiusShorthand({ tl: '12px', tr: '12px', br: '12px', bl: '12px' })).toBe('12px');
    expect(radiusShorthand({ tl: '8px', tr: '8px', br: '0', bl: '0' })).toBe('8px 8px 0px 0px');
    expect(radiusShorthand({ tl: '50%', tr: '50%', br: '50%', bl: '50%' })).toBe('50%');
  });

  test('the radius field edits single corners', () => {
    editor.setComponents('<mjml><mj-body><mj-section border-radius="0px 0px 12px 12px"><mj-column></mj-column></mj-section></mj-body></mjml>');
    const section = first('mj-section');
    getResponsive(editor).setTier(getResponsive(editor).baseTier());
    const field = radiusField(createBinding(editor, section), { attr: 'border-radius' });
    // Opens in four-corner mode for mixed corners.
    expect(field.el.querySelector('.mjf-box-mode')!.getAttribute('aria-pressed')).toBe('true');
    const inputs = Array.from(field.el.querySelectorAll('input')) as HTMLInputElement[];
    field.update();
    expect(inputs.map((i) => i.value)).toEqual(['0', '0', '12', '12']); // TL TR / BL BR
    inputs[0].value = '8';
    inputs[0].dispatchEvent(new Event('change', { bubbles: true }));
    inputs[0].dispatchEvent(new Event('blur'));
    expect(section.getAttributes()['border-radius']).toBe('8px 0px 12px 12px');
  });

  test('columns expose inner fill, stroke and radius (not inside a row)', async () => {
    editor.setComponents(`<mjml><mj-body>
      <mj-section><mj-column padding="0 0 24px" inner-background-color="#f4f6f7" inner-border-radius="8px"><mj-text>card</mj-text></mj-column></mj-section>
      <mj-section><mj-column><mah-row><mj-column><mj-text>cell</mj-text></mj-column></mah-row></mj-column></mj-section>
    </mj-body></mjml>`);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const panel = createDesignPanel(editor, host);
    const cols = editor.getWrapper()!.findType('mj-column');
    editor.select(cols[0]);
    await tick(30);
    const attrs = () => Array.from(host.querySelectorAll('[data-attr]')).map((el) => el.getAttribute('data-attr'));
    expect(attrs()).toEqual(expect.arrayContaining(['inner-background-color', 'inner-border', 'inner-border-radius', 'border-radius']));
    const cell = cols.find((c) => c.parent()?.get('type') === 'mah-row')!;
    editor.select(cell);
    await tick(30);
    expect(attrs()).not.toContain('inner-background-color');
    editor.select(undefined as any);
    await tick(30);
    panel.destroy();
    host.remove();
  });

  test('column inner background compiles as a rounded card inside the padding', async () => {
    editor.setComponents('<mjml><mj-body><mj-section padding="0"><mj-column padding="0 0 24px" inner-background-color="#f4f6f7" inner-border-radius="8px"><mj-text>card</mj-text></mj-column></mj-section></mj-body></mjml>');
    const { html } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(html).toMatch(/<td[^>]*style="[^"]*padding:0 0 24px[^"]*"/);
    expect(html).toContain('style="background-color:#f4f6f7;border-radius:8px;border-collapse:separate;"');
  });

  test('rounded icon cards and rows clip their content', async () => {
    editor.setComponents(`<mjml><mj-body><mj-section><mj-column>
      <mj-icon-card border-radius="8px" background-color="#ffffff"><mj-image src="https://x.test/a.png" width="60px" /><mj-text>t</mj-text></mj-icon-card>
      <mah-row border-radius="8px" background-color="#ffffff"><mj-column border-radius="6px"><mj-text>a</mj-text></mj-column><mj-column><mj-text>b</mj-text></mj-column></mah-row>
    </mj-column></mj-section></mj-body></mjml>`);
    const { html } = (await editor.runCommand(cmdGetMjmlToHtml)) as any;
    expect(html.match(/border-radius:8px;overflow:hidden/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('border-radius:6px;overflow:hidden');
  });
});
