import { readFileSync, readdirSync } from 'fs';
import * as sass from 'sass';
import { compileMah, registerSass } from '../../src/mah';
import { DEMO_DATA } from '../../src/mah/editor/demoData';
import { optimizeHtml } from '../../src/optimizeHtml';
import { productionHtml } from '../../src/production';
import { DEFAULT_APP_PREFERENCES, appPreferences } from '../../src/settings/preferences';
import { velocity } from '../../src/templating/velocity';

registerSass(sass);

const T = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">';
const table = (cells: string) => `${T}<tr>${cells}</tr></table>`;
const page = (body: string, css = '') => `<!doctype html><html><head>${css && `<style>${css}</style>`}</head><body>${body}</body></html>`;
/** The body after the optimizer. */
const run = (body: string, css = '') => /<body>([\s\S]*)<\/body>/.exec(optimizeHtml(page(body, css)))![1];
/** A wrapper that says nothing. */
const bare = (inner: string) => table(`<td>${inner}</td>`);
const P = '<p style="margin:0">a</p>';
const cell = (inner: string, more = ' class="k"') => `<td${more}>${inner}</td>`;

describe('tables', () => {
  test('a one-cell table that says nothing goes', () => {
    expect(run(table(cell(bare(P))))).toBe(table(cell(P)));
  });

  test('it stays where its content’s margin would meet a neighbour’s', () => {
    const p = '<p style="margin:0 0 16px">a</p>';
    const same = table(cell(`${bare(p)}<p style="margin:8px 0 0">b</p>`));
    expect(run(same)).toBe(same);
    expect(run(table(cell(`${bare(p)}${P}`)))).toBe(table(cell(`${p}${P}`)));
  });

  test('it stays where Outlook would pass the cell’s alignment or text style on', () => {
    for (const more of [' align="center"', ' style="color:#ff0001"', ' style="text-align:center"']) {
      const same = table(cell(bare(P), more));
      expect(run(same)).toBe(same);
    }
  });

  test('a table in a cell: one table, paddings added up', () => {
    const inner = table(cell(P, ' style="padding:8px 16px"'));
    expect(run(table(cell(inner, ' style="background-color:#eeeeef;padding:4px"')))).toBe(table(cell(P, ' style="background-color:#eeeeef;padding:12px 20px"')));
    const both = table(cell(inner, ' class="x" style="padding:4px"'));
    expect(run(both, '@media (max-width:600px){.x{padding:0!important}}')).toBe(both);
  });

  test('neighbours with the same columns share a table; other widths don’t', () => {
    const row = (w: number) => `<td width="${w}">x</td><td>y</td>`;
    expect(run(`${table(row(40))}\n${table(row(40))}`)).toBe(`${T}<tr>${row(40)}</tr><tr>${row(40)}</tr></table>`);
    const other = table(row(40)) + table(row(50));
    expect(run(other)).toBe(other);
  });

  test('cellpadding and cellspacing stay, border="0" goes', () => {
    expect(run('<table border="0" cellpadding="0" cellspacing="0" width="600"><tr><td>a</td></tr></table>')).toBe('<table cellpadding="0" cellspacing="0" width="600"><tr><td>a</td></tr></table>');
  });

  test('rules that pick elements by their place keep every table', () => {
    const same = table(cell(bare(P)));
    expect(run(same, '@media (max-width:600px){td > table{width:50%!important}}')).toBe(same);
  });
});

describe('Outlook’s wrappers', () => {
  const open = (w: number) => `<!--[if mso]><table role="presentation" align="center" width="${w}"><tr><td><![endif]-->`;
  const close = '<!--[if mso]></td></tr></table><![endif]-->';
  const d = '<div style="max-width:600px">a</div>';
  test('closed and opened just the same: one wrapper', () => {
    expect(run(`${open(600)}${d}${close}\n${open(600)}${d}${close}\n${open(600)}${d}${close}`)).toBe(`${open(600)}${d}${d}${d}${close}`);
  });
  test('other widths, or Velocity between, stay', () => {
    const other = `${open(600)}${d}${close}${open(500)}${d}${close}`;
    expect(run(other)).toBe(other);
    const code = `${open(600)}${d}${close}\n#if($a)\n${open(600)}${d}${close}\n#end\n`;
    expect(run(code)).toBe(code);
  });
});

