/**
 * The editor's Inspector tab: what DevTools changed on the canvas is written
 * into the components, or put back with a reason; and adding a variable.
 */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { toWordEdge } from '../../src/contextMenu/element';
import { type BridgeHost, createCdpBridge } from '../../src/htmlTools/devtools/cdpBridge';
import type { DeclChange } from '../../src/htmlTools/devtools/sourcePatch';
import { type MahHost, compileMah } from '../../src/mah';
import { loadMahSource } from '../../src/mah/editor';
import { blockOf, createCanvasWriter } from '../../src/mah/editor/inspect/writer';
import { beforeText, newVariableRow, variableName } from '../../src/templating/tokens';

const MAH = `<body>
  <section class="content">
    <p style="color: red;">Hello <b>there</b></p>
    <btn href="https://a.test">Go</btn>
  </section>
  #if($vip)
    <p>VIP</p>
  #end
</body>
`;
const set = (name: string, value: string) => ({ op: 'set', name, value }) as DeclChange;

describe('the canvas in the Inspector', () => {
  let editor: Editor;
  beforeEach(() => new Promise<void>((done) => {
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));
  afterEach(async () => {
    await new Promise((r) => setTimeout(r));
    editor.destroy();
  });
  const open = () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: MAH, files: {} });
    return createCanvasWriter(editor);
  };
  const by = (test: (c: Component) => boolean) => {
    const all = (c: Component): Component[] => [c, ...c.components().map(all).flat()];
    return all(editor.getWrapper()!).find(test)!;
  };
  const tag = (name: string) => by((c) => c.get('mahTag') === name);
  /** Its element as the canvas has it (no canvas is drawn here). */
  const drawn = (c: Component) => Object.assign(document.createElement('div'), { id: c.getId(), innerHTML: c.getInnerHTML(), __gjsv: { model: c } }) as HTMLElement;
  const source = () => String(editor.runCommand(cmdGetSource));

  test('styles, attributes and classes go into the element’s own', () => {
    const w = open();
    expect(w.style(drawn(tag('p')), [set('color', 'blue'), set('margin', '0')])).toBeUndefined();
    expect(source()).toMatch(/<p style="color: blue;\s*margin: 0;?">Hello <b>there<\/b><\/p>/);
    expect(w.attribute(drawn(tag('btn')), 'href', 'https://b.test/?a="1"', 'https://a.test')).toBeUndefined();
    expect(source()).toContain('href="https://b.test/?a=&quot;1&quot;"');
    w.attribute(drawn(tag('section')), 'class', 'content wide gjs-hovered', 'content');
    expect(source()).toContain('<section class="content wide">');
  });

  test('a picture shows its own source, never the stand-in’s code', () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: '<body><img src="cid:logo" width="60"><img src="" alt=""><p>Hi <img src="cid:icon" width="20"></p></body>', files: {} });
    const w = createCanvasWriter(editor);
    const readSrc = (c: Component) => (c.get('mahAttrs') as any[]).find((a) => a.name === 'src')?.value;
    const imgs = [by((c) => c.get('mahTag') === 'img' && readSrc(c) !== ''), by((c) => c.get('mahTag') === 'img' && readSrc(c) === '')].map(drawn);
    expect(imgs.map((i) => w.shown(i, 'src', 'data:image/svg+xml,x'))).toEqual(['cid:logo', '']);
    const inText = drawn(tag('p')).querySelector('img')!;
    expect(w.shown(inText, 'src', inText.getAttribute('src')!)).toBe('cid:icon');
  });

  test('the canvas’s own marks are neither written nor shown', () => {
    const w = open();
    const el = drawn(tag('p'));
    w.attribute(el, 'class', 'mahl-text gjs-selected', 'mahl-text');
    w.attribute(el, 'data-gjs-type', 'x', 'y');
    expect(source()).toBe(MAH);
    expect(w.shown(el, 'class', 'mahl-text gjs-selected')).toBeNull();
    expect(w.shown(el, 'class', 'mahl-text lead')).toBe('lead');
    expect(w.shown(el, 'id', el.id)).toBeNull();
    expect(w.ownRule('.gjs-hovered, .mahl-text')).toBe(true);
    expect(w.ownRule('p')).toBe(false);
  });

  test('says why when the email has no element there', () => {
    const w = open();
    expect(w.style(drawn(by((c) => c.get('type') === 'mahl-directive')), [set('color', 'blue')])).toMatch(/^Not written/);
    expect(w.style(drawn(editor.getWrapper()!), [set('color', 'blue')])).toMatch(/^Not written/);
    tag('p').set('mahFrozen', true);
    expect(w.style(drawn(tag('p')), [set('color', 'blue')])).toMatch(/component/);
    tag('p').set('mahFrozen', false);
    expect(source()).toBe(MAH);
  });

  test('removes an element; a word inside a text belongs to the text', () => {
    const w = open();
    const p = tag('p');
    expect(blockOf(drawn(p).querySelector('b')!.firstChild)).toBe(p);
    expect(w.remove(drawn(tag('btn')))).toBeUndefined();
    expect(source()).not.toContain('<btn');
  });

  test('names typed for a new variable', () => {
    expect(variableName('$customerName')).toBe('customerName');
    expect(variableName('1 2')).toBeFalsy();
    expect(newVariableRow('total', () => undefined, ['$total'])).toBeNull();
    expect(newVariableRow('total', () => undefined)?.title).toBe('New variable $total');
  });
});

