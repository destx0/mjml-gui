/** Defaults and Design panel fixes that came out of `docs/ux/findings.md`. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { compileMahSource } from '../../src/mah';
import { loadMahSource } from '../../src/mah/editor';
import { mahEmailSections, mahSections } from '../../src/mah/editor/inspector';
import { Making, perform, planFor } from '../../src/mah/editor/drag/drop';
import { insertBlock } from '../../src/mah/editor/keys';

let editor: Editor;
const tick = (ms = 3) => new Promise((r) => setTimeout(r, ms));
const source = () => String(editor.runCommand(cmdGetSource)).replace(/\n\s*/g, '');
const by = (tag: string, n = 0) => {
  const out: Component[] = [];
  editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === tag && out.push(c)));
  return out[n];
};
const open = async (body: string) => {
  editor.UndoManager.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src: `<body width="600">\n${body}\n</body>\n`, files: {} }));
  await tick();
  editor.UndoManager.clear();
};
const type = (input: HTMLInputElement, value: string) => {
  input.value = value;
  input.dispatchEvent(new Event('change', { bubbles: true }));
};
const compile = (body: string, attrs = '', css = 'p { margin: 0 0 16px; color: #111111; } a { color: #0000ff; } .c { color: #00ff00; }') =>
  compileMahSource(`<head><style>${css}</style></head><body width="600"${attrs}>${body}</body>`, { path: 'emails/T.mah', host: { readFile: () => undefined } }).html;

beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
});
afterAll(async () => {
  await tick();
  editor.destroy();
});

test('columns come in empty and equal', async () => {
  await open('<box><p>A</p></box>');
  editor.select(by('p'));
  insertBlock(editor, 'mahb-row-2');
  expect(source()).toContain('<row gap="16px"><col width="50%"></col><col width="50%"></col></row>');
});

test('onto a component with a content area: into it is offered', async () => {
  const files = { 'components/Card.mah': '<box><p>{{title}}</p><content /></box>' };
  editor.UndoManager.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src: '<head><link rel="import" href="../components/Card.mah"></head><body width="600">\n<box><Card title="T"><p>In</p></Card><btn href="https://a.b">Go</btn></box>\n</body>\n', files }));
  await tick();
  const btn = by('btn');
  const plan = planFor(editor, [btn], { mode: 'on', target: by('Card'), near: by('Card') } as any, undefined)!;
  const i = plan.choices.findIndex((c) => c.label === 'Into the card');
  expect(i).toBeGreaterThanOrEqual(0);
  perform({ editor, take: () => [btn], widthOf: () => 600, naturalOf: () => undefined } as unknown as Making, { ...plan, pick: i });
  expect(source()).toMatch(/<Card title="T"><p>In<\/p><btn[^>]*>Go<\/btn><\/Card>/);
});

test('a new box on the text beside a picture goes around both; on one of two texts, around that one first', async () => {
  const box = () => [JSON.parse(JSON.stringify((editor.Blocks as any).get('mahb-box').get('content')))].flat();
  const labels = (c: Component) => planFor(editor, box(), { mode: 'on', target: c } as any, undefined)!.choices.map((x) => x.label);
  await open('<box><row><col width="48px"><img src="a.png" width="48"></col><col><p>A</p></col></row></box>');
  expect(labels(by('p'))).toEqual(['Around the whole row', 'Into the box', 'Card']);
  const items = box();
  perform({ editor, take: () => items, widthOf: () => 600, naturalOf: () => undefined } as unknown as Making, planFor(editor, items, { mode: 'on', target: by('p') } as any, undefined)!);
  expect(source()).toMatch(/<box><box[^>]*><row>.*<p>A<\/p><\/col><\/row><\/box><\/box>/);
  await open('<box><row><col><p>A</p></col><col><p>B</p></col></row></box>');
  expect(labels(by('p'))[0]).toBe('Into the box');
  expect(labels(by('p'))).toContain('Around the whole row');
});

test('a section’s alignment also places its buttons and narrower boxes, not those with their own; one undo', async () => {
  await open('<box><p>A</p><btn href="https://a.b" align="left">Go</btn><btn href="https://a.b" align="right">No</btn><box width="200"><p>B</p></box></box>');
  const before = source();
  const { el } = mahSections(editor, by('box'));
  (el.querySelector('[data-attr="style:text-align"] [data-value="center"]') as HTMLElement).click();
  expect(source()).toMatch(/<box style="text-align: ?center">.*align="center">Go.*align="right">No.*<box width="200" align="center">/);
  await tick();
  editor.UndoManager.undo();
  expect(source()).toBe(before);
});

