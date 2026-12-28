/** An opened email can't run anything in the app: the canvas draws it without its code, and the file keeps every word. */
import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { isPasteableLink, isScriptUrl, isUnsafeLink } from '../../src/core/safeUrl';
import { loadMahSource, readMah } from '../../src/mah/editor';
import { chobitsuSrc } from '../../src/htmlTools/devtools/iframeBridge';
import { canvasCsp, drawHtml, isInertTag, isUnsafeAttr, secureCanvas } from '../../src/mah/editor/safeCanvas';
import { canvasAttrs } from '../../src/mah/editor/types';

const EVIL = `<body>
  <box onmouseenter="top.hit()" style="padding: 8px">
    <img src="x.png" ONERROR="top.hit()" alt="Pic">
    <p>Hi <img src="y.png" onerror="top.hit()"> <a href="java&#9;script:top.hit()">there</a></p>
    <btn href=" javascript:top.hit()" onclick="top.hit()">Go</btn>
  </box>
  <row onclick="top.hit()">
    <col onfocus="top.hit()"><p>In</p></col>
  </row>
  <script>top.hit()</script>
  <iframe srcdoc="<script>top.hit()</script>" src="javascript:top.hit()"></iframe>
  <object data="data:text/html,<script>top.hit()</script>">
    <p>No <b>object</b></p>
  </object>
  <embed src="evil.swf">
  <raw><img src="z.png" onerror="top.hit()"></raw>
</body>
`;

describe('what is unsafe', () => {
  test('addresses, read as a browser reads them', () => {
    for (const bad of ['javascript:x', ' JavaScript:x', 'java\tscript:x', 'java\r\nscript:x', '\u0000javascript:x', 'vbscript:x', 'data:text/html,x', 'DATA: text/html;base64,x', 'data:application/xhtml+xml,x']) expect(isScriptUrl(bad), JSON.stringify(bad)).toBe(true);
    for (const fine of ['https://a.com/javascript:x', 'data:image/svg+xml,x', 'data:image/png;base64,AA', 'cid:logo', '$url', '#javascript', 'a.png', '']) expect(isScriptUrl(fine), fine).toBe(false);
    expect(isUnsafeLink('data:image/png,x')).toBe(true);
    expect(isUnsafeLink('mailto:me@example.com')).toBe(false);
    expect(isPasteableLink('ftp://a.com')).toBe(false);
  });

  test('attributes and tags', () => {
    for (const [name, value] of [['onclick', 'x'], ['ONLOAD', 'x'], ['onerror', ''], ['srcdoc', 'x'], ['SrcDoc', ''], ['http-equiv', 'refresh'], ['href', 'java\nscript:x'], ['xlink:href', 'javascript:x'], ['formaction', 'javascript:x'], ['values', '#a;javascript:x']]) expect(isUnsafeAttr(name, value), name).toBe(true);
    for (const [name, value] of [['alt', 'javascript: the good parts'], ['href', 'https://a.com'], ['src', 'data:image/png;base64,AA'], ['style', 'color:red'], ['class', 'one']]) expect(isUnsafeAttr(name, value), name).toBe(false);
    expect(['script', 'SCRIPT', 'svg:script', 'iframe', 'object', 'embed', 'noscript'].every(isInertTag)).toBe(true);
    expect(['p', 'style', 'img', 'raw'].some(isInertTag)).toBe(false);
  });
});

test('HTML is drawn without what would run', () => {
  const el = document.createElement('p');
  drawHtml(el, 'A <b onclick="x()">b</b> <img src="a.png" onerror="x()"> <a href="javascript:x()">c</a><script>x()</script><iframe srcdoc="x"></iframe><svg onload="x()"></svg>');
  expect(el.querySelector('script, iframe')).toBeNull();
  expect(el.innerHTML).not.toMatch(/\son\w+=|javascript:|srcdoc/);
  expect([...el.querySelectorAll('[data-mah-inert]')].map((c) => c.getAttribute('data-mah-inert'))).toEqual(['<script>', '<iframe>']);
  expect(el.querySelector('b')!.textContent).toBe('b');
  expect(el.querySelector('img')!.getAttribute('src')).toBe('a.png');
  drawHtml(el, 'A &amp; B');
  expect(el.textContent).toBe('A & B');
});

