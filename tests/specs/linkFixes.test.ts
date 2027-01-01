import { describe, expect, test } from 'vitest';
import { repairLinks } from '../../src/codeEditor/linkFixes';
import { runTools } from '../../src/htmlTools/tools';
import { DEFAULT_TOOLS } from '../../src/htmlTools/toolsInfo';

const of = (href: string) => /href="([^"]*)"/.exec(repairLinks(`<p>Hi</p><a class="b" href="${href}">Go</a>`).text)![1];

describe('Fix links', () => {
  test.each([
    ['https://x.test/my plan.pdf', 'https://x.test/my%20plan.pdf'],
    ['https://x.test/a?q=one two&amp;b=3', 'https://x.test/a?q=one%20two&amp;b=3'],
    [' https://x.test/a ', 'https://x.test/a'],
    ['https://x.test/a\n      /b', 'https://x.test/a/b'],
    ['https:// x.test/a', 'https://x.test/a'],
    ['https://x. test/a b', 'https://x.test/a%20b'],
    ['https://x.test/a&nbsp;b', 'https://x.test/a%20b'],
    ['https://x.test/prämie', 'https://x.test/pr%C3%A4mie'],
    ['https://müller.test/é', 'https://müller.test/%C3%A9'],
    ['https://x.test/100%-off', 'https://x.test/100%25-off'],
    ['mailto:a@x.test?subject=My plan', 'mailto:a@x.test?subject=My%20plan'],
    ['tel:+44 20 7946 0000', 'tel:+442079460000'],
    ['https://x.test/$id/my plan?n=$!{name}', 'https://x.test/$id/my%20plan?n=$!{name}'],
    ['$url?a=b c', '$url?a=b%20c'],
    ['https://x.test/a b#if($c)?d=e#end', 'https://x.test/a%20b#if($c)?d=e#end'],
  ])('%j', (was, now) => {
    expect(of(was)).toBe(now);
    expect(of(now)).toBe(now);
  });

  test.each(['', '#', '#my part', 'cid:my logo', 'https://x.test/a%20b?c=d+e&amp;f=%C3%A9', '{{ my link }}', '%%unsub link%%', '%UNSUBSCRIBE%', '*|MY LINK|*', '[unsubscribe link]', '#if($a == "b c")https://x.test/a#else https://x.test/b#end', '#if($a)\n  https://x.test/a\n#else\n  https://x.test/b\n#end', '$esc.url("a b")'])('leaves %j', (href) => {
    expect(repairLinks(`<a href="${href.includes('"') ? href.replace(/"/g, "'") : href}">x</a>`).count).toBe(0);
  });

  test('only addresses: not words, comments, styles or images of the folder', () => {
    const src = `<!-- <a href="https://x.test/a b"> --><style>a[href="a b"] {}</style><p title="a b">href="a b"</p><img src="my logo.png"><img src="https://x.test/my logo.png">`;
    expect(repairLinks(src)).toEqual({ text: src.replace('test/my logo', 'test/my%20logo'), count: 1 });
  });

  test('in Outlook’s comments too, and by itself in Studio’s output', () => {
    const src = `<!--[if mso]><v:roundrect href='https://x.test/a b'></v:roundrect><![endif]--><a href="https://x.test/a b">x</a>`;
    expect(runTools(src, DEFAULT_TOOLS).html.match(/a%20b/g)).toHaveLength(2);
    expect(runTools(src, { ...DEFAULT_TOOLS, links: false }).html).not.toContain('%20');
  });

  test('a large email takes no time', () => {
    const src = `<p title="'>${'<a href="https://x.test/a b">x</a> < " \' '.repeat(20000)}`;
    const from = performance.now();
    repairLinks(src);
    expect(performance.now() - from).toBeLessThan(1500);
  });
});