describe('styles', () => {
  test('said twice or in four pieces: once', () => {
    expect(run('<td style="color:red;padding-top:1px;padding-right:2px;padding-bottom:1px;padding-left:2px;color:red">a</td>')).toBe('<td style="padding:1px 2px;color:red">a</td>');
  });

  test('short colours in styles, never in bgcolor', () => {
    expect(run('<td bgcolor="#ffffff" style="color:#112233">a</td>')).toBe('<td bgcolor="#ffffff" style="color:#123">a</td>');
  });

  test('what a tag or attribute says already; a heading keeps its margin', () => {
    expect(run('<h2 style="margin:0;font-weight:bold">a</h2>')).toBe('<h2 style="margin:0">a</h2>');
    expect(run('<table><tr><td valign="top" width="40" bgcolor="#ffffff" style="vertical-align:top;width:40px;background-color:#ffffff">a</td></tr></table>')).toBe('<table><tr><td valign="top" width="40" style="background-color:#fff">a</td></tr></table>');
    const ruled = '<h2 style="margin:0;font-weight:bold">a</h2>';
    expect(run(ruled, 'h2{font-weight:normal}')).toBe(ruled);
  });

  test('size and colour all texts share go on the cell, not on a div', () => {
    const p = '<p style="margin:0;font-size:16px;color:#123456">a</p>';
    expect(run(table(cell(p + p)))).toBe(table(cell(P + P, ' class="k" style="font-size:16px;color:#123456"')));
    expect(run(`<div>${p}${p}</div>`)).toBe(`<div>${p}${p}</div>`);
  });

  test('the main font once, with Outlook’s rule; another font keeps its own', () => {
    const p = (font: string) => `<p style="margin:0;font-family:${font}">a</p>`;
    const out = optimizeHtml(page(`<div role="article">${p('Arial').repeat(12)}<table><tr><td style="font-family:Georgia">${P}</td></tr></table></div>`));
    expect(out).toContain('<!--[if mso]><style>p,h1,h2,h3,h4,h5,h6,td,li{font-family:Arial}</style><![endif]--></head>');
    expect(out).toContain(`<div role="article" style="font-family:Arial">${P.repeat(12)}`);
    // Outlook's rule would reach the paragraph: its font is said there.
    expect(out).toContain('<td style="font-family:Georgia"><p style="margin:0;font-family:Georgia">a</p>');
  });

  test('text without a font from anywhere: nothing is shared', () => {
    const p = '<p style="margin:0;font-family:Arial">a</p>';
    const body = `<div role="article">${p.repeat(12)}${P}</div>`;
    expect(run(body)).toBe(body);
  });
});

describe('left as it is', () => {
  test.each([
    ['no doctype', '<p style="color:#112233">a</p>'],
    ['tags that don’t pair up', page('<div><p style="color:#112233">a</div>')],
    ['a tag opened in one branch', page('#if($a)\n<div style="color:#112233">\n#else\n<div>\n#end\n<p>a</p></div>')],
    ['Velocity in the CSS', page('<p style="color:#112233">a</p>', '.a{color:$c}')],
    ['rules that read the styles', page('<p style="color:#112233">a</p>', '[style*="#112233"]{color:red}')],
  ])('%s', (_n, html) => expect(optimizeHtml(html)).toBe(html));

  test('a tag with Velocity in it', () => {
    const p = '<p style="color:$c;background:#112233">a</p><td #if($a) style="color:#112233"#end>b</td>';
    expect(run(p)).toBe(p);
  });
});

describe('a letter with Velocity', () => {
  const ROOT = 'examples/nest-retirement';
  const files: Record<string, string> = {};
  for (const dir of ['emails', 'components', 'styles']) for (const f of readdirSync(`${ROOT}/${dir}`)) files[`${dir}/${f}`] = readFileSync(`${ROOT}/${dir}/${f}`, 'utf8');
  const { html } = compileMah('emails/Retirement.mah', { readFile: (p) => files[p] });
  const scenarios: Record<string, Record<string, string>> = JSON.parse(DEMO_DATA).$scenarios;
  const words = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const links = (h: string) => h.match(/(href|src)="[^"]*"/g);
  afterEach(() => appPreferences.set({ exportOptimize: DEFAULT_APP_PREFERENCES().exportOptimize }));

  test('off at first', () => {
    expect(DEFAULT_APP_PREFERENCES().exportOptimize).toBe(false);
    const off = productionHtml(html, { mode: 'minified' });
    appPreferences.set({ exportOptimize: true });
    expect(productionHtml(html, { mode: 'minified' }).length).toBeLessThan(off.length * 0.9);
  });

  test('every directive and variable is still there, every scenario reads the same', () => {
    const out = optimizeHtml(html);
    const code = (h: string) => h.match(/^\s*#(if|elseif|else|end|set|foreach).*$/gm)!.map((l) => l.trim());
    expect(code(out)).toEqual(code(html));
    for (const data of Object.values(scenarios)) {
      const [a, b] = [velocity.render(html, data), velocity.render(out, data)].map(String);
      expect(words(b)).toBe(words(a));
      expect(links(b)).toEqual(links(a));
      const count = (h: string, re: RegExp) => (h.match(re) || []).length;
      for (const t of ['table', 'tr', 'td', 'div']) expect([t, count(b, new RegExp(`<${t}\\b`, 'g'))]).toEqual([t, count(b, new RegExp(`</${t}>`, 'g'))]);
    }
  });

  test('a second run changes nothing', () => {
    const once = optimizeHtml(html);
    expect(optimizeHtml(once)).toBe(once);
  });
});
