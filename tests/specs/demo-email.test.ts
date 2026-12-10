import grapesjs, { Editor } from 'grapesjs';
import mjml2html from 'mjml-browser';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { validateMjml } from '../../src/codeEditor/validate';
import { expandComponents, injectPresets, parseComponentFile, presetsMeta, presetsToClasses, setLibraryContext } from '../../src/library/context';
import { velocity } from '../../src/templating/velocity';
import { DEMO_BRAND_COLORS, DEMO_DATA, DEMO_EMAIL, DEMO_FOOTER, DEMO_FOOTER_NAME, DEMO_PRESETS } from '../../src/workspace/demoEmail';
import { NEST } from '../../src/workspace/starterStyles';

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

  const scenarios = JSON.parse(DEMO_DATA).$scenarios;
  const compile = async () => {
    editor.setComponents(DEMO_EMAIL);
    const exported = editor.runCommand(cmdGetMjml) as string;
    const { html, errors } = (await editor.runCommand(cmdGetMjmlToHtml)) as { html: string; errors: any[] };
    return { exported, html, errors };
  };
  /** Visible text of a rendered scenario (tags and whitespace collapsed). */
  const textOf = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  test('loads into the editor, round-trips cleanly and compiles with no MJML errors', async () => {
    const { exported, errors, html } = await compile();
    expect(errors || []).toEqual([]);
    expect(html).not.toContain('<mj-');
    // Every directive reaches the HTML as plain Velocity (none left in comments).
    expect(html).not.toContain('<!--[vm');
    expect(html).toContain('#if($ifMemRegistered.equalsIgnoreCase("true") && $ifSavingsPotGreaterThanZero.equalsIgnoreCase("true"))');
    // Rich text: lists, superscript, links styled inline (email default + own style)
    expect(html).toContain('<ul style="margin:0;padding:0 0 0 24px;"><li>decide how you want to take your money</li>');
    expect(html).toContain('<li style="margin-bottom:16px;">');
    expect(html).toContain('105<sup>th</sup> birthday');
    expect(html).toContain('<a href="https://www.gov.uk/estimate-income-tax" style="color: #035ea5; font-weight: bold; text-decoration: underline;">');
    expect(html).toContain('style="color: #ffffff; font-weight: bold; text-decoration: underline;">See how your pension helps your future</a>');
    expect(html).not.toMatch(/<a [^>]*\bid="i[a-z0-9]+"/);
    // Nested rounded containers: option cards are a column's inner fill,
    // the Pension Wise card a rounded wrapper around three rows.
    expect(html.match(/style="background-color:#f4f6f7;border-radius:8px;border-collapse:separate;"/g)?.length).toBe(6);
    expect(html).toContain('background-color:#f4f6f7;margin:0px auto;max-width:808px;border-radius:8px;overflow:hidden;');
    expect(html).toContain('Get help from independent experts');
    expect(html).toMatch(/border-radius:0px 0px 12px 12px/);
    // Desktop-first: Desktop values inline (Outlook), Tablet/Mobile in max-width queries.
    expect(html).toMatch(/<img[^>]*height="120"[^>]*>/);
    expect(html).toContain('font-size:32px;font-weight:bold;line-height:40px');
    expect(html).toMatch(/@media only screen and \(max-width: ?991px\)\s*\{[^}]*\.mah-fs-32 > div \{ font-size: 28px !important; line-height: 36px !important; \}/);
    expect(html).toMatch(/@media only screen and \(max-width: ?767px\)\s*\{[\s\S]*?\.mah-fs-32 > div \{ font-size: 24px !important; line-height: 36px !important; \}/);
    expect(html).toMatch(/max-width: ?767px[\s\S]*\.mjr-c\d+ > table > tbody > tr > td \{ width: 72px !important; \}/);
    // Layout: a 1280px hero card in an 808px email, the body's side gutter
    // (32px Desktop, 8px below), the hero stacked on Desktop (Outlook too) and
    // text | image from Tablet down, the badges centered.
    expect(html).toMatch(/<div[^>]*role="article"[^>]*class="mjr-c\d+"[^>]*padding:0 32px;/);
    expect(html).toMatch(/div\.mjr-c\d+ \{ padding: 0 8px !important; \}/);
    expect(html).toContain('max-width:1280px');
    expect(html).toMatch(/<tr class="mahr-r mahr-r0"><td class="mahr-col mahr-col0"/);
    expect(html).toMatch(/@media only screen and \(max-width:991px\) \{ table\.mahr-layout\.mahr-l-mjr-c\d+ > tbody \{ display: table !important;/);
    expect(html).toMatch(/tr\.mahr-r1 \{ display: table-cell !important; width: 50% !important; vertical-align: bottom !important; \}/);
    expect(html).toMatch(/\.mjr-c\d+ > table \{ width: 248px !important; margin-left: auto !important; margin-right: 0 !important; \}/);
    expect(html).toMatch(/class="mah-fs-32 mjr-c\d+"/);
    expect(html).toMatch(/<table class="mahr-layout" role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="width:auto;margin:0 auto;/);
    // Outlook: VML buttons (rounded, real size); "Set up" fills the width on Mobile.
    expect(html.match(/<v:roundrect /g)?.length).toBe(3);
    expect(html).toContain('href="https://www.nestpensions.org.uk/register" style="height:48px;v-text-anchor:middle;width:270px;" arcsize="17%"');
    expect(html).toMatch(/max-width: ?767px[\s\S]*\.mjr-c\d+ td > a, \.mjr-c\d+ td > p \{ width: 100% !important; box-sizing: border-box !important; \}/);
    // Tax pie legend: dot keys (VML ovals in Outlook) with the amounts under their labels.
    expect(html).toContain('fillcolor="#295a76" stroke="f"></v:oval>');
    expect(html).toContain('fillcolor="#e66e00" stroke="f"></v:oval>');
    expect(html).toContain('width:150px;min-width:150px');
    // Inbox polish: the preheader is hidden in Outlook too and padded; Apple keeps the layout.
    expect(html).toMatch(/mso-hide:all;">Understand your retirement options (&nbsp;&zwnj;){100}<\/div>/);
    expect(html).toContain('<meta name="x-apple-disable-message-reformatting">');
    // Reloading exported MJML produces the exact same export
    // (element classes are per session: `mjr-c12` → `mjr-c40`)
    const normalize = (code: string) => code.replace(/mjr-c\d+/g, 'mjr-c#');
    editor.setComponents(exported);
    expect(normalize(editor.runCommand(cmdGetMjml))).toBe(normalize(exported));
  });

  test('the Nest palette is the demo project’s brand colors', () => {
    expect(DEMO_BRAND_COLORS).toEqual(expect.arrayContaining([NEST.navy, NEST.primary, NEST.orange, NEST.pink]));
  });

  test('keeps the conditions inside icon cards and rows in place', async () => {
    const { exported } = await compile();
    const card = /<mj-icon-card icon-position="top"[\s\S]*?<\/mj-icon-card>/.exec(exported)?.[0] || '';
    expect(card).toContain('<!--[vm #if($ifMemberInFad.equalsIgnoreCase("true"))]-->');
    expect(card).toContain('<!--[vm #else]-->');
    expect(card).toContain('<!--[vm #end]-->');
  });

  test('renders every member scenario with the right branches', async () => {
    const { html } = await compile();
    const render = (name: string) => textOf(velocity.render(html, scenarios[name]));
    expect(Object.keys(scenarios)).toEqual(['Registered + FAD', 'Registered + Standard', 'Unregistered + Standard', 'Unregistered + Zero Pot']);

    const fad = render('Registered + FAD');
    expect(fad).toContain('Hello Asha,');
    expect(fad).toContain('Your pension details');
    expect(fad).toContain('£48,250.00* as of 1 December 2026');
    expect(fad).toContain('Flexible income pot');
    expect(fad).toContain('Usually up to 25% of your savings pot is tax-free:');
    expect(fad).not.toContain('Usually up to 25% of this is your tax-free allowance');
    expect(fad).toContain('You’ve already flexibly accessed your pension');
    expect(fad).not.toContain('Want to leave your money where it is?');
    expect(fad).toContain('Log in now');
    expect(fad).not.toContain('Why set up your online account?');
    expect(fad).toContain('You can keep flexibly accessing your pension');
    expect(fad).not.toContain('Flexibly access your pension');
    expect(fad).not.toContain('Nest Guided Retirement Fund');
    expect(fad).toContain('£32,400.00 Savings pot total');
    expect(fad).toContain('13 million members');

    const std = render('Registered + Standard');
    expect(std).toContain('Hello Tom,');
    expect(std).toContain('Usually up to 25% of this is your tax-free allowance: £12,062.50**');
    expect(std).not.toContain('Flexible income pot');
    expect(std).toContain('You need to: decide how you want to take your money tell us where your money should go');
    expect(std).toContain('Want to leave your money where it is?');
    expect(std).toContain('Nest Post Retirement Date Fund');
    expect(std).toContain('move your retirement date to 14 March 2028');
    expect(std).not.toContain('105th birthday');
    expect(std).toContain('Flexibly access your pension');
    expect(std).toContain('Nest Guided Retirement Fund');
    expect(std).not.toContain('Take some of your money');
    expect(std).toContain('£48,250.00 Total');

    const unreg = render('Unregistered + Standard');
    expect(unreg).not.toContain('Your pension details');
    expect(unreg).toContain('Why set up your online account?');
    expect(unreg).toContain('Set up your online account');
    expect(unreg).not.toContain('Log in now');
    expect(unreg).toContain('You can unlock some of them by topping up your pot');
    expect(unreg).toContain('Take some of your money');
    expect(unreg).toContain('move your retirement date to 14 March 2036');
    expect(unreg).not.toContain('Savings pot total');

    const zero = render('Unregistered + Zero Pot');
    expect(zero).toContain('Hello Sam,');
    expect(zero).toContain('Although you don’t currently have any money in your pot');
    expect(zero).toContain('Letting us know when you’ll retire');
    expect(zero).toContain('A quick overview');
    expect(zero).not.toContain('A quick look at your options');
    expect(zero).not.toContain('Want to start taking your money?');
    expect(zero).toContain('Below are the retirement options available to you');
    expect(zero).not.toContain('This value isn’t guaranteed');
    // No directive is left over in any scenario
    [fad, std, unreg, zero].forEach((out) => expect(out).not.toMatch(/#(if|else|elseif|end)\b/));
  });

  test('direct compile (thumbnail / code dock validation) succeeds with no errors', async () => {
    const { html, errors } = (await editor.runCommand(cmdGetMjmlToHtml, { mjml: DEMO_EMAIL, library })) as { html: string; errors: any[] };
    expect(errors || []).toEqual([]);
    expect(html).toContain('Are you ready to start taking your money?');
    expect(html).toContain('13 million members');

    const expanded = injectPresets(expandComponents(DEMO_EMAIL, library.components), library.presets);
    const validated = await validateMjml(mjml2html, expanded);
    expect(validated.errors).toEqual([]);
  });
});
