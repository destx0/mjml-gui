import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { createBinding } from '../../src/inspector/binding';
import { colorField } from '../../src/inspector/fields';
import { createDesignPanel } from '../../src/inspector';
import { getCardIcon } from '../../src/components/IconCard';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const wrap = (inner: string) => `<mjml><mj-body><mj-section><mj-column>${inner}</mj-column></mj-section></mj-body></mjml>`;

describe('email primitives (M6)', () => {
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

  const compile = async (mjml: string) => {
    editor.setComponents(mjml);
    const { html, errors } = (await editor.runCommand(cmdGetMjmlToHtml)) as { html: string; errors: any[] };
    expect(errors || []).toEqual([]);
    return html;
  };
  const first = (type: string) => editor.getWrapper()!.findType(type)[0] as Component;

  test('VML button: Outlook gets a round rectangle, the HTML button is hidden from it', async () => {
    const html = await compile(
      wrap(
        `<mj-button vml="true" href="https://x.test/a" width="270px" border="2px solid #295a76" border-radius="8px" background-color="#295a76" color="#ffffff" font-size="16px" font-weight="bold" line-height="24px" inner-padding="10px 0" font-family="Arial, sans-serif">Set up</mj-button>`,
      ),
    );
    expect(html).toContain(
      '<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="https://x.test/a" style="height:48px;v-text-anchor:middle;width:270px;" arcsize="17%" strokecolor="#295a76" strokeweight="2px" fillcolor="#295a76"><w:anchorlock/><center style="color:#ffffff;font-family:Arial, sans-serif;font-size:16px;font-weight:bold;">Set up</center></v:roundrect><![endif]--><!--[if !mso]><!-->',
    );
    expect(html).toMatch(/<\/table><!--<!\[endif\]-->/);
  });

  test('VML button without a width or border estimates its size; off by default', async () => {
    const html = await compile(wrap(`<mj-button vml="true" href="#" border="none" font-size="10px" inner-padding="5px 20px" line-height="10px">abcde</mj-button>`));
    // 5 chars × 10px × 0.6 + 40px padding
    expect(html).toContain('style="height:20px;v-text-anchor:middle;width:70px;"');
    expect(html).toContain('stroke="f"');
    const plain = await compile(wrap(`<mj-button href="#">Go</mj-button>`));
    expect(plain).not.toContain('v:roundrect');
  });

  test('a 100% button: the link fills it (all of it clickable), VML too', async () => {
    const html = await compile(wrap(`<mj-button vml="true" width="100%" href="#">Wide</mj-button>`));
    expect(html).toMatch(/<a [^>]*style="display:inline-block;width:100%;[^"]*box-sizing:border-box;/);
    // Word's VML gets pixels: the column's content box (600 − 2×25px padding).
    expect(html).toContain('v-text-anchor:middle;width:550px;');
    expect(html).not.toMatch(/<v:roundrect[^>]*width:\d+%/);
  });

  test('VML buttons: a percent width is a share of the column in px; no link still draws the shape', async () => {
    const html = await compile(wrap(`<mj-button vml="true" width="50%" padding="0 20px">Half</mj-button>`));
    expect(html).toContain('v-text-anchor:middle;width:280px;');
    expect(html).toMatch(/<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" style=/);
  });

  test('dot: a VML oval for Outlook, a round div elsewhere; with text it is a badge', async () => {
    const html = await compile(wrap(`<mah-dot width="18px" background-color="#e66e00"></mah-dot><mah-dot width="28px" font-size="14px">3</mah-dot>`));
    expect(html).toContain('<!--[if mso]><v:oval xmlns:v="urn:schemas-microsoft-com:vml" style="width:18px;height:18px;" fillcolor="#e66e00" stroke="f"></v:oval><![endif]-->');
    expect(html).toContain('<div class="mah-dot" style="width:18px;height:18px;border-radius:50%;background-color:#e66e00;');
    expect(html).toMatch(/<td class="mah-badge" height="28" bgcolor="#295a76" style="min-width:28px;height:28px;padding:0 9px;border-radius:14px;[^"]*">3<\/td>/);
  });

  test('a dot can be an icon card icon (legend key)', async () => {
    const html = await compile(
      wrap(`<mj-icon-card gap="8px" vertical-align="top" padding="0"><mah-dot width="18px" padding="3px 0 0"></mah-dot><mj-text padding="0">Label</mj-text></mj-icon-card>`),
    );
    expect(html).toMatch(/<td class="mjic-icon" valign="top" width="18" style="vertical-align:top;padding-right:8px;">/);
    const card = first('mj-icon-card');
    expect(getCardIcon(card)?.get('type')).toBe('mah-dot');
    // Default size and color aren't written out (the compiler has the same defaults).
    expect(editor.runCommand(cmdGetMjml)).toContain('<mah-dot padding="3px 0 0"></mah-dot>');
  });

  test('a fixed column next to a filling one keeps its width', async () => {
    const html = await compile(wrap(`<mah-row gap="16px"><mj-column width="150px"><mj-text>A</mj-text></mj-column><mj-column><mj-text>B</mj-text></mj-column></mah-row>`));
    expect(html).toContain('width:150px;min-width:150px');
    expect(html).toContain('style="width:16px;min-width:16px;');
  });

  test('inspector: social icon picker, icon padding, transparent fill; button Outlook shape', async () => {
    editor.setComponents(
      wrap(`<mj-social icon-padding="4px"><mj-social-element name="facebook-noshare" src="a.png" href="#"></mj-social-element></mj-social><mj-button href="#">Go</mj-button>`),
    );
    const host = document.createElement('div');
    document.body.appendChild(host);
    const panel = createDesignPanel(editor, host);
    const attrs = () => Array.from(host.querySelectorAll('[data-attr]')).map((el) => el.getAttribute('data-attr'));

    editor.select(first('mj-social-element'));
    await tick(30);
    expect(attrs()).toEqual(expect.arrayContaining(['icon-padding', 'background-color']));
    expect(host.textContent).toContain('Replace…');
    editor.select(first('mj-social'));
    await tick(30);
    expect(attrs()).toContain('icon-padding');
    editor.select(first('mj-button'));
    await tick(30);
    const vml = host.querySelector('[data-attr="vml"] input') as HTMLInputElement;
    expect(vml).toBeTruthy();
    vml.checked = true;
    vml.dispatchEvent(new Event('change'));
    expect(first('mj-button').getAttributes().vml).toBe('true');

    editor.select(undefined as any);
    await tick(30);
    panel.destroy();
    host.remove();

    // "No fill" on a social icon is transparent (empty = the network's color).
    const element = first('mj-social-element');
    const field = colorField(createBinding(editor, element), { attr: 'background-color', clearTo: 'transparent' });
    (field.el.querySelector('.mjf-clear') as HTMLButtonElement).click();
    expect(element.getAttributes()['background-color']).toBe('transparent');
  });
});
