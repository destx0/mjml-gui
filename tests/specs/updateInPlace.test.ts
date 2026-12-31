import { updateInPlace } from '../../src/clientPreview/updateInPlace';

/** What a frame holds: this DOM gives a real one no document. */
const page = (body: string, css = '', sandbox: string | null = null) => {
  const contentDocument = document.implementation.createHTMLDocument('');
  contentDocument.documentElement.innerHTML = `<head><style>${css}</style></head><body>${body}</body>`;
  return { contentDocument, getAttribute: () => sandbox } as unknown as HTMLIFrameElement;
};
const bodyOf = (f: HTMLIFrameElement) => f.contentDocument!.body;

test('the elements that stay are the same ones, whatever comes before them', () => {
  const shown = page('<table><tbody><tr><td class="a">One</td></tr></tbody></table><p id="p" data-el-path="s4">Two</p>');
  const p = bodyOf(shown).querySelector('p')!;
  const td = bodyOf(shown).querySelector('td')!;
  const html = '<h1 data-el-path="s1">New</h1><table><tbody><tr><td class="a" style="color: red">One!</td></tr></tbody></table><p id="p" data-el-path="s5">Two</p>';
  expect(updateInPlace(shown, page(html))).toBe(true);
  expect(bodyOf(shown).innerHTML).toBe(html);
  expect(bodyOf(shown).querySelector('p')).toBe(p);
  expect(bodyOf(shown).querySelector('td')).toBe(td);
});

test('any page becomes any other', () => {
  const pages = ['<p>a</p><p class="x">b</p><p>c</p>', '<p>c</p>text<b>d</b><p class="x">b2</p>', '', '<div><p>a</p></div><!-- note --><p class="y">b</p><p>c</p><p>d</p>', '<ul><li>1</li><li>2</li></ul>', '<ul><li>2</li></ul><p>a</p>'];
  pages.forEach((from) =>
    pages.forEach((to) => {
      const shown = page(from);
      expect(updateInPlace(shown, page(to))).toBe(true);
      expect(bodyOf(shown).innerHTML).toBe(to);
    }),
  );
});

test('the Inspector’s own nodes stay', () => {
  const shown = page('<p>a</p>');
  const guest = shown.contentDocument!.createElement('div');
  guest.className = '__chobitsu-hide__';
  bodyOf(shown).append(guest);
  expect(updateInPlace(shown, page('<p>b</p><p>c</p>'))).toBe(true);
  expect(guest.isConnected).toBe(true);
  expect(bodyOf(shown).textContent).toBe('bc');
});

test('a rule changed live goes back to what the code says', () => {
  const css = '.a { color: red; }';
  const shown = page('<p class="a">a</p>', css);
  const sheet = shown.contentDocument!.querySelector('style')!.sheet!;
  (sheet.cssRules[0] as CSSStyleRule).style.color = 'blue';
  expect(updateInPlace(shown, page('<p class="a">a</p>', css))).toBe(true);
  expect(shown.contentDocument!.querySelector('style')!.sheet!.cssRules[0].cssText).toContain('red');
});

test('a frame that may run the Inspector’s script and one that may not aren’t swapped for each other', () => {
  const shown = page('<p>a</p>', '', 'allow-same-origin');
  expect(updateInPlace(shown, page('<p>b</p>'))).toBe(false);
});