test('a style turned off in the Inspector is left out of the email', () => {
  const src = '<body>\n<p style="/* color: red; */">Yo</p>\n<p style="/* color: red; */ margin: 0">Hi</p>\n</body>\n';
  const { html } = compileMah('a.mah', { readFile: (p) => (p === 'a.mah' ? src : undefined) } as MahHost);
  expect(html).toMatch(/<p>\s*Yo/);
  expect(html).toMatch(/<p style="margin:0">\s*Hi/);
});

describe('a variable in a text', () => {
  test('gets braces before a letter only', () => {
    expect(beforeText('$name', ' x')).toBe('$name');
    expect(beforeText('$name', 'x')).toBe('${name}');
    expect(beforeText('$!a.b', '.com')).toBe('$!{a.b}');
    expect(beforeText('$name', '. Next')).toBe('$name');
  });

  test('goes to the nearer end of the word that was clicked', () => {
    const node = document.createTextNode('Hello there, $a.name');
    const at = (n: number) => {
      const range = document.createRange();
      range.setStart(node, n);
      toWordEdge(range);
      return range.startOffset;
    };
    expect([at(1), at(4), at(5), at(6), at(10), at(14)]).toEqual([0, 5, 5, 6, 11, 13]);
  });
});

describe('the bridge with a writer', () => {
  function setup(reason?: string) {
    document.body.innerHTML = '<div><p style="color: red">Hi</p></div>';
    const nodes: Node[] = [];
    const idOf = (n: Node) => (nodes.includes(n) ? nodes.indexOf(n) : nodes.push(n) - 1) + 1;
    let emit = (_m: string) => undefined as void;
    const getNode = ({ nodeId }: { nodeId: number }) => ({ node: nodes[nodeId - 1] });
    const children = (parent: Node) =>
      emit(JSON.stringify({ method: 'DOM.setChildNodes', params: { parentId: idOf(parent), nodes: Array.from(parent.childNodes, (n) => ({ nodeId: idOf(n), nodeType: n.nodeType })) } }));
    const chobitsu = {
      domain: () => ({
        getNode,
        pushNodesToFrontend: (n: Node) => (n.parentNode && children(n.parentNode), idOf(n)),
        requestChildNodes: ({ nodeId }: { nodeId: number }) => children(nodes[nodeId - 1]),
      }),
      setOnMessage: (f: (m: string) => void) => void (emit = f),
      sendRawMessage(raw: string) {
        const { id, method, params } = JSON.parse(raw);
        if (method === 'DOM.setAttributeValue') (getNode(params).node as Element).setAttribute(params.name, params.value);
        emit(JSON.stringify({ id, result: {} }));
      },
    };
    const sent: any[] = [];
    const notes: string[] = [];
    const calls: string[] = [];
    const host: BridgeHost = {
      source: () => '',
      applyEdits: () => false,
      reveal: () => undefined,
      notify: (t) => notes.push(t),
      writer: {
        style: () => reason,
        attribute: (_el, name, after) => (calls.push(`${name}=${after}`), reason),
        text: () => reason,
        remove: () => reason,
        shown: (_n, name, value) => (name === 'class' ? value.replace(/gjs-\S+/g, '').trim() || null : value),
        ownRule: () => false,
      },
    };
    const bridge = createCdpBridge(host, { toFrontend: (raw) => sent.push(JSON.parse(raw)) });
    bridge.attach({ win: window, doc: document, chobitsu: chobitsu as never, index: null });
    const p = document.querySelector('p')!;
    return { bridge, sent, notes, calls, p, idOf, emit: (m: object) => emit(JSON.stringify(m)) };
  }

  test('children DevTools has are not sent again on the next pick', () => {
    const s = setup();
    const lists = () => s.sent.filter((m) => m.method === 'DOM.setChildNodes').map((m) => m.params.parentId);
    s.bridge.select(s.p);
    const first = lists();
    expect(first).toContain(s.idOf(s.p.parentElement!));
    s.bridge.select(s.p);
    expect(lists()).toEqual(first);
    // Put in again (an undo): DevTools' copy of it is new, so its children go once more.
    const div = s.p.parentElement!;
    s.emit({ method: 'DOM.childNodeInserted', params: { parentNodeId: s.idOf(document.body), node: { nodeId: s.idOf(div) } } });
    s.bridge.select(s.p);
    expect(lists()).toEqual([...first, s.idOf(div)]);
  });

  test('a change of the canvas’s own classes isn’t news', () => {
    const s = setup();
    const nodeId = s.idOf(s.p);
    s.emit({ method: 'DOM.attributeModified', params: { nodeId, name: 'class', value: 'gjs-hovered' } });
    expect(s.sent).toEqual([]);
    s.emit({ method: 'DOM.attributeModified', params: { nodeId, name: 'class', value: 'lead gjs-hovered' } });
    s.emit({ method: 'DOM.attributeModified', params: { nodeId, name: 'class', value: 'lead' } });
    s.emit({ method: 'DOM.attributeRemoved', params: { nodeId, name: 'class' } });
    expect(s.sent.map((m) => m.method)).toEqual(['DOM.attributeModified', 'DOM.attributeRemoved']);
  });

  test('a refused edit is undone on the canvas and says why', async () => {
    const s = setup('Not written: no');
    s.bridge.fromFrontend(JSON.stringify({ id: 1, method: 'DOM.setAttributeValue', params: { nodeId: s.idOf(s.p), name: 'title', value: 'x' } }));
    await new Promise((r) => setTimeout(r, 20));
    expect(s.calls).toEqual(['title=x']);
    expect(s.p.hasAttribute('title')).toBe(false);
    expect(s.notes).toEqual(['Not written: no']);
  });
});
