import { describe, expect, test } from 'vitest';
import { CompletionContext, completionsAt, mayComplete } from '../../src/codeEditor/completions';
import { compileMahSource } from '../../src/mah/compile';
import { TAGS } from '../../src/mah/schema';

const ctx: CompletionContext = {
  components: [
    { name: 'Card', props: [{ name: 'title', kind: 'text' }, { name: 'tone', kind: 'select', options: ['calm', 'loud'], default: 'calm' }, { name: 'bg', kind: 'color', default: '' }], lists: [], areas: ['', 'footer'] },
    { name: 'Steps', props: [], lists: [{ name: '', props: [{ name: 'label', kind: 'text' }, { name: 'icon', kind: 'image', default: '' }] }], areas: [] },
  ],
  classes: [{ name: 'lead' }, { name: 'btn-main', color: '#336699' }],
  colors: [{ name: '$brand', value: '#336699' }],
  variables: [{ token: '$lead.FirstName' }, { token: '{{system.date}}' }],
  images: ['cid:logo', 'assets/logo.png'],
  links: [{ name: 'Unsubscribe', url: '{{system.unsubscribeLink}}' }],
};
/** `|` = the cursor. */
const at = (marked: string, c = ctx) => {
  const offset = marked.indexOf('|');
  const src = marked.replace('|', '');
  const res = completionsAt(src, offset, c);
  return { res, labels: (res?.items || []).slice().sort((a, b) => (a.rank ?? 5) - (b.rank ?? 5)).map((i) => i.label), typed: res ? src.slice(res.from, offset) : '', src };
};

describe('.mah completions', () => {
  test('tags: every tag and component, the ones that fit first', () => {
    const { res, labels, typed } = at('<row><co|></row>');
    expect(typed).toBe('co');
    expect(res!.to - res!.from).toBe(3);
    expect(labels[0]).toBe('col');
    expect(labels).toEqual(expect.arrayContaining(['section', 'btn', 'social', 'video', 'Card', 'Steps']));
    expect(labels).not.toContain('item');
    expect(at('<Steps><|></Steps>').labels[0]).toBe('item');
    const card = res!.items.find((i) => i.label === 'Card')!;
    expect(card.insert).toBe('Card title="$1">$0</Card>');
    expect(res!.items.find((i) => i.label === 'Steps')!.insert).toBe('Steps>\n\t<item label="$1" />$0\n</Steps>');
    expect(at('<box><p>hi</|').res!.items).toMatchObject([{ label: 'p', insert: 'p>' }]);
    expect(at('<ul><li>a<br /></|').labels).toEqual(['li']);
  });

  test('attributes: the tag’s own first, none twice, bare ones without a value', () => {
    const { labels, res } = at('<row gap="8px" |>');
    expect(labels.slice(0, 6)).toContain('stack-at');
    expect(labels).not.toContain('gap');
    expect(res!.items.find((i) => i.label === 'no-stack')).toMatchObject({ insert: 'no-stack', snippet: false });
    expect(res!.items.find((i) => i.label === 'valign')).toMatchObject({ insert: 'valign="$1"$0', more: true });
    expect(at('<body |>').labels).toEqual(expect.arrayContaining(['phone-text', 'link-underline']));
    // Renaming one that has a value keeps the value.
    expect(at('<row al|ign="left">').res!.items.find((i) => i.label === 'valign')!.insert).toBe('valign');
  });

  test('component props and their values, list items, content areas', () => {
    expect(at('<Card |>').labels).toEqual(['title', 'tone', 'bg']);
    expect(at('<Card tone="|">').labels).toEqual(['calm', 'loud']);
    expect(at('<Card bg="|">').res!.items[0]).toMatchObject({ label: '$brand', insert: '#336699', color: '#336699' });
    expect(at('<Steps><item |></Steps>').labels).toEqual(['label', 'icon']);
    expect(at('<Steps><item icon="|"></Steps>').labels).toEqual(['cid:logo', 'assets/logo.png']);
    expect(at('<Card title="x"><p |>').labels).toContain('into');
    expect(at('<Card title="x"><p into="|">').labels).toEqual(['footer']);
    expect(at('<box><p |>').labels).not.toContain('into');
  });

  test('values: enumerated ones, classes, images, links, anchors', () => {
    expect(at('<btn align="|le">').labels).toEqual(['left', 'center', 'right']);
    expect(at('<btn align="|left">').res).toMatchObject({ from: 12, to: 16 });
    const cls = at('<p class="lead bt|">');
    expect(cls.typed).toBe('bt');
    expect(cls.labels).toEqual(['btn-main']);
    expect(at('<img src="|">').labels).toEqual(['cid:logo', 'assets/logo.png']);
    expect(at('<h2 id="top">x</h2><a href="|">').labels).toEqual(['Unsubscribe', '#top', 'https://', 'mailto:', 'tel:']);
  });

  test('CSS: properties, their values, project colours, images', () => {
    const prop = at('<p style="color:red;font-s|">');
    expect(prop.typed).toBe('font-s');
    expect(prop.labels).toContain('font-size');
    expect(at('<p style="text-align:|">').labels).toEqual(['left', 'center', 'right', 'justify']);
    expect(at('<p style="color: |">').labels).toEqual(['$brand']);
    expect(at('<p style="border:1px solid |">').labels).toContain('$brand');
    expect(at('<box style="background-image:url(|)">').labels).toEqual(['cid:logo', 'assets/logo.png']);
    expect(at('<style>.a { col|').labels).toContain('color');
    expect(at('<style>.a|').res).toBeNull();
  });

  test('variables in text and values; nothing in plain text, notes or after the end', () => {
    expect(at('<p>Hi $le|</p>')).toMatchObject({ typed: '$le', labels: ['$lead.FirstName', '{{system.date}}'] });
    expect(at('<p>{{sys|}}</p>').res).toMatchObject({ from: 3, to: 10 });
    expect(at('<a href="https://a.com?n=$|">').typed).toBe('$');
    expect(at('<p>Hello |</p>').res).toBeNull();
    expect(at('<!-- <b| -->').res).toBeNull();
    expect(mayComplete('<p>Hello </p>', 9)).toBe(false);
    expect(mayComplete('<Card tone="">', 12)).toBe(true);
  });

  test('every tag’s snippet is a document the compiler takes', () => {
    const plain = (s: string) => s.replace(/\$\{\d+:([^}]*)\}|\$\{?\d+\}?/g, '$1');
    const only = ['include', 'content', 'each', 'item', 'head', 'title', 'meta', 'link', 'body', 'style', 'raw'];
    Object.entries(TAGS)
      .filter(([name, t]) => !only.includes(name) && !t.inside)
      .forEach(([name, t]) => {
        const res = compileMahSource(`<${name}${plain(t.snippet ?? (name === 'video' ? ' />' : `>x</${name}>`))}`, { path: 'emails/a.mah', host: { readFile: () => undefined } });
        expect(res.diagnostics.filter((d) => d.level === 'error' || /unknown|outside/.test(d.code)), name).toEqual([]);
      });
  });
});
