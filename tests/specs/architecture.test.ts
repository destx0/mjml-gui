/**
 * Velocity condition grammar, the email-client canvas preview and the dark
 * mode canvas preview.
 */
import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { MAH_CANVAS_DARK, darkModeCss, darkPreviewCss, isDarkPreview, parseDarkCss, setDarkPreview, setDarkSettings } from '../../src/darkMode';
import { getClientPreview, isClientPreview, setClientPreview } from '../../src/clientPreview';
import { CLIENT_VARIANTS, darkWord, isApproximate, unnamedFamilies, variantById } from '../../src/clientPreview/clients';
import { fitScale } from '../../src/clientPreview/ui';
import { loadMahSource } from '../../src/mah/editor';
import { velocity } from '../../src/templating/velocity';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('architecture', () => {
  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

  afterEach(async () => {
    await tick();
    editor.destroy();
  });

  const open = (body: string) =>
    loadMahSource(editor, { path: 'emails/T.mah', src: `<body width="600">\n${body}\n</body>\n`, files: {} });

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
      // Is false.
      expect(g.parseCondition('#if(!$a && $b)')).toEqual([{ variable: 'a', op: 'falsy', value: '', join: 'and' }, { variable: 'b', op: 'truthy', value: '', join: 'and' }]);
      expect(g.formatCondition('#if($x)', g.parseCondition('#if(!$a && $b)')!)).toBe('#if(!$a && $b)');
      // Too complex for the builder: code only.
      expect(g.parseCondition('#if(!($a || $b))')).toBeNull();
      expect(g.parseCondition('#if(($a || $b) && $c)')).toBeNull();
      expect(g.parseLoop('#foreach($item in $lead.Orders)')).toEqual({ item: 'item', list: 'lead.Orders' });
      expect(g.formatLoop('#foreach($x in $y)', { item: 'order', list: 'lead.Orders' })).toBe('#foreach($order in $lead.Orders)');
    });

  });

  describe('canvas previews', () => {
    test('Email clients: the canvas preview swaps in a read-only stage, switches client, and Edit restores the canvas', async () => {
      open('  <p>A</p>');
      const canvasEl = editor.Canvas.getElement() as HTMLElement;
      setClientPreview(editor, 'outlook');
      expect(isClientPreview(editor)).toBe(true);
      expect(getClientPreview(editor)!.name).toBe('Classic Outlook (Windows)');
      const stage = canvasEl.querySelector('.mjcp-stage') as HTMLElement;
      expect(stage).toBeTruthy();
      expect(stage.querySelector('[data-name]')!.textContent).toBe('Classic Outlook (Windows)');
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
        'outlook', 'outlook-com', 'outlook-com.pane', 'outlook-com.mac', 'outlook-com.wide', 'outlook-mac', 'gmail', 'gmail.mac', 'gmail.wide', 'gmail-app', 'gmail-app.iphone', 'gmail-app-other',
        'apple-mail', 'apple-mail.iphone', 'yahoo', 'yahoo.mac', 'yahoo.wide', 'aol', 'aol.mac', 'aol.wide',
      ]);
      expect(variantById('apple-mail.iphone')).toMatchObject({ model: 'apple-mail-ios', width: 393, device: 'phone', dark: true });
      expect(variantById('gmail.mac')).toMatchObject({ computer: 'mac', width: 820 });
      expect(variantById('gmail.wide')).toMatchObject({ client: 'gmail', model: 'gmail', computer: 'windows', width: 1440, device: 'desktop' });
      expect(variantById('outlook-com.pane')).toMatchObject({ model: 'outlook-com', width: 540, device: 'desktop' });
      expect(CLIENT_VARIANTS.filter((v) => !v.dark).map((v) => v.id)).toEqual(['gmail', 'gmail.mac', 'gmail.wide', 'gmail-app-other']);
      // Ours, not a model's: never shown as anything but a simulation.
      expect(CLIENT_VARIANTS.filter((v) => v.simulated).map((v) => v.id)).toEqual(['outlook-com', 'outlook-com.pane', 'outlook-com.mac', 'outlook-com.wide']);
      for (const v of CLIENT_VARIANTS.filter((c) => c.simulated)) expect([isApproximate(v, true), darkWord(v)]).toEqual([true, 'Simulated dark']);
      expect(isApproximate(variantById('gmail.wide')!, false)).toBe(false);
      expect(isApproximate(variantById('yahoo.wide')!, true)).toBe(true);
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

    test('Dark mode: light-only settings and the canvas preview', () => {
      open('  <p>A</p>');
      expect(parseDarkCss(darkModeCss({ scheme: 'light', text: '#fff' }))).toEqual({ scheme: 'light' });
      setDarkSettings(editor, { scheme: 'light dark', surface: '#222222' });
      const canvasDoc = document;
      (editor.Canvas as any).getDocument = () => canvasDoc;
      setDarkPreview(editor, true);
      expect(isDarkPreview(editor)).toBe(true);
      expect(canvasDoc.documentElement.classList.contains('mah-dark-preview')).toBe(true);
      expect(canvasDoc.getElementById('mah-dark-preview')!.textContent).toBe(darkPreviewCss({ scheme: 'light dark', surface: '#222222' }, MAH_CANVAS_DARK));
      setDarkPreview(editor, false);
      expect(canvasDoc.getElementById('mah-dark-preview')!.textContent).toBe('');
    });
  });
});
