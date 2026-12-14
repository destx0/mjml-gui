/**
 * Phase 5: architecture and authoring scale — clean production HTML,
 * stable element ids, canvas width fidelity, one mah-row geometry for the
 * canvas and the export, Velocity blocks as containers with a visual
 * condition builder, and the Outlook desktop / Dark mode canvas previews.
 */
import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../src/commands';
import { stripEditorComments } from '../../src/compactHtml';
import { canvasWidthFor, withCanvasWidth } from '../../src/components/canvasWidth';
import { MAHR as CANVAS_MAHR, rowSettings, slotFlexStyle, slotSizingOf } from '../../src/components/mahRowMjml';
import { addDarkClasses, darkModeCss, darkPreviewCss, getDarkSettings, isDarkPreview, parseDarkCss, setDarkPreview, setDarkSettings } from '../../src/darkMode';
import { logicSection } from '../../src/inspector/logicSection';
import { addBranch, unwrapBlock, wrapIn } from '../../src/inspector/template';
import { getClientPreview, isClientPreview, setClientPreview } from '../../src/clientPreview';
import { CLIENT_VARIANTS, isApproximate, unnamedFamilies, variantById } from '../../src/clientPreview/clients';
import { fitScale } from '../../src/clientPreview/ui';
import { getResponsive, responsiveClassName } from '../../src/responsive';
import { velocity } from '../../src/templating/velocity';
import { canDropInto } from '../../src/templating/logicBlocks';
import { layoutChildren, layoutParent } from '../../src/templating/logic';
import { MARKER_ATTR, markerTag, nestMarkers } from '../../src/templating/transform';
import { MAHR as EXPORT_MAHR, computeSlotWidths, slotSizing } from '../../libs/mjml/mah-row/geometry';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const doc = (body: string, head = '') => `<mjml>${head ? `<mj-head>${head}</mj-head>` : ''}<mj-body>${body}</mj-body></mjml>`;
const one = (editor: Editor, type: string): Component => editor.getWrapper()!.findType(type)[0];
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

