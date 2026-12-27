/** What the styles are for (`inspector/deviceStrip.ts`): Base or a device, what each has of its own, and going there. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/core/contracts';
import { DesignPanel, createDesignPanel } from '../../src/inspector';
import { loadMahSource } from '../../src/mah/editor';
import { getResponsive } from '../../src/responsive';

const SRC = `<head>
  <style>
    @media (max-width: 991px) { .t { font-size: 15px; } }
    @media (max-width: 600px) { h2 { font-size: 20px; } .t { font-size: 14px; padding-left: 8px; padding-right: 8px; } }
  </style>
</head>
<body stack-at="600px" class="email">
  <box>
    <h2>A</h2>
    <p class="t" style="font-size: 16px">B</p>
    <p>C</p>
  </box>
</body>
`;
let editor: Editor;
let panel: DesignPanel;
let host: HTMLElement;
const settle = () => new Promise((r) => setTimeout(r, 60));
const device = (tier: string) => host.querySelector<HTMLButtonElement>(`[data-device="${tier}"]`)!;
const count = (tier: string) => device(tier).querySelector('.mjf-devices-count')!.textContent;
const marks = () => Array.from(host.querySelectorAll<HTMLButtonElement>('.mjf-dev'));
const says = () => marks().map((m) => m.getAttribute('aria-label'));
const pick = async (text: string) => {
  let hit: Component | undefined;
  editor.getWrapper()!.onAll((c) => void (c.get('content') === text && (hit = c)));
  editor.select(hit!);
  await settle();
};
beforeEach(async () => {
  localStorage.clear();
  await new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });
  loadMahSource(editor, { path: 'emails/T.mah', src: SRC, files: {} });
  host = document.body.appendChild(document.createElement('div'));
  panel = createDesignPanel(editor, host);
  await settle();
});
afterEach(() => (panel.destroy(), host.remove(), editor.destroy()));

test('Base says what each device has of its own', async () => {
  await pick('B');
  expect(Array.from(host.querySelectorAll('[data-device]'), (b) => b.getAttribute('data-device'))).toEqual(['base', 'desktop', 'tablet', 'mobile']);
  expect(device('base').getAttribute('aria-checked')).toBe('true');
  expect([count('mobile'), count('tablet'), count('desktop'), count('base')]).toEqual(['2', '1', '', '']);
  expect(device('mobile').title).toContain('Size: 14px');
  expect(says().sort()).toEqual(['Padding on Mobile: left 8px, right 8px', 'Size on Mobile: 14px', 'Size on Tablet: 15px']);
  await pick('C');
  expect([count('mobile'), count('tablet')]).toEqual(['', '']);
  expect(marks()).toEqual([]);
});

test('a mark leads to that value, on its device', async () => {
  await pick('B');
  marks().find((m) => m.getAttribute('aria-label') === 'Size on Mobile: 14px')!.click();
  await settle();
  expect([getResponsive(editor).getScope(), getResponsive(editor).getTier()]).toEqual(['mobile', 'mobile']);
  const field = document.activeElement as HTMLInputElement;
  expect([field.getAttribute('aria-label'), field.value]).toEqual(['Font size', '14']);
  expect(says()).toEqual(['Size on Tablet: 15px']);
});

test('devices switch by click and arrow keys; what is set there is counted at once and can be cleared', async () => {
  await pick('C');
  device('mobile').focus();
  device('mobile').click();
  await settle();
  expect(device('mobile').getAttribute('aria-checked')).toBe('true');
  expect(document.activeElement).toBe(device('mobile'));
  const size = host.querySelector<HTMLInputElement>('[data-attr="style:font-size"] input')!;
  size.value = '13';
  size.dispatchEvent(new Event('change'));
  await settle();
  expect(count('mobile')).toBe('1');
  host.querySelector<HTMLButtonElement>('.mjf-devices-clear')!.click();
  await settle();
  expect(count('mobile')).toBe('');
  expect(String(editor.runCommand(cmdGetSource))).not.toContain('13px');
  device('mobile').focus();
  device('mobile').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  await settle();
  expect(getResponsive(editor).getScope()).toBe('tablet');
  expect(document.activeElement).toBe(device('tablet'));
});

const setSize = async (value: string) => {
  const size = host.querySelector<HTMLInputElement>('[data-attr="style:font-size"] input')!;
  size.value = value;
  size.dispatchEvent(new Event('change'));
  await settle();
};
const source = () => String(editor.runCommand(cmdGetSource));

test('looking at another width edits the base as before, until a device is chosen', async () => {
  await pick('C');
  const ctrl = getResponsive(editor);
  ctrl.setTier('mobile');
  await settle();
  expect([ctrl.getScope(), ctrl.getTier()]).toEqual(['base', 'mobile']);
  expect(device('base').getAttribute('aria-checked')).toBe('true');
  expect(host.querySelector<HTMLElement>('.mjf-scope')!.hidden).toBe(true);
  await setSize('17');
  expect(source()).toContain('<p style="font-size:17px">C</p>');
  // And the other way: the canvas at another width, a device's own still edited.
  device('tablet').click();
  await settle();
  ctrl.setTier('desktop');
  await settle();
  expect([ctrl.getScope(), ctrl.getTier()]).toEqual(['tablet', 'desktop']);
});

test('a device says it is edited, with the way back; the canvas goes there and back', async () => {
  await pick('C');
  const ctrl = getResponsive(editor);
  device('tablet').click();
  await settle();
  const note = host.querySelector<HTMLElement>('.mjf-scope')!;
  expect(note.hidden).toBe(false);
  expect(note.textContent).toContain('Editing Tablet overrides');
  expect(ctrl.getTier()).toBe('tablet');
  note.querySelector<HTMLButtonElement>('.mjf-scope-back')!.click();
  await settle();
  expect([ctrl.getScope(), ctrl.getTier()]).toEqual(['base', 'desktop']);
});

test('Desktop has values of its own: in @media from its width up, nothing inline', async () => {
  await pick('C');
  device('desktop').click();
  await settle();
  await setSize('19');
  expect(count('desktop')).toBe('1');
  expect(source()).toMatch(/@media screen and \(min-width: \d+px\) \{\s*\.[\w-]+ \{ font-size: 19px;? \}/);
  expect(source()).not.toMatch(/style="font-size: ?19px/);
  device('base').click();
  await settle();
  expect(says()).toEqual(['Size on Desktop: 19px']);
  expect(host.querySelector<HTMLInputElement>('[data-attr="style:font-size"] input')!.value).toBe('');
});

test('another email starts in the base', async () => {
  device('mobile').click();
  await settle();
  loadMahSource(editor, { path: 'emails/Other.mah', src: SRC, files: {} });
  await settle();
  expect(getResponsive(editor).getScope()).toBe('base');
});

test('nothing selected: the text styles of the whole email', async () => {
  editor.select(undefined as any);
  await settle();
  expect(count('mobile')).toBe('1');
  expect(device('mobile').title).toContain('H2 Size: 20px');
  // "For" shows plain texts: no mark until H2 is on show.
  expect(marks()).toEqual([]);
  host.querySelector<HTMLButtonElement>('[data-attr="kind"] [data-value="h2"]')!.click();
  await settle();
  expect(says()).toEqual(['Size on Mobile: 20px']);
});