describe('on the canvas', () => {
  let editor: Editor;
  beforeAll(async () => {
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    await new Promise((r) => {
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', r);
    });
  });
  afterAll(() => editor.destroy());

  const draw = (model: any): HTMLElement => {
    (editor.Components as any).getTypes().forEach((t: any) => !t.view.getEvents && (t.view.getEvents = () => ({})));
    const View = editor.Components.getType(model.get('type'))!.view as any;
    return new View({ model, config: { em: editor.getModel() }, componentTypes: (editor.Components as any).getTypes() }).render().el;
  };
  const all = () => {
    const out: any[] = [];
    editor.getWrapper()!.onAll((c) => void out.push(c));
    return out.filter((c) => c !== editor.getWrapper());
  };

  test('no handler, script address or live frame is drawn, and the file is as it was', () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: EVIL, files: {} });
    const before = readMah(editor);
    for (const word of ['onmouseenter', 'ONERROR', 'onclick', 'onfocus', 'srcdoc', '<script>top.hit()</script>', 'java&#9;script:', '<p>No <b>object</b></p>', '<embed src="evil.swf">']) expect(before).toContain(word);

    for (const c of all().filter((x) => x.get('mahTag'))) {
      expect(Object.keys(canvasAttrs(c, () => undefined)).filter((k) => /^on|srcdoc/i.test(k))).toEqual([]);
      const el = draw(c);
      for (const at of [el, ...el.querySelectorAll('*')]) {
        expect(['script', 'iframe', 'object', 'embed']).not.toContain(at.localName);
        for (const a of at.attributes) expect(isUnsafeAttr(a.name, a.value), `${c.get('mahTag')} ${a.name}`).toBe(false);
      }
    }
    expect(readMah(editor)).toBe(before);
    // Written once more from what was read: the same.
    loadMahSource(editor, { path: 'emails/T.mah', src: before, files: {} });
    expect(readMah(editor)).toBe(before);
  });

  test('scripts and frames show as a stand-in with their name', () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: EVIL, files: {} });
    const chips = all().filter((c) => c.get('mahInert'));
    expect(chips.map((c) => c.get('mahTag'))).toEqual(['script', 'iframe', 'object', 'embed']);
    for (const c of chips) {
      const el = draw(c);
      expect(el.tagName).toBe('DIV');
      expect(el.getAttribute('data-mah-inert')).toBe(`<${c.get('mahTag')}>`);
      expect(el.childNodes).toHaveLength(0);
    }
  });

  test('a component’s props can’t bring one in either', () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: '<body>\n  <Card to="javascript:top.hit()" />\n</body>\n', files: { 'components/Card.mah': '<box onclick="x()">\n  <a href="{{to}}"><img src="a.png" onload="x()"></a>\n</box>\n' } });
    for (const c of all().filter((x) => x.get('mahTag'))) expect(draw(c).outerHTML).not.toMatch(/\son\w+=|href="\s*javascript/i);
  });

  test('the canvas’s page forbids scripts, once', () => {
    const doc = document.implementation.createHTMLDocument('');
    editor.trigger('canvas:frame:load:head', { window: { document: doc } } as any);
    secureCanvas(doc);
    const metas = doc.head.querySelectorAll('meta[http-equiv="Content-Security-Policy"]');
    expect(metas).toHaveLength(1);
    expect(metas[0].getAttribute('content')).toBe(canvasCsp());
    // The Inspector's own file and nothing else: without it Elements stays empty.
    expect(canvasCsp()).toBe(`script-src ${chobitsuSrc()}; object-src 'none'`);
    expect(canvasCsp()).not.toMatch(/unsafe|\*|'self'|data:|blob:/);
  });
});