describe('architecture (phase 5)', () => {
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
  const html = async (opts: Record<string, unknown> = {}) => ((await editor.runCommand(cmdGetMjmlToHtml, opts)) as { html: string }).html;

  describe('clean production HTML', () => {
    test('editor comments go, a style left empty goes with them, real CSS stays', () => {
      const out = stripEditorComments(
        '<style>/* grapesjs-mjml:responsive {"a":1} */</style><style>/* mahmail:links {"color":"#f00"} */\na { color: #f00; }</style><style>/* mahmail:dark {"scheme":"light"} */\n:root { color-scheme: light only; }</style>',
      );
      expect(out).not.toMatch(/grapesjs-mjml:|mahmail:/);
      expect(out).toContain('a { color: #f00; }');
      expect(out).toContain(':root { color-scheme: light only; }');
      expect(count(out, /<style>/g)).toBe(2);
    });

    test('exports keep the meta in MJML, never in HTML (unless asked)', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text css-class="t">A</mj-text></mj-column></mj-section>'));
      const text = one(editor, 'mj-text');
      getResponsive(editor).setTierStyle(text, 'mobile', { 'font-size': '12px' });
      setDarkSettings(editor, { scheme: 'light dark', text: '#eeeeee' });
      expect(mjml()).toContain('grapesjs-mjml:responsive');
      expect(mjml()).toContain('mahmail:dark');
      const out = await html();
      expect(out).not.toMatch(/grapesjs-mjml:|mahmail:/);
      expect(out).toContain('font-size: 12px');
      expect(await html({ editorMeta: true })).toContain('grapesjs-mjml:responsive');
    });
  });

  describe('stable element ids', () => {
    test('reloading and re-saving changes nothing; new elements get their own id', () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text>A</mj-text><mj-text>B</mj-text></mj-column></mj-section>'));
      const [a] = editor.getWrapper()!.findType('mj-text');
      getResponsive(editor).setTierStyle(a, 'mobile', { color: '#ff0000' });
      const first = mjml();
      const token = /css-class="(mjr-[\w-]+)"/.exec(first)![1];
      // Reopen twice: same ids, same file.
      editor.setComponents(first);
      expect(mjml()).toBe(first);
      editor.setComponents(mjml());
      expect(mjml()).toBe(first);
      expect(responsiveClassName(editor.getWrapper()!.findType('mj-text')[0])).toBe(token);
      // A copy is a new element: a new id.
      const copy = editor.getWrapper()!.findType('mj-text')[0].clone();
      one(editor, 'mj-column').components().add(copy);
      expect(responsiveClassName(copy)).not.toBe(token);
    });
  });

  describe('canvas fidelity', () => {
    test('snippets compile at the real width (body, section padding, columns)', () => {
      editor.setComponents(
        doc('<mj-section padding="0 20px"><mj-column><mj-image src="cid:a" /></mj-column><mj-column><mj-text>B</mj-text></mj-column></mj-section>').replace(
          '<mj-body>',
          '<mj-body width="640px">',
        ),
      );
      const image = one(editor, 'mj-image');
      // (640 − 2×20) / 2 columns.
      expect(canvasWidthFor(image)).toBe(300);
      expect(withCanvasWidth('<mjml><mj-body><mj-column><mj-image /></mj-column></mj-body></mjml>', image)).toContain('<mj-body width="300px">');
    });

    test('mah-row canvas and export share one geometry', () => {
      expect(CANVAS_MAHR).toBe(EXPORT_MAHR);
      // An explicit sizing wins over the width, on both sides.
      expect(slotSizing({ sizing: 'fill', width: 'auto' })).toBe('fill');
      expect(slotSizingOf({ sizing: 'fill', width: 'auto' })).toBe('fill');
      expect(slotSizingOf({ width: 'auto' })).toBe('hug');
      expect(slotSizingOf({ width: '120px' })).toBe('fixed');
      expect(rowSettings({ gap: '16px', 'vertical-align': 'middle' })).toMatchObject({ gap: 16, valign: 'middle', mobileLayout: 'columns' });
      // Fixed 30% + two fills: the fills share the remaining 70%.
      const { specs } = computeSlotWidths([{ attrs: { width: '30%' } }, { attrs: {} }, { attrs: {} }], 600);
      expect(specs.map((s: any) => s.pct)).toEqual([30, 35, 35]);
      expect(slotFlexStyle({ width: '30%' }, 3, 12).flex).toBe('0 0 calc((100% - 24px) * 0.300000)');
      expect(slotFlexStyle({}, 3, 12).flex).toBe('1 1 0%');
    });
  });

  describe('Velocity blocks as containers', () => {
    const lang = velocity;
    const m = (code: string) => markerTag(code);

    test('import nests balanced sibling runs, and only those', () => {
      const src = doc(
        `${m('#if($a)')}<mj-section><mj-column>${m('#foreach($i in $list)')}<mj-text>$i</mj-text>${m('#end')}</mj-column></mj-section>${m('#elseif($b)')}<mj-section></mj-section>${m('#else')}<mj-section></mj-section>${m('#end')}` +
          `${m('#end')}<mj-section>${m('#if($c)')}<mj-column></mj-column>${m('#end')}</mj-section>`,
      );
      const out = nestMarkers(src, lang);
      expect(out).toContain(`<mah-if ${MARKER_ATTR}="${encodeURIComponent('#if($a)')}">`);
      expect(out).toContain(`<mah-each ${MARKER_ATTR}="${encodeURIComponent('#foreach($i in $list)')}">`);
      expect(out).toContain(`</mah-elseif><mah-else ${MARKER_ATTR}="${encodeURIComponent('#else')}">`);
      expect(out).toContain('</mah-else></mah-if>');
      // A stray #end, and columns side by side, stay markers.
      expect(count(out, /<mj-raw data-tpl=/g)).toBe(3);
      // A custom closer is kept.
      expect(nestMarkers(doc(`${m('#if($a)')}<mj-section></mj-section>${m('#{end}')}`), lang)).toContain(`data-tpl-end="${encodeURIComponent('#{end}')}"`);
    });

    test('a block moves, copies and deletes whole: never an unmatched #end', () => {
      editor.setComponents(
        doc(`<mj-section><mj-column>
          <!--[vm #if($lead.Tier == "Gold")]--><mj-text>Gold</mj-text><!--[vm #else]--><mj-text>Other</mj-text><!--[vm #end]-->
          <mj-text>Always</mj-text>
        </mj-column></mj-section>`),
      );
      const block = one(editor, 'mah-if');
      expect(block.components().map((c: Component) => c.get('type'))).toEqual(['mj-text', 'mah-else']);
      const balanced = (s: string) => count(s, /\[vm #if\(/g) === count(s, /\[vm #end\]/g);
      // Copy.
      block.parent()!.components().add(block.clone(), { at: block.index() + 1 });
      expect(count(mjml(), /\[vm #if\(/g)).toBe(2);
      expect(balanced(mjml())).toBe(true);
      // Delete (the copy).
      editor.getWrapper()!.findType('mah-if')[1].remove();
      expect(balanced(mjml())).toBe(true);
      // Delete the content of a branch: the directives stay paired.
      block.components().at(0).remove();
      expect(mjml()).toContain('<!--[vm #if($lead.Tier == "Gold")]--><!--[vm #else]--><mj-text>Other</mj-text><!--[vm #end]-->');
      // Layout looks through the block.
      const other = editor.getWrapper()!.findType('mj-text')[0];
      expect(layoutParent(other)?.get('type')).toBe('mj-column');
      expect(layoutChildren(one(editor, 'mj-column')).map((c) => c.get('type'))).toEqual(['mj-text', 'mj-text']);
    });

    test('drop rules: a block takes what its host takes', () => {
      editor.setComponents(doc(`<!--[vm #if($a)]--><mj-section><mj-column><mj-text>A</mj-text></mj-column></mj-section><!--[vm #end]--><mj-section><mj-column><mj-text>B</mj-text></mj-column></mj-section>`));
      const [outer] = editor.getWrapper()!.findType('mah-if');
      const column = editor.getWrapper()!.findType('mj-column')[1];
      const text = editor.getWrapper()!.findType('mj-text')[1];
      const section = editor.getWrapper()!.findType('mj-section')[1];
      // In the body: sections yes, text no.
      expect(canDropInto(section, outer)).toBe(true);
      expect(canDropInto(text, outer)).toBe(false);
      // The block (holding a section) can't go into a column.
      expect(canDropInto(outer, column)).toBe(false);
      // An else branch only into a condition.
      wrapIn(editor, [text], ['#if($b)', '#end']);
      const inner = editor.getWrapper()!.findType('mah-if')[1];
      addBranch(editor, inner, 'else');
      const elseBranch = one(editor, 'mah-else');
      expect(canDropInto(elseBranch, column)).toBe(false);
      expect(canDropInto(elseBranch, inner)).toBe(true);
      // …and only one per condition.
      expect(canDropInto(elseBranch.clone(), inner)).toBe(false);
    });

    test('content dropped after a branch belongs to it; Remove condition keeps the content', async () => {
      editor.setComponents(doc(`<mj-section><mj-column><!--[vm #if($a)]--><mj-text>A</mj-text><!--[vm #else]--><mj-text>B</mj-text><!--[vm #end]--></mj-column></mj-section>`));
      const block = one(editor, 'mah-if');
      block.components().add({ type: 'mj-text', content: 'C' } as any);
      await tick();
      expect(block.components().map((c: Component) => c.get('type'))).toEqual(['mj-text', 'mah-else']);
      expect(one(editor, 'mah-else').components().length).toBe(2);
      // Unwrap a loop.
      editor.setComponents(doc(`<mj-section><mj-column><!--[vm #foreach($i in $items)]--><mj-text>$i</mj-text><!--[vm #end]--></mj-column></mj-section>`));
      unwrapBlock(editor, one(editor, 'mah-each'));
      expect(one(editor, 'mj-column').components().map((c: Component) => c.get('type'))).toEqual(['mj-text']);
      expect(mjml()).not.toContain('[vm');
    });

    test('compiled HTML carries bare directives', async () => {
      editor.setComponents(doc(`<mj-section><mj-column><!--[vm #if($a)]--><mj-text>A</mj-text><!--[vm #elseif($b)]--><mj-text>B</mj-text><!--[vm #end]--></mj-column></mj-section>`));
      const out = await html();
      expect(out).toMatch(/#if\(\$a\)[\s\S]*>A<[\s\S]*#elseif\(\$b\)[\s\S]*>B<[\s\S]*#end/);
      expect(out).not.toContain('mah-if');
    });
  });

  describe('visual condition builder', () => {
    const g = velocity.grammar!;

    test('parses and prints the builder operators, AND / OR', () => {
      const code = '#if($lead.Country.equalsIgnoreCase("US") && $lead.Score > 10 || $lead.Vip)';
      const rows = g.parseCondition(code)!;
      expect(rows.map(({ variable, op, value, join }) => ({ variable, op, value, join }))).toEqual([
        { variable: 'lead.Country', op: 'equalsIgnoreCase', value: 'US', join: 'and' },
        { variable: 'lead.Score', op: '>', value: '10', join: 'and' },
        { variable: 'lead.Vip', op: 'truthy', value: '', join: 'or' },
      ]);
      expect(g.formatCondition(code, rows)).toBe(code);
      expect(g.formatCondition('#elseif($x)', [{ variable: 'a.b', op: 'contains', value: 'x', join: 'and' }, { variable: 'n', op: '!=', value: '3', join: 'or' }])).toBe(
        '#elseif($a.b.contains("x") || $n != 3)',
      );
      // A quoted number stays quoted.
      expect(g.formatCondition('#if($a == "5")', g.parseCondition('#if($a == "5")')!)).toBe('#if($a == "5")');
      // Too complex for the builder: code only.
      expect(g.parseCondition('#if(!$a)')).toBeNull();
      expect(g.parseCondition('#if(($a || $b) && $c)')).toBeNull();
      expect(g.parseLoop('#foreach($item in $lead.Orders)')).toEqual({ item: 'item', list: 'lead.Orders' });
      expect(g.formatLoop('#foreach($x in $y)', { item: 'order', list: 'lead.Orders' })).toBe('#foreach($order in $lead.Orders)');
    });

    test('the panel writes the condition; Code shows it as VTL', () => {
      editor.setComponents(doc(`<mj-section><mj-column><!--[vm #if($lead.Country == "US")]--><mj-text>A</mj-text><!--[vm #end]--></mj-column></mj-section>`));
      const block = one(editor, 'mah-if');
      const sec = logicSection(editor, block, { addBranch: (c, k) => addBranch(editor, c, k), unwrap: (c) => unwrapBlock(editor, c) })!;
      document.body.appendChild(sec.el);
      const op = sec.el.querySelector('select') as HTMLSelectElement;
      op.value = 'equalsIgnoreCase';
      op.dispatchEvent(new Event('change'));
      expect(block.get('code')).toBe('#if($lead.Country.equalsIgnoreCase("US"))');
      (Array.from(sec.el.querySelectorAll('button')).find((b) => b.textContent === '+ Condition') as HTMLButtonElement).click();
      const vars = sec.el.querySelectorAll('input[aria-label="Variable"]');
      expect(vars).toHaveLength(2);
      (vars[1] as HTMLInputElement).value = 'lead.Vip';
      vars[1].dispatchEvent(new Event('input'));
      const ops = sec.el.querySelectorAll('select');
      (ops[1] as HTMLSelectElement).value = 'truthy';
      ops[1].dispatchEvent(new Event('change'));
      expect(block.get('code')).toBe('#if($lead.Country.equalsIgnoreCase("US") && $lead.Vip)');
      // AND → OR.
      (sec.el.querySelector('button[class$="cond-join"]') as HTMLButtonElement).click();
      expect(block.get('code')).toBe('#if($lead.Country.equalsIgnoreCase("US") || $lead.Vip)');
      // One click to the code.
      (Array.from(sec.el.querySelectorAll('button')).find((b) => b.textContent === 'Code') as HTMLButtonElement).click();
      expect((sec.el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('#if($lead.Country.equalsIgnoreCase("US") || $lead.Vip)');
      // + Else adds the branch.
      (Array.from(sec.el.querySelectorAll('button')).find((b) => b.textContent === '+ Else') as HTMLButtonElement).click();
      expect(block.components().map((c: Component) => c.get('type'))).toEqual(['mj-text', 'mah-else']);
      sec.el.remove();
    });
  });

  describe('canvas previews', () => {
    test('Email clients: the canvas preview swaps in a read-only stage, switches client, and Edit restores the canvas', async () => {
      editor.setComponents(doc('<mj-section><mj-column><mj-text>A</mj-text></mj-column></mj-section>'));
      const canvasEl = editor.Canvas.getElement() as HTMLElement;
      setClientPreview(editor, 'outlook');
      expect(isClientPreview(editor)).toBe(true);
      expect(getClientPreview(editor)!.name).toBe('Classic Outlook (Windows)');
      const stage = canvasEl.querySelector('.mjcp-stage') as HTMLElement;
      expect(stage).toBeTruthy();
      expect(stage.querySelector('.mjcp-name')!.textContent).toBe('Classic Outlook (Windows)');
      // Switching keeps one stage.
      setClientPreview(editor, 'gmail-app.iphone');
      expect(getClientPreview(editor)!.model).toBe('gmail-app-ios');
      expect(canvasEl.querySelectorAll('.mjcp-stage')).toHaveLength(1);
      // Unknown ids are ignored; Edit turns it off.
      setClientPreview(editor, 'nope');
      expect(getClientPreview(editor)!.id).toBe('gmail-app.iphone');
      (stage.querySelector('[data-act="edit"]') as HTMLButtonElement).click();
      expect(isClientPreview(editor)).toBe(false);
      expect(canvasEl.querySelector('.mjcp-stage')).toBeNull();
    });

    test('Email clients: variants, widths, dark support, approximate models and named-only fonts', () => {
      expect(CLIENT_VARIANTS.map((v) => v.id)).toEqual([
        'outlook', 'outlook-com', 'outlook-com.mac', 'outlook-mac', 'gmail', 'gmail.mac', 'gmail-app', 'gmail-app.iphone', 'gmail-app-other',
        'apple-mail', 'apple-mail.iphone', 'yahoo', 'yahoo.mac', 'aol', 'aol.mac',
      ]);
      expect(variantById('apple-mail.iphone')).toMatchObject({ model: 'apple-mail-ios', width: 393, device: 'phone', dark: true });
      expect(variantById('gmail.mac')).toMatchObject({ computer: 'mac', width: 820 });
      expect(isApproximate(variantById('outlook-com')!, false)).toBe(false);
      expect(isApproximate(variantById('apple-mail')!, false)).toBe(false);
      expect(isApproximate(variantById('apple-mail')!, true)).toBe(true);
      expect(isApproximate(variantById('outlook')!, false)).toBe(true);
      const unnamed = unnamedFamilies('<p style="font-family: &quot;Open Sans&quot;, Arial">x</p>');
      expect(unnamed.families).not.toContain('Open Sans');
      expect(unnamed.families).toContain('Lato');
      expect(unnamed.files.has('Lato-Regular.woff2')).toBe(true);
      expect(unnamed.files.has('OpenSans-Variable.woff2')).toBe(false);
      expect(fitScale(820, 410)).toBe(0.5);
      expect(fitScale(380, 1000)).toBe(1);
    });

    test('Dark mode: settings round-trip, export CSS + meta tags, canvas preview', async () => {
      editor.setComponents(doc('<mj-section background-color="#ffffff"><mj-column><mj-text>A <a href="https://x.test">link</a></mj-text></mj-column></mj-section>'));
      setDarkSettings(editor, { scheme: 'light dark', background: '#111111', surface: '#1e1e1e', text: '#eeeeee', link: '#8ab4f8' });
      const saved = mjml();
      expect(saved).toContain('mahmail:dark');
      // Source stays clean: the classes are added when compiling.
      expect(saved).not.toMatch(/css-class="[^"]*mah-dark/);
      editor.setComponents(saved);
      expect(getDarkSettings(editor)).toEqual({ scheme: 'light dark', background: '#111111', surface: '#1e1e1e', text: '#eeeeee', link: '#8ab4f8' });
      expect(mjml()).toBe(saved);
      const out = await html();
      expect(out).toContain('<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">');
      expect(out).toContain('@media (prefers-color-scheme: dark)');
      expect(out).toMatch(/class="[^"]*mah-dark-surface/);
      expect(out).toMatch(/class="[^"]*mah-dark-text/);
      expect(out).toContain('[data-ogsc] .mah-dark-text div');
      expect(out).not.toContain('mahmail:dark');
      // Light only: no colors, just the scheme.
      setDarkSettings(editor, { scheme: 'light', text: '#fff' });
      expect(parseDarkCss(darkModeCss(getDarkSettings(editor)))).toEqual({ scheme: 'light' });
      expect(await html()).toContain('<meta name="color-scheme" content="light only">');
      // Off: nothing in the export.
      setDarkSettings(editor, null);
      expect(mjml()).not.toContain('mahmail:dark');
      // Canvas preview.
      setDarkSettings(editor, { scheme: 'light dark', surface: '#222222' });
      const canvasDoc = document;
      (editor.Canvas as any).getDocument = () => canvasDoc;
      setDarkPreview(editor, true);
      expect(isDarkPreview(editor)).toBe(true);
      expect(canvasDoc.documentElement.classList.contains('mah-dark-preview')).toBe(true);
      expect(canvasDoc.getElementById('mah-dark-preview')!.textContent).toBe(darkPreviewCss({ scheme: 'light dark', surface: '#222222' }));
      setDarkPreview(editor, false);
      expect(canvasDoc.getElementById('mah-dark-preview')!.textContent).toBe('');
    });

    test('dark classes go on each kind of element, once', () => {
      const out = addDarkClasses('<mjml><mj-body><mj-section css-class="a"><mj-column><mj-text>T</mj-text><mj-image src="x" /></mj-column></mj-section></mj-body></mjml>');
      expect(out).toContain('<mj-body css-class="mah-dark-body">');
      expect(out).toContain('<mj-section css-class="a mah-dark-surface">');
      expect(out).toContain('<mj-column css-class="mah-dark-surface">');
      expect(out).toContain('<mj-text css-class="mah-dark-text">');
      expect(out).toContain('<mj-image src="x" />');
      expect(addDarkClasses(out)).toBe(out);
    });
  });
});
