import { MAH_DEMO_FILES as F } from '../../src/mah/editor/demoFiles';
import { componentPreviewSvg } from '../../src/mah/editor/preview';

const count = (svg: string, re: RegExp) => (svg.match(re) || []).length;

describe('component previews', () => {
  test('every demo component draws something, within the frame', () => {
    Object.keys(F)
      .filter((p) => p.startsWith('components/'))
      .forEach((p) => {
        const svg = componentPreviewSvg(F[p]);
        expect(svg).toMatch(/^<svg class="mah-cmp-preview" viewBox="0 0 160 [\d.]+"/);
        expect(Number(/viewBox="0 0 160 ([\d.]+)"/.exec(svg)![1])).toBeLessThanOrEqual(64);
        expect(count(svg, /<rect|<circle/g)).toBeGreaterThan(1);
      });
  });

  test('a card with an image, text, a button and a content area', () => {
    const svg = componentPreviewSvg('<box><row gap="16px"><col width="60px"><img src="{{icon}}" width="60" height="60"></col><col><p>{{title}}</p></col></row><btn href="#">Go</btn><content /></box>');
    expect(svg).toContain('fill-opacity:0.1'); // the card
    expect(svg).toContain('<path d="M'); // the image glyph
    expect(svg).toContain('stroke-dasharray:2.5 2'); // the content area
    expect(count(svg, /var\(--mj-accent/g)).toBeGreaterThanOrEqual(3); // button + content area
  });

  test('a tall component fades out; nested components are drawn from their source', () => {
    const tall = componentPreviewSvg(Array.from({ length: 12 }, () => '<p>Line of text</p>').join('\n'));
    expect(tall).toContain('<mask');
    const nested = componentPreviewSvg('<box><Inner /></box>', { resolve: (n) => (n.name === 'Inner' ? '<img src="x" width="80" height="80">' : undefined) });
    expect(nested).toContain('<path d="M');
    const missing = componentPreviewSvg('<box><Nope /></box>');
    expect(missing).toContain('stroke-dasharray:2 2');
    expect(componentPreviewSvg('<!-- only a comment -->')).toBe('');
  });
});
