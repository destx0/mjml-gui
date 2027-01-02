/** What the inbox previews add to the models: Outlook.com in the dark, images off, an iPhone's own links, Outlook on a scaled screen. */
import { darkened, darkenOutlook } from '../../src/clientPreview/outlookDark';
import { detected, detectionOff, linkDetected, outlookScaling } from '../../src/clientPreview/ownChecks';
import { withoutPictures } from '../../src/clientPreview/pictures';
import { renderCacheKey } from '../../src/htmlTools/renderCache';

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
const near = (got: string | null, hex: string) => {
  const a = got!.match(/\d+/g)!.map(Number);
  rgb(hex).match(/\d+/g)!.forEach((n, i) => expect(Math.abs(Number(n) - a[i]), `${got} ~ ${hex}`).toBeLessThanOrEqual(1));
};

test('Outlook.com’s dark colours are those of Microsoft’s own editor', () => {
  for (const [light, dark] of [
    ['#51a7f9', '#0076c2'], ['#6fc040', '#217a00'], ['#f5d427', '#5d4d00'], ['#ed5c57', '#df504d'], ['#0c64c0', '#6da0ff'], ['#ffffff', '#333333'],
    ['#cccccc', '#535353'], ['#999999', '#777777'], ['#666666', '#a0a0a0'], ['#333333', '#cfcfcf'], ['#000000', '#ffffff'],
  ]) near(darkened(rgb(light)), dark);
  expect(darkened('rgba(255, 255, 255, 0.5)')).toBe('rgba(51, 51, 51, 0.5)');
  expect(darkened('rgba(0, 0, 0, 0)')).toBeNull();
  expect(darkened('color(srgb 1 0 0)')).toBeNull();
});

test('what it darkens is marked, and the email’s own rules for the marks win', () => {
  document.head.innerHTML = '<style id="t">[data-ogsc] .own { color: rgb(1, 2, 3) !important }</style>';
  document.body.innerHTML = '<table bgcolor="#ffffff"><tr><td style="color: rgb(0, 0, 0); background-color: rgb(255, 255, 255)">a</td></tr></table><p class="own" style="color: rgb(0, 0, 0)">b</p>';
  darkenOutlook(document);
  const td = document.querySelector('td')!;
  expect([td.style.color, td.style.backgroundColor, td.getAttribute('data-ogsc')]).toEqual(['rgb(255, 255, 255)', 'rgb(51, 51, 51)', 'rgb(0, 0, 0)']);
  expect(document.querySelector('table')!.getAttribute('data-ogab')).toBe('#ffffff');
  expect(getComputedStyle(document.querySelector('.own')!).color).toBe('rgb(1, 2, 3)');
  document.head.innerHTML = document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  for (const a of Array.from(document.body.attributes)) document.body.removeAttribute(a.name);
});

test('dates, phone numbers and addresses an iPhone links, and numbers it doesn’t', () => {
  const of = (text: string, off?: string[]) => detected(text, new Set(off)).map(([a, b, what]) => `${what}: ${text.slice(a, b)}`);
  for (const [text, want] of [
    ['on 12 March 2027 at noon', 'date: 12 March 2027'], ['March 3rd, 2027', 'date: March 3rd, 2027'], ['until 31/12/2027.', 'date: 31/12/2027'], ['from 2027-01-31', 'date: 2027-01-31'],
    ['Tomorrow at 10:30 am', 'date: Tomorrow at 10:30 am'], ['Call 020 7946 0958 now', 'telephone: 020 7946 0958'], ['+1 (555) 010-2233', 'telephone: +1 (555) 010-2233'],
    ['(0161) 496 0000', 'telephone: (0161) 496 0000'], ['1-800-555-0199', 'telephone: 1-800-555-0199'], ['555-010-2233', 'telephone: 555-010-2233'],
    ['221 Baker Street, London NW1 6XE', 'address: 221 Baker Street, London NW1 6XE'], ['1 Main St, Springfield, IL 62701', 'address: 1 Main St, Springfield, IL 62701'],
  ]) expect(of(text), text).toEqual([want]);
  for (const text of ['Order 4711-22', 'total 1,299.00', 'version 1.2.3', '€ 12.500,00', 'may 12 people come', 'policy AB-0123456789', '100 200 300', '12 Ways to save', '2027', '0.5%', '50 % off']) expect(of(text), text).toEqual([]);
  expect(of('12 March or 020 7946 0958', ['telephone'])).toEqual(['date: 12 March']);
});

describe('in a drawn email', () => {
  const real = Element.prototype.getClientRects;
  beforeAll(() => void (Element.prototype.getClientRects = () => [1] as any));
  afterAll(() => void (Element.prototype.getClientRects = real));
  const email = (body: string, head = '') => {
    document.head.innerHTML = head;
    document.body.innerHTML = body;
  };
  const BODY = '<p style="color: rgb(0, 0, 0)">Call 020 7946 0958, or come on 12 March. Bye</p><a href="#">020 7946 0000</a>';

  test('the links are put in, said once, and taken out again for who measures', () => {
    email(BODY);
    const said = linkDetected(document, new Set(), false, false)!;
    expect(document.body.innerHTML).toBe(BODY);
    expect(document.querySelector('p')!.childNodes.length).toBe(1);
    expect(said.message).toBe('Mail on an iPhone turns 1 phone number and 1 date into blue links: “020 7946 0958”, “12 March”');
    linkDetected(document, new Set(), false, true);
    expect(Array.from(document.querySelectorAll('p a'), (a) => a.textContent)).toEqual(['020 7946 0958', '12 March']);
    expect(document.querySelector('p')!.textContent).toBe('Call 020 7946 0958, or come on 12 March. Bye');
  });

  test('an email that says how they look, or wants none, has nothing to fix', () => {
    email(BODY, '<style>a[x-apple-data-detectors] { color: rgb(0, 0, 0) !important }</style>');
    expect(linkDetected(document, new Set(), false, false)).toBeNull();
    email(BODY, '<meta name="format-detection" content="telephone=no, date=no">');
    expect([...detectionOff(document)]).toEqual(['telephone', 'date']);
    expect(linkDetected(document, detectionOff(document), false, false)).toBeNull();
    email('');
  });
});

test('Classic Outlook on a scaled screen: both halves of the setting', () => {
  const html = (attrs: string, head: string) => `<html${attrs}><head>${head}</head><body><table width="600"><tr><td>x</td></tr></table></body></html>`;
  const NS = ' xmlns:o="urn:schemas-microsoft-com:office:office"';
  const SET = '<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->';
  expect(outlookScaling(html(NS, SET))).toBeNull();
  expect(outlookScaling(html('', ''))!.message).toContain('o:PixelsPerInch is missing');
  expect(outlookScaling(html('', SET))!.message).toContain('xmlns:o');
  expect(outlookScaling('<html><body><table width="100%"><tr><td>Only words</td></tr></table></body></html>')).toBeNull();
});

test('images off: the rule is the first thing in the page, whatever its head looks like', () => {
  const META = /^(<!doctype html>)?\s*(<html[^>]*>)?\s*(<head[^>]*>)?<meta http-equiv="Content-Security-Policy" content="img-src 'self' blob: data:">/i;
  for (const html of ['<!doctype html><html lang="en"><head data-a="1"><style></style></head><body>x</body></html>', '<html><body>x</body></html>', '<!DOCTYPE html><header>x</header>', '<p>x</p>']) expect(withoutPictures(html)).toMatch(META);
  expect(renderCacheKey('a', 'h', 'gmail', true, true)).not.toBe(renderCacheKey('a', 'h', 'gmail', true));
});