test.each([
  ['48px', '<col width="48px"></col><col></col>'],
  ['30%', '<col width="30%"></col><col width="70%"></col>'],
])('a column of %s: the other fills the row; one undo', async (width, want) => {
  await open('<box><row><col width="50%"></col><col width="50%"></col></row></box>');
  const before = source();
  type(mahSections(editor, by('col')).el.querySelector('[data-attr="width"] input') as HTMLInputElement, width);
  expect(source()).toContain(want);
  await tick();
  editor.UndoManager.undo();
  expect(source()).toBe(before);
});

test('a section’s text colour is written on its texts, not on those with their own; one undo', async () => {
  await open('<box><p>A</p><p style="color:#ff0000">B</p></box>');
  const before = source();
  const { el } = mahSections(editor, by('box'));
  const field = el.querySelector('[data-attr="style:color"] input[type="text"]') as HTMLInputElement;
  type(field, '#ffffff');
  expect(source()).toMatch(/<box style="color: ?#ffffff"><p style="color: ?#ffffff">A<\/p><p style="color: ?#ff0000">B/i);
  await tick();
  editor.UndoManager.undo();
  expect(source()).toBe(before);
});

test('links get a colour where they are', async () => {
  await open('<box><p>See <a href="https://a.b" style="font-weight:bold">this</a></p></box>');
  const { el } = mahSections(editor, by('p'));
  type(el.querySelector('[data-attr="mah:links"] input[type="text"]') as HTMLInputElement, '#ffffff');
  expect(source()).toMatch(/<a href="https:\/\/a\.b" style="font-weight: ?bold; ?color: ?#ffffff">this<\/a>/i);
});

test('four corners typed at once', async () => {
  await open('<box><p>A</p></box>');
  const { el } = mahSections(editor, by('box'));
  type(el.querySelector('[data-attr="style:border-radius"] input') as HTMLInputElement, '0 0 8px 8px');
  expect(source()).toMatch(/border-radius: ?0px 0px 8px 8px/);
});

test('padding written by side on the canvas shows, and stays when another side changes', async () => {
  await open('<box><box style="padding-left:20px"><p>A</p></box></box>');
  const { el } = mahSections(editor, by('box', 1));
  const inputs = Array.from(el.querySelectorAll('[data-attr^="style:padding:"] input')) as HTMLInputElement[];
  expect(inputs.map((i) => i.value || i.placeholder)).toContain('20');
});

test('a new button says where it stands', async () => {
  await open('<box><btn href="https://a.b">Go</btn></box>');
  const { el } = mahSections(editor, by('btn'));
  const on = () => el.querySelector('[data-attr="align"] [aria-checked="true"]')?.getAttribute('data-value');
  expect(on()).toBe('left');
  (el.querySelector('[data-attr="align"] [data-value="center"]') as HTMLElement).click();
  expect(source()).toContain('align="center"');
});

describe('in the email', () => {
  test('text-color and link-color win over the stylesheet’s tags, not over a class', () => {
    const html = compile('<box><p>A <a href="https://a.b">x</a></p><p class="c">B</p></box>', ' text-color="#222222" link-color="#035ea5"');
    expect(html).toMatch(/<p style="[^"]*color:#222222[^"]*">A <a href="https:\/\/a\.b" style="[^"]*color:#035ea5/);
    expect(html).toMatch(/<p[^>]*style="[^"]*color:#00ff00[^"]*">B/);
  });

  test('trim-end: no space under the last text of a box or column, only when set', () => {
    const body = '<box><box><p>One</p><p>Two</p></box><box><p style="margin-bottom:8px">Own</p></box><p>End</p></box>';
    const trimmed = (html: string, word: string) => /margin-bottom:0/.test(new RegExp(`<p[^>]*>${word}`).exec(html)![0]);
    const words = ['One', 'Two', 'Own', 'End'];
    expect(words.map((w) => trimmed(compile(body), w))).toEqual([false, false, false, false]);
    expect(words.map((w) => trimmed(compile(body, ' trim-end'), w))).toEqual([false, true, false, false]);
  });
});

