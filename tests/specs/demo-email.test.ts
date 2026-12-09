import grapesjs, { Editor } from 'grapesjs';
import mjml2html from 'mjml-browser';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { validateMjml } from '../../src/codeEditor/validate';
import { expandComponents, injectPresets, parseComponentFile, presetsMeta, presetsToClasses, setLibraryContext } from '../../src/library/context';
import { velocity } from '../../src/templating/velocity';
import { DEMO_DATA, DEMO_EMAIL, DEMO_FOOTER, DEMO_FOOTER_NAME, DEMO_PRESETS } from '../../src/workspace/demoEmail';

describe('demo email', () => {
  let editor: Editor;

  const library = {
    presets: presetsToClasses(DEMO_PRESETS),
    presetMeta: presetsMeta(DEMO_PRESETS),
    components: {
      [DEMO_FOOTER_NAME]: parseComponentFile(DEMO_FOOTER_NAME, `<mjml><mj-body>${DEMO_FOOTER}</mj-body></mjml>`),
    },
  };

  beforeEach((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    setLibraryContext(library, editor);
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  test('loads into the editor, round-trips cleanly, compiles with no MJML errors, and renders both scenarios', async () => {
    editor.setComponents(DEMO_EMAIL);
    const exported = editor.runCommand(cmdGetMjml) as string;
    const { html, errors } = (await editor.runCommand(cmdGetMjmlToHtml)) as { html: string; errors: any[] };
    expect(errors || []).toEqual([]);

    const parsedData = JSON.parse(DEMO_DATA);
    const gold = velocity.render(html, parsedData.$scenarios['Gold member']);
    const fresh = velocity.render(html, parsedData.$scenarios['New subscriber']);

    expect(gold).toContain('Hi Asha, your October update is here');
    expect(gold).toContain('Gold member: free express delivery');
    expect(gold).not.toContain('Go Gold for free express delivery');
    expect(gold).toContain('Trail runner');
    expect(gold).toContain('Everyday backpack');
    expect(gold).toContain('NB-20417');
    expect(gold).toContain('NB-19980');
    expect(gold).toContain('P.S. Asha, just reply');
    expect(gold).toContain('Northbeam Ltd');
    expect(gold).toContain('https://example.com/unsubscribe');

    expect(fresh).toContain('Hi there, your October update is here');
    expect(fresh).toContain('Go Gold for free express delivery');
    expect(fresh).not.toContain('Gold member: free express delivery');
    expect(fresh).not.toContain('Trail runner');
    expect(fresh).toContain('Everyday backpack');
    expect(fresh).not.toContain('Your recent orders');
    expect(fresh).toContain('P.S. there, just reply');

    // Reloading exported MJML produces the exact same export
    editor.setComponents(exported);
    expect(editor.runCommand(cmdGetMjml)).toBe(exported);
  });

  test('direct compile (thumbnail / code dock validation) succeeds with no errors', async () => {
    const { html, errors } = (await editor.runCommand(cmdGetMjmlToHtml, { mjml: DEMO_EMAIL, library })) as { html: string; errors: any[] };
    expect(errors || []).toEqual([]);
    expect(html).toContain('Northbeam');
    expect(html).toContain('Northbeam Ltd');

    const expanded = injectPresets(expandComponents(DEMO_EMAIL, library.components), library.presets);
    const validated = await validateMjml(mjml2html, expanded);
    expect(validated.errors).toEqual([]);
  });
});
