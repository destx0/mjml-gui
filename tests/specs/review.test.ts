import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildDeck, createStore } from '../../src/review/build';
import { addReview, openCount, rememberDeck, removeReview, reviews, setDone, sourceOf } from '../../src/review/inbox';
import loadReview, { takeReviews } from '../../src/review';
import { createEmbedder, tame } from '../../src/review/snapshot';
import { type Deck, type Review, isReviewFile, parseReview } from '../../src/review/types';
import { bestOf, findInSource } from '../../src/review/words';

const PIC = `data:image/png;base64,${'QUJD'.repeat(60)}`;
const comment = (id: string, text = 'Too small') => ({ id, text, at: 1, view: { case: 'Ana', name: 'As designed', id: 'design', width: 'mobile' as const, dark: false }, path: '0/1', tag: 'P', quote: 'Hello Ana', x: 0.5, y: 0.5 });
const review = (o: Partial<Review> = {}): Review => ({ mahmail: 'review', v: 1, deck: 'd1', title: 'Sale', by: 'Kim', at: 10, verdict: 'changes', comments: [comment('a'), comment('b', 'New price?')], ...o });
beforeEach(() => localStorage.clear());

describe('the page', () => {
  const deck = (): Deck => {
    const s = createStore();
    const n = s.add(`<html><head></head><body><img src="${PIC}"><p>Hello</p></body></html>`);
    return { v: 1, id: 'd1', title: 'Sale <b> & "more"', subject: 'S', note: '', at: 1, cases: ['Ana'], views: [{ id: 'design', name: 'As designed', group: '', device: 'any', width: 0, dark: true }], shots: { '0|design|l': n, '0|design|d': n }, pages: s.pages, files: s.files };
  };
  const unpack = async (html: string) => {
    const data = /id="deck">([^<]*)</.exec(html)![1];
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()) as Deck;
  };

  test('is one file that reaches nothing and runs only its own script', async () => {
    const html = await buildDeck(deck());
    expect(html).toContain('<title>Review: Sale &lt;b&gt; &amp; &quot;more&quot;</title>');
    expect(html).toMatch(/default-src 'none'; script-src 'sha256-[A-Za-z0-9+/]{43}='; style-src 'unsafe-inline'; img-src data: blob:;/);
    expect(html).not.toMatch(/%(?:TITLE|POLICY|CSS|JS|DATA)%/);
    // Nothing of it is fetched: no address in what the page itself is.
    expect(html.replace(/id="deck">[^<]*</, '')).not.toMatch(/(?:src|href)\s*=\s*["']?https?:|url\(\s*["']?https?:|@import/i);
    expect(await buildDeck(deck(), { online: true })).toContain('img-src data: blob: https:;');
    expect(await unpack(html)).toEqual(deck());
  });

  test('a picture or a page that repeats is in it once', () => {
    const s = createStore();
    expect([s.add(`<img src="${PIC}">1`), s.add(`<img src="${PIC}">2`), s.add(`<img src="${PIC}">1`)]).toEqual([0, 1, 0]);
    expect(s.files).toEqual([PIC]);
    expect(s.pages[0]).toBe('<img src="mah-file:0;">1');
  });

  test('the viewer is plain old script, with no way to the web', () => {
    const js = fs.readFileSync('src/review/viewer/viewer.js', 'utf8');
    expect(js).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|<\/script/);
  });
});

describe('the email in it', () => {
  test('its files go inside; what can’t be read keeps its address', async () => {
    const read = vi.fn(async (url: string) => {
      if (url.includes('gone')) throw new Error('404');
      return new Blob(['x'], { type: 'image/png' });
    });
    const { embed, missing } = createEmbedder(read);
    const out = await embed(`<link rel="stylesheet" href="https://f.test/a.css"><style>@import url(https://f.test/b.css);.a{background:url('https://a.test/bg.png')}</style><table background="blob:x"><img src="https://a.test/a.png?x=1&amp;y=2" srcset="https://a.test/2x.png 2x"><img src='https://a.test/gone.png'><img src="cid:left"><a href="https://a.test/page">x</a>`);
    expect(out).not.toMatch(/f\.test|srcset|bg\.png|blob:x|a\.png\?/);
    expect(out).toContain('src=\'https://a.test/gone.png\'');
    expect(out).toContain('<a href="https://a.test/page">');
    expect(read.mock.calls.map((c) => c[0]).sort()).toEqual(['blob:x', 'https://a.test/a.png?x=1&y=2', 'https://a.test/bg.png', 'https://a.test/gone.png']);
    expect(Array.from(missing)).toEqual(['https://a.test/gone.png']);
  });

  test('without scripts, frames and redirects', () => {
    expect(tame('<base href="/"><meta http-equiv="refresh" content="0"><script>x()</script><iframe src="a"></iframe><p>Hi</p>')).toBe('<p>Hi</p>');
  });
});