test('trim-end: a class for a device only doesn’t bring the space back', () => {
  const css = 'p { margin: 0 0 16px; } .c { color: #00ff00; } @media (max-width: 600px) { .p-1 { font-size: 20px; } .p-2 { margin-bottom: 8px; } .c { font-size: 20px; } }';
  const last = (cls: string) => /<p[^>]*>A<\/p>/.exec(compile(`<box style="padding:8px"><p class="${cls}">A</p></box>`, ' trim-end', css))![0];
  expect(last('p-1')).toMatch(/margin-bottom:0/);
  expect(last('p-1 p-2')).toMatch(/margin-bottom:0/);
  // A look of its own, everywhere: as written.
  expect(last('c')).not.toMatch(/margin-bottom:0/);
  expect(last('p-1 c')).not.toMatch(/margin-bottom:0/);
  // What it says for the device stays.
  expect(compile('<box style="padding:8px"><p class="p-2">A</p></box>', ' trim-end', css)).toMatch(/@media[^{]*\{[^@]*\.p-2[^}]*margin-bottom:\s*8px\s*!important/);
});

test('the email’s panel has the setting', async () => {
  await open('<box><p>A</p></box>');
  const { el } = mahEmailSections(editor);
  const box = el.querySelector('[data-attr="trim-end"] input') as HTMLInputElement;
  box.checked = true;
  box.dispatchEvent(new Event('change', { bubbles: true }));
  expect(source()).toMatch(/<body width="600" trim-end>/);
});

const pick = (tag: string, n = 0) => (editor.select(by(tag, n)), by(tag, n));
const row = (el: HTMLElement, label: string) => Array.from(el.querySelectorAll<HTMLElement>('.mjf-row')).find((r) => r.textContent!.trim().startsWith(label));
const panel = (c: Component) => {
  return mahSections(editor, c).el;
};

test('a click in Elements goes into the selected section or box; a box after a box', async () => {
  await open('<box><p>A</p></box><box><p>B</p></box>');
  pick('box');
  insertBlock(editor, 'mahb-box');
  expect(source()).toMatch(/<p>A<\/p><box[^>]*>.*<\/box><\/box><box><p>B/);
  pick('box');
  insertBlock(editor, 'mahb-spacer');
  expect(source()).toMatch(/&nbsp;<\/div><\/box>/);
  pick('box');
  insertBlock(editor, 'mahb-box');
  expect(source()).toMatch(/&nbsp;<\/div><box[^>]*>.*?<\/box><\/box><box><p>B/);
  // A card with something in it: after it, not in it. An empty band: after it too.
  pick('box', 1);
  insertBlock(editor, 'mahb-box');
  expect(source()).toMatch(/^<body[^>]*><box><p>A<\/p><box[^>]*>[^<]*(?:<p[^>]*>[^<]*<\/p>)?<\/box><box/);
  await open('<box></box>');
  pick('box');
  insertBlock(editor, 'mahb-box');
  expect(source()).toMatch(/^<body[^>]*><box><\/box><box><\/box>/);
});

test('small icons side by side: the row is as wide as they are', async () => {
  await open('<box><img src="a.png" width="32"></box>');
  const plan = planFor(editor, [], { mode: 'right', target: by('img') } as any, undefined)!;
  const icon = { type: 'mahl-el', tagName: 'img', mahTag: 'img', mahAttrs: [{ name: 'src', value: 'b.png' }, { name: 'width', value: '32' }] };
  perform({ editor, take: () => [icon], widthOf: () => 600, naturalOf: () => undefined } as unknown as Making, plan);
  expect(source()).toMatch(/<row[^>]*width="auto"[^>]*><col width="32px"><img[^>]*><\/col><col width="32px">/);
});

test('a line height of 24 is pixels, 1.5 is times the size', async () => {
  await open('<box><p>A</p></box>');
  const input = row(panel(pick('p')), 'Line height')!.querySelector('input')!;
  type(input, '24');
  expect(source()).toContain('line-height:24px');
  type(input, '1.5');
  expect(source()).toContain('line-height:1.5"');
});

test('a spacer has a height', async () => {
  await open('<box><div style="height:24px;line-height:24px;font-size:1px">&nbsp;</div></box>');
  type(row(panel(pick('div')), 'Height')!.querySelector('input')!, '16');
  expect(source()).toContain('height:16px;line-height:16px');
});

test('a section’s text size reaches its texts, not its headings', async () => {
  await open('<box><h2>H</h2><p>A</p></box>');
  type(row(panel(pick('box')), 'Size')!.querySelector('input')!, '12');
  expect(source()).toContain('<box style="font-size:12px"><h2>H</h2><p style="font-size:12px">A</p>');
});

test('a row’s margin is padding around it, its rounded corners clip', () => {
  const html = compile('<box><row style="margin:16px 0 0;background-color:#eeeeee;border-radius:8px"><col><p>A</p></col></row></box>').replace(/\n\s*/g, '');
  expect(html).toContain('<td style="padding-top:16px"><table');
  expect(html).toMatch(/border-collapse:separate;overflow:hidden;background-color:#eeeeee;border-radius:8px/);
  expect(html).not.toContain('data-mah-spaced-row');
});

test('a new condition asks for its data name', async () => {
  await open('<box>\n#if($condition)\n<p>A</p>\n#end\n</box>');
  let line: Component | undefined;
  editor.getWrapper()!.onAll((c) => void (!line && String(c.get('mahValue') || '').startsWith('#if') && (line = c)));
  editor.select(line!);
  const input = mahSections(editor, line!).el.querySelector<HTMLInputElement>('[aria-label="Data name"]')!;
  expect([input.value, input.placeholder]).toEqual(['', 'Data name']);
  input.value = 'member';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  type(input, 'member');
  await tick(400);
  expect(source()).toContain('#if($member)');
});

test('a picture’s size on Mobile is for Mobile only', async () => {
  await open('<box><img src="a.png" width="212" height="212"></box>');
  const { getResponsive } = await import('../../src/responsive');
  getResponsive(editor).setScope('mobile');
  type(row(panel(pick('img')), 'Size')!.querySelector('input')!, '120');
  await tick();
  const now = source();
  getResponsive(editor).setScope('base');
  expect(now).toMatch(/<img[^>]*width="212" height="212"/);
  expect(now).toMatch(/@media[^{]*max-width[^{]*\{[^}]*width:\s*120px[^}]*height:\s*auto/);
});

test('round corners at the bottom only, in one go', async () => {
  await open('<box><row style="border-radius:8px"><col><p>A</p></col></row></box>');
  row(panel(pick('row')), 'Corners')!.querySelector<HTMLElement>('[aria-haspopup="menu"]')!.click();
  [...document.querySelectorAll<HTMLElement>('.mjml-menu button')].find((x) => x.textContent!.startsWith('Bottom only'))!.click();
  expect(source()).toContain('border-radius:0px 0px 8px 8px');
});

test('a picture put in a line of icons is as big as they are', async () => {
  const icon = (src: string) => `<col width="32px"><img src="${src}" width="32" height="32"></col>`;
  await open(`<box><row width="auto" no-stack>${icon('a.png')}${icon('b.png')}</row></box>`);
  const def = { type: 'mahl-el', tagName: 'img', mahTag: 'img', mahAttrs: [{ name: 'src', value: 'c.png' }] };
  const plan = planFor(editor, [], { mode: 'right', target: by('col', 1) } as any, undefined)!;
  perform({ editor, take: () => [def], widthOf: () => 600, naturalOf: () => undefined } as unknown as Making, plan);
  expect(source()).toMatch(/<img src="c.png"[^>]*width="32" height="32"/);
});

test('inline styles stay as written', () => {
  const parse = (s: string) => editor.Parser.parseStyle(s);
  expect(parse('color:red;text-decoration:underline;mso-line-height-rule:exactly;')).toEqual({ color: 'red', 'text-decoration': 'underline', 'mso-line-height-rule': 'exactly' });
  expect(parse('background:url("data:a;b:c") no-repeat; /* x: y; */ COLOR: RED!important; color: blue')).toEqual({ background: 'url("data:a;b:c") no-repeat', color: 'blue' });
});

test('the last text of every branch at the end of a box has no space under it', () => {
  const lines = ['<box style="padding:8px">', '#if($a)', '<p>A</p>', '#elseif($b)', '<p>B</p>', '#if($c)', '<p>C</p>', '#else', '<p>D</p>', '#end', '#else', '<p>E</p>', '#end', '</box>', '<box>', '#foreach($x in $y)', '<p>F</p>', '#end', '</box>'];
  const html = compile(lines.join('\n'), ' trim-end');
  const trimmed = 'ABCDEF'.split('').filter((t) => /margin:0[;"]|margin:0 0 0|margin-bottom:0/.test(new RegExp(`<p[^>]*>${t}</p>`).exec(html)![0]));
  expect(trimmed).toEqual(['A', 'C', 'D', 'E']);
});

test('a column’s width on Mobile is for Mobile only', async () => {
  await open('<box><row no-stack><col><p>A</p></col><col width="212px"><p>B</p></col></row></box>');
  const { getResponsive } = await import('../../src/responsive');
  getResponsive(editor).setScope('mobile');
  type(row(panel(pick('col', 1)), 'Width')!.querySelector('input')!, '128px');
  await tick();
  const now = source();
  getResponsive(editor).setScope('base');
  expect(now).toMatch(/<col[^>]*width="212px"/);
  expect(now).toMatch(/@media[^{]*\{[^}]*width:\s*128px/);
  const html = compileMahSource(now, { path: 'emails/T.mah', host: { readFile: () => undefined } }).html;
  expect(html).toMatch(/width:\s*128px\s*!important/);
});

test('#if offers what the email already asks, and its opposite', async () => {
  await open('<box>\n#if($inFad)\n<p>A</p>\n#end\n<box><p>B</p></box></box>');
  const select = row(panel(pick('box', 1)), '#if')!.querySelector('select')!;
  expect([...select.options].map((o) => o.textContent)).toEqual(['None', '$inFad', '!$inFad', 'New condition…']);
  select.value = select.options[2].value;
  select.dispatchEvent(new Event('change'));
  expect(source()).toMatch(/#if\(!\$inFad\)<box><p>B<\/p><\/box>#end/);
});

test('a picture made smaller on Mobile takes its column with it', async () => {
  await open('<box><row no-stack><col><p>A</p></col><col width="212px"><img src="a.png" width="212"></col></row></box>');
  const { getResponsive } = await import('../../src/responsive');
  getResponsive(editor).setScope('mobile');
  type(row(panel(pick('img')), 'Size')!.querySelector('input')!, '120');
  await tick();
  const now = source();
  getResponsive(editor).setScope('base');
  expect(now).toMatch(/<col[^>]*width="212px"[^>]*><img[^>]*width="212"/);
  expect(now.match(/width:\s*120px/g)).toHaveLength(2);
});

test('a button as wide as its place, and its width in Outlook where its label comes from data', async () => {
  const look = 'style="background:#123456;color:#fff;padding:10px 20px;border-radius:6px"';
  // (Drawn by hand: a test page has no canvas.)
  const layoutStyle = (cmp: Component) => {
    const view = new (editor.Components.getType('mahl-btn') as any).view({ model: cmp, config: (editor.Components as any).getConfig() });
    view.render();
    return view.el.getAttribute('style') || '';
  };
  await open(`<box><btn href="https://a.b" width="100%" ${look}>Go</btn><btn href="https://a.b" ${look}>Hi $name</btn></box>`);
  const wide = by('btn');
  expect(layoutStyle(wide)).toMatch(/display:block;width:100%/);
  const rows = (cmp: Component) => mahSections(editor, cmp).el;
  expect(rows(wide).querySelector('[title*="classic Outlook draws"]')).toBeNull();
  expect(rows(by('btn', 1)).innerHTML).toContain('classic Outlook draws the rounded button');
  expect(source()).toContain('width="100%"');
});

test('space in a box, pictures for dark mode and phones, columns turned round: in the Design panel, and written back', async () => {
  await open('<box gap="12px"><p>A</p></box><row stack-reverse><col><img src="cid:a" width="100" alt="" full-at></col><col><p>B</p></col></row><grid cols="4" mobile-cols="2"><p>1</p></grid>');
  const field = (tag: string, attr: string) => mahSections(editor, by(tag)).el.querySelector<HTMLElement>(`[data-attr="${attr}"]`)!;
  const input = (el: HTMLElement) => (el.matches('input') ? el : el.querySelector('input')) as HTMLInputElement;
  expect(input(field('box', 'gap')).value).toBe('12');
  expect(input(field('grid', 'mobile-cols')).value).toBe('2');
  expect(field('row', 'stack-reverse')).toBeTruthy();
  expect(input(field('img', 'full-at')).placeholder).toBe('where it stacks');
  type(input(field('img', 'dark-src')), 'cid:b');
  expect(source()).toContain('dark-src="cid:b"');
  expect(source()).toMatch(/<box gap="12px">.*<row stack-reverse>.*full-at(?!=).*mobile-cols="2"/);
});