describe('what comes back', () => {
  test('is checked and cut to size: it comes from outside', () => {
    expect(parseReview('nope')).toBeNull();
    expect(parseReview('{"a":1}')).toBeNull();
    expect(parseReview(JSON.stringify(review()))).toEqual(review());
    const odd = parseReview(JSON.stringify({ mahmail: 'review', deck: 'd', verdict: 'hack', by: 7, comments: [null, { text: '  ' }, { text: 'x'.repeat(9000), path: '../../x', x: 99 }] }))!;
    expect(odd).toMatchObject({ verdict: '', by: 'Someone', title: 'Email' });
    expect(odd.comments).toHaveLength(1);
    expect(odd.comments[0]).toMatchObject({ path: '', x: 1 });
    expect(odd.comments[0].text).toHaveLength(4000);
    expect(['a.review.json', 'a.review (1).json', 'a.json', 'review.json'].map((name) => isReviewFile({ name }))).toEqual([true, true, false, false]);
  });

  test('a newer file of the same person takes the older one’s place, ticks stay', () => {
    addReview(review());
    setDone(review(), 'a', true);
    expect(openCount()).toBe(1);
    addReview(review({ at: 20, comments: [comment('a'), comment('c')] }));
    expect(reviews()).toHaveLength(1);
    expect(reviews()[0].done).toEqual(['a']);
    addReview(review({ at: 5, comments: [] }));
    expect(reviews()[0].comments).toHaveLength(2);
    addReview(review({ by: 'Lee' }));
    expect(reviews().map((r) => r.by)).toEqual(['Lee', 'Kim']);
    removeReview(review());
    expect(reviews().map((r) => r.by)).toEqual(['Lee']);
    rememberDeck('d1', { kind: 'studio', doc: 'x', name: 'a.html' });
    expect(sourceOf('d1')).toMatchObject({ doc: 'x' });
    expect(sourceOf('d2')).toBeNull();
  });

  test('its words are found in the code, tags, entities and data between them', () => {
    const src = '<head><title>Hello Ana</title></head><body><p>Hello <b>$user.name</b>,</p>\n<p>Your order&nbsp;is on <i>its</i> way &amp; paid</p></body>';
    const at = (q: string) => {
      const r = findInSource(src, q);
      return r && src.slice(r.at, r.end);
    };
    expect(at('Your order is on its way & paid')).toBe('Your order&nbsp;is on <i>its</i> way &amp; paid');
    expect(at('Hello Ana, Your order is')).toBe('Your order&nbsp;is');
    expect(at('Hello')).toBe('Hello');
    expect(at('nothing like it')).toBeNull();
    expect(at('')).toBeNull();
  });

  test('of elements, the one that says most of it, the inner of two alike', () => {
    const items = ['Hello $name welcome to our sale and more things here', 'Hello $name', 'Hello $name', 'Bye'].map((text, item) => ({ item, text }));
    expect(bestOf('Hello Ana', items)).toBeNull();
    expect(bestOf('Hello name', items)).toBe(2);
  });
});

describe('in the app', () => {
  afterEach(() => document.body.replaceChildren());
  const setup = () => {
    const commands = new Map<string, any>();
    const on = new Map<string, () => void>();
    const editor: any = { Commands: { add: (id: string, c: any) => commands.set(id, c), isActive: () => false }, runCommand: (id: string, o: any) => commands.get(id).run(editor, null, o), stopCommand: (id: string) => commands.get(id).stop(), on: (e: string, f: () => void) => on.set(e, f), getWrapper: () => null };
    loadReview(editor);
    return { editor, destroy: () => on.get('destroy')?.() };
  };

  test('a dropped file opens the panel: who, the answer, each comment to tick', async () => {
    const { destroy } = setup();
    const ev: any = new Event('drop', { bubbles: true, cancelable: true });
    ev.dataTransfer = { files: [new File([JSON.stringify(review())], 'sale-Kim.review.json')] };
    document.body.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(document.querySelector('[data-review="Kim"]')).toBeTruthy());
    const panel = document.querySelector('[data-reviews]')!;
    expect(panel.querySelector('[data-verdict]')!.textContent).toContain('Changes');
    expect(panel.textContent).toContain('Too small');
    panel.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    expect(reviews()[0].done).toEqual(['a']);
    destroy();
    expect(document.querySelector('[data-reviews]')).toBeNull();
  });

  test('another file is said not to be one', async () => {
    const { editor, destroy } = setup();
    expect(await takeReviews(editor, [new File(['{}'], 'x.review.json')])).toBe(0);
    expect(document.body.textContent).toContain('x.review.json isn’t a review file');
    destroy();
  });
});
