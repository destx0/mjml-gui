import { CdpBridge, BridgeHost, createCdpBridge } from '../../src/htmlTools/devtools/cdpBridge';
import { Chobitsu } from '../../src/htmlTools/devtools/iframeBridge';
import { SourceEdit, applyEdit } from '../../src/htmlTools/devtools/sourcePatch';
import { EL_PATH_ATTR, scanSource, tagSourceForPreview } from '../../src/htmlTools/devtools/sourceTag';
import { createCodePane } from '../../src/codeEditor/codePane';

/**
 * A stand-in for chobitsu: node ids for the document's nodes and the few
 * commands the bridge forwards, changing the DOM the way chobitsu does.
 */
function mockChobitsu(doc: Document) {
  const ids = new Map<Node, number>();
  const nodes = new Map<number, Node>();
  let seq = 0;
  let onMessage: (m: string) => void = () => undefined;
  const sent: any[] = [];
  const idOf = (n: Node) => {
    if (!ids.has(n)) {
      ids.set(n, ++seq);
      nodes.set(seq, n);
    }
    return ids.get(n)!;
  };
  const answer = (id: unknown, result: any) => setTimeout(() => onMessage(JSON.stringify({ id, result })), 0);
  const chobitsu: Chobitsu = {
    domain: (name: string) =>
      name === 'DOM'
        ? {
            getNode: ({ nodeId }: { nodeId: number }) => ({ node: nodes.get(nodeId) }),
            pushNodesToFrontend: (n: Node) => idOf(n),
          }
        : {},
    sendRawMessage(raw: string) {
      const msg = JSON.parse(raw);
      sent.push(msg);
      const p = msg.params || {};
      const node = nodes.get(p.nodeId) as Element | undefined;
      switch (msg.method) {
        case 'CSS.setStyleTexts':
          answer(
            msg.id,
            {
              styles: p.edits.map((e: any) => {
                const el = nodes.get(Number(String(e.styleSheetId).replace('inline-', ''))) as HTMLElement;
                el.setAttribute('style', e.text);
                return { styleSheetId: e.styleSheetId, cssText: e.text, cssProperties: [], shorthandEntries: [] };
              }),
            },
          );
          return;
        case 'DOM.setAttributeValue':
          node!.setAttribute(p.name, p.value);
          return answer(msg.id, {});
        case 'DOM.setNodeValue':
          (nodes.get(p.nodeId) as Text).nodeValue = p.value;
          return answer(msg.id, {});
        case 'DOM.removeNode':
          nodes.get(p.nodeId)!.parentNode!.removeChild(nodes.get(p.nodeId)!);
          return answer(msg.id, {});
        case 'DOM.getOuterHTML':
          return answer(msg.id, { outerHTML: node!.outerHTML });
        default:
          return answer(msg.id, {});
      }
    },
    setOnMessage(fn: (m: string) => void) {
      onMessage = fn;
    },
    emit(msg: any) {
      onMessage(JSON.stringify(msg));
    },
    sent,
    idOf,
  } as any;
  return chobitsu as Chobitsu & { emit(msg: any): void; sent: any[]; idOf(n: Node): number };
}

const SOURCE = [
  '<html><head><style>',
  '  .cta { color: #c00; }',
  '  @media (max-width: 9999px) {',
  '    .cta { padding: 4px; }',
  '  }',
  '</style></head>',
  '<body>',
  '#if($vip)',
  '<table><tr>',
  '  <td class="cta" style="color: $brandColor; padding: 12px" align="left">Go now</td>',
  '  <td>{{token}}</td>',
  '</tr></table>',
  '#end',
  '<p>Bye</p>',
  '</body></html>',
].join('\n');

function setup() {
  let code = SOURCE;
  const tagged = tagSourceForPreview(code);
  const html = tagged.taggedHtml;
  // The preview frame: the tagged copy (Velocity left as text, as it would be with no data).
  document.documentElement.innerHTML = html.replace(/^<html>|<\/html>$/g, '');
  const chobitsu = mockChobitsu(document);
  const toFrontend: any[] = [];
  const edits: SourceEdit[][] = [];
  const revealed: Array<{ tagName: string; line: number }> = [];
  const notes: string[] = [];
  const host: BridgeHost = {
    source: () => code,
    applyEdits(list) {
      edits.push(list);
      list.forEach((e) => (code = applyEdit(code, e)));
      return true;
    },
    reveal: (rec) => revealed.push({ tagName: rec.tagName, line: rec.line }),
    notify: (text) => notes.push(text),
  };
  const bridge: CdpBridge = createCdpBridge(host, { toFrontend: (raw) => toFrontend.push(JSON.parse(raw)) });
  bridge.attach({ win: window, doc: document, chobitsu, index: tagged.index });
  const td = document.querySelector('td.cta') as HTMLElement;
  const answered = async (id: number) => {
    for (let i = 0; i < 50 && !toFrontend.some((m) => m.id === id); i++) await new Promise((r) => setTimeout(r, 5));
    return toFrontend.find((m) => m.id === id);
  };
  return { code: () => code, chobitsu, bridge, toFrontend, edits, revealed, notes, td, answered };
}

describe('Inspector CDP bridge', () => {
  test('CSS.setStyleTexts on an inline style patches only the changed value', async () => {
    const s = setup();
    const id = s.chobitsu.idOf(s.td);
    const before = s.td.getAttribute('style');
    expect(before).toBe('color: $brandColor; padding: 12px');
    s.bridge.fromFrontend(
      JSON.stringify({
        id: 7,
        method: 'CSS.setStyleTexts',
        params: { edits: [{ styleSheetId: `inline-${id}`, range: { startLine: 0, startColumn: 0, endLine: 0, endColumn: before!.length }, text: 'color: $brandColor; padding: 20px' }] },
      }),
    );
    expect((await s.answered(7)).result.styles).toHaveLength(1);
    expect(s.edits).toHaveLength(1);
    expect(s.code()).toBe(SOURCE.replace('padding: 12px', 'padding: 20px'));
  });

  test('DOM.setAttributeValue and DOM.removeAttribute write the attribute back', async () => {
    const s = setup();
    const id = s.chobitsu.idOf(s.td);
    s.bridge.fromFrontend(JSON.stringify({ id: 1, method: 'DOM.setAttributeValue', params: { nodeId: id, name: 'align', value: 'center' } }));
    await s.answered(1);
    expect(s.code()).toContain('style="color: $brandColor; padding: 12px" align="center">Go now');
    s.bridge.fromFrontend(JSON.stringify({ id: 2, method: 'DOM.removeAttribute', params: { nodeId: id, name: 'align' } }));
    await s.answered(2);
    expect(s.td.hasAttribute('align')).toBe(false);
    expect(s.code()).toContain('<td class="cta" style="color: $brandColor; padding: 12px">Go now</td>');
    // Velocity around it is untouched.
    expect(s.code()).toContain('#if($vip)\n<table>');
    expect(s.code()).toContain('<td>{{token}}</td>');
  });

  test('DOM.setNodeValue on plain text rewrites the text', async () => {
    const s = setup();
    const text = s.td.firstChild!;
    const id = s.chobitsu.idOf(text);
    s.bridge.fromFrontend(JSON.stringify({ id: 3, method: 'DOM.setNodeValue', params: { nodeId: id, value: 'Shop today' } }));
    await s.answered(3);
    expect(s.code()).toContain('align="left">Shop today</td>');
    expect(s.code().replace('Shop today', 'Go now')).toBe(SOURCE);
  });

  test('DOM.removeNode removes the tag and its line', async () => {
    const s = setup();
    const p = document.querySelector('p')!;
    s.bridge.fromFrontend(JSON.stringify({ id: 4, method: 'DOM.removeNode', params: { nodeId: s.chobitsu.idOf(p) } }));
    await s.answered(4);
    await new Promise((r) => setTimeout(r, 10));
    expect(s.code()).toBe(SOURCE.replace('<p>Bye</p>\n', ''));
  });

  test('Overlay.inspectNodeRequested reveals the tag in the code', async () => {
    const s = setup();
    s.chobitsu.emit({ method: 'Overlay.inspectNodeRequested', params: { backendNodeId: s.chobitsu.idOf(s.td) } });
    expect(s.revealed).toEqual([{ tagName: 'td', line: 10 }]);
    // DevTools still gets the event.
    expect(s.toFrontend.some((m) => m.method === 'Overlay.inspectNodeRequested')).toBe(true);
  });

  test('a click on what the client put in an element is on the element', async () => {
    const s = setup();
    s.td.innerHTML = '<span style="word-spacing: -1px">Go</span> now';
    const word = s.chobitsu.idOf(s.td.firstChild!);
    s.chobitsu.emit({ method: 'Overlay.inspectNodeRequested', params: { backendNodeId: word } });
    expect(s.revealed).toEqual([{ tagName: 'td', line: 10 }]);
    expect(s.toFrontend.find((m) => m.method === 'Overlay.inspectNodeRequested').params.backendNodeId).toBe(s.chobitsu.idOf(s.td));
  });

  test('what the bridge selects itself isn’t shown in the code, however late DevTools answers', async () => {
    const s = setup();
    s.bridge.select(s.td);
    await new Promise((r) => setTimeout(r, 450));
    s.bridge.fromFrontend(JSON.stringify({ id: 9, method: 'DOM.setInspectedNode', params: { nodeId: s.chobitsu.idOf(s.td) } }));
    expect(s.revealed).toEqual([]);
    s.bridge.fromFrontend(JSON.stringify({ id: 10, method: 'DOM.setInspectedNode', params: { nodeId: s.chobitsu.idOf(document.querySelector('p')!) } }));
    expect(s.revealed).toEqual([{ tagName: 'p', line: 14 }]);
  });

  test('a <style> rule in @media is served editable and written back', async () => {
    const s = setup();
    const nodeId = s.chobitsu.idOf(s.td);
    s.bridge.fromFrontend(JSON.stringify({ id: 5, method: 'CSS.getMatchedStylesForNode', params: { nodeId } }));
    const got = await s.answered(5);
    const media = got.result.matchedCSSRules.find((r: any) => r.rule.media);
    expect(media.rule.selectorList.text).toBe('.cta');
    expect(media.rule.media[0].text).toBe('(max-width: 9999px)');
    const sheet = media.rule.styleSheetId;
    expect(s.toFrontend.some((m) => m.method === 'CSS.styleSheetAdded' && m.params.header.styleSheetId === sheet)).toBe(true);
    const prop = media.rule.style.cssProperties.find((p: any) => p.name === 'padding');
    s.bridge.fromFrontend(JSON.stringify({ id: 6, method: 'CSS.setStyleTexts', params: { edits: [{ styleSheetId: sheet, range: prop.range, text: 'padding: 8px;' }] } }));
    await s.answered(6);
    expect(s.code()).toBe(SOURCE.replace('.cta { padding: 4px; }', '.cta { padding: 8px; }'));
  });

  test('data-el-path never reaches DevTools', async () => {
    const s = setup();
    s.bridge.fromFrontend(JSON.stringify({ id: 8, method: 'DOM.getOuterHTML', params: { nodeId: s.chobitsu.idOf(s.td) } }));
    const got = await s.answered(8);
    expect(got.result.outerHTML).toContain('class="cta"');
    expect(got.result.outerHTML).not.toContain(EL_PATH_ATTR);
    s.chobitsu.emit({ method: 'DOM.setChildNodes', params: { parentId: 1, nodes: [{ nodeId: 9, nodeType: 1, attributes: ['class', 'cta', EL_PATH_ATTR, 's3'] }] } });
    const last = s.toFrontend[s.toFrontend.length - 1];
    expect(last.params.nodes[0].attributes).toEqual(['class', 'cta']);
  });

  test('a write is refused when the code changed since the preview was drawn', async () => {
    const s = setup();
    const id = s.chobitsu.idOf(s.td);
    // Typed in the editor meanwhile.
    (s as any).code = () => SOURCE + ' ';
    const bridge = createCdpBridge(
      { source: () => SOURCE + ' ', applyEdits: () => true, reveal: () => undefined, notify: (t) => s.notes.push(t) },
      { toFrontend: (raw) => s.toFrontend.push(JSON.parse(raw)) },
    );
    bridge.attach({ win: window, doc: document, chobitsu: s.chobitsu, index: scanSource(SOURCE) });
    bridge.fromFrontend(JSON.stringify({ id: 9, method: 'DOM.setAttributeValue', params: { nodeId: id, name: 'align', value: 'right' } }));
    await s.answered(9);
    expect(s.notes.some((n) => /changed since this preview/.test(n))).toBe(true);
  });

  test('Outlook.com renamed selectors, unwrapped @media, client reset sheets, and x_ class/id write back', async () => {
    const src = [
      '<html><head><style>',
      '  body { background: #eee; }',
      '  .cta, .unused { color: #c00; padding: 12px; }',
      '  @media (min-width: 400px) {',
      '    .cta { padding: 20px; }',
      '  }',
      '</style></head>',
      '<body><div id="hero" class="wrap"><p class="cta title">Go</p></div></body></html>',
    ].join('\n');
    let code = src;
    const tagged = tagSourceForPreview(code);
    const bodyId = tagged.index.tags.find((t) => t.tagName === 'body')!.id;
    const divId = tagged.index.tags.find((t) => t.tagName === 'div')!.id;
    const pId = tagged.index.tags.find((t) => t.tagName === 'p')!.id;

    // Emulate Outlook.com's exact transformed DOM & <style> (client reset sheet + scoped/x_-prefixed sheet).
    document.documentElement.innerHTML = [
      '<head>',
      '<style>body { margin: 0; } .outlook-message { font-size: 15px; }</style>',
      '<style>',
      '  .rps_oc > div { background: #eee; }',
      '  .rps_oc .x_cta { color: #c00; padding: 12px; }',
      '  .rps_oc .x_cta { padding: 20px; }',
      '</style>',
      '</head>',
      `<body><div class="outlook-message"><div class="rps_oc"><div data-el-path="${bodyId}">`,
      `  <div id="x_hero" class="x_wrap" data-el-path="${divId}"><p class="x_cta x_title" data-el-path="${pId}">Go</p></div>`,
      '</div></div></div></body>',
    ].join('\n');

    const chobitsu = mockChobitsu(document);
    const toFrontend: any[] = [];
    const notes: string[] = [];
    const bridge = createCdpBridge(
      {
        source: () => code,
        applyEdits(list) {
          list.forEach((e) => (code = applyEdit(code, e)));
          return true;
        },
        reveal: () => undefined,
        notify: (t) => notes.push(t),
      },
      { toFrontend: (raw) => toFrontend.push(JSON.parse(raw)) },
    );
    bridge.attach({ win: window, doc: document, chobitsu, index: tagged.index });
    const answered = async (id: number) => {
      for (let i = 0; i < 50 && !toFrontend.some((m) => m.id === id); i++) await new Promise((r) => setTimeout(r, 5));
      return toFrontend.find((m) => m.id === id);
    };

    const p = document.querySelector('p.x_cta') as HTMLElement;
    const div = document.querySelector('#x_hero') as HTMLElement;
    const pNodeId = chobitsu.idOf(p);
    const divNodeId = chobitsu.idOf(div);

    // Query matched rules for <p>: client reset rules must not block email rules.
    bridge.fromFrontend(JSON.stringify({ id: 10, method: 'CSS.getMatchedStylesForNode', params: { nodeId: pNodeId } }));
    const got = await answered(10);
    const ctaRules = got.result.matchedCSSRules.filter((r: any) => r.rule.origin === 'regular' && r.rule.selectorList.text.includes('.x_cta'));
    expect(ctaRules).toHaveLength(2);

    // Edit top-level `.rps_oc .x_cta` rule (padding 12px → 16px).
    const topRule = ctaRules.find((r: any) => r.rule.style.cssText.includes('12px'));
    const topPad = topRule.rule.style.cssProperties.find((pr: any) => pr.name === 'padding');
    bridge.fromFrontend(JSON.stringify({ id: 11, method: 'CSS.setStyleTexts', params: { edits: [{ styleSheetId: topRule.rule.styleSheetId, range: topPad.range, text: 'padding: 16px;' }] } }));
    await answered(11);
    expect(code).toContain('.cta, .unused { color: #c00; padding: 16px; }');

    // Edit unwrapped `@media` `.rps_oc .x_cta` rule twice in a row (20px → 24px → 32px).
    const mobRule = ctaRules.find((r: any) => r.rule.style.cssText.includes('20px'));
    const mobPad = mobRule.rule.style.cssProperties.find((pr: any) => pr.name === 'padding');
    bridge.fromFrontend(JSON.stringify({ id: 12, method: 'CSS.setStyleTexts', params: { edits: [{ styleSheetId: mobRule.rule.styleSheetId, range: mobPad.range, text: 'padding: 24px;' }] } }));
    const r12 = await answered(12);
    expect(code).toContain('@media (min-width: 400px) {\n    .cta { padding: 24px; }');
    const mobPad2 = r12.result.styles[0].cssProperties.find((pr: any) => pr.name === 'padding');
    bridge.fromFrontend(JSON.stringify({ id: 13, method: 'CSS.setStyleTexts', params: { edits: [{ styleSheetId: mobRule.rule.styleSheetId, range: mobPad2.range, text: 'padding: 32px;' }] } }));
    await answered(13);
    expect(code).toContain('@media (min-width: 400px) {\n    .cta { padding: 32px; }');

    // Edit x_-prefixed class & id attributes.
    bridge.fromFrontend(JSON.stringify({ id: 14, method: 'DOM.setAttributeValue', params: { nodeId: pNodeId, name: 'class', value: 'x_cta x_big' } }));
    await answered(14);
    expect(code).toContain('<p class="cta big">Go</p>');

    bridge.fromFrontend(JSON.stringify({ id: 15, method: 'DOM.setAttributeValue', params: { nodeId: divNodeId, name: 'id', value: 'x_banner' } }));
    await answered(15);
    expect(code).toContain('<div id="banner" class="wrap">');
    expect(notes).toEqual([]);
  });

  test('CSS.setEffectivePropertyValueForNode (Box Model) writes back inline style', async () => {
    const s = setup();
    const id = s.chobitsu.idOf(s.td);
    s.bridge.fromFrontend(JSON.stringify({ id: 20, method: 'CSS.setEffectivePropertyValueForNode', params: { nodeId: id, propertyName: 'padding-top', value: '18px' } }));
    await s.answered(20);
    expect(s.code()).toContain('style="color: $brandColor; padding: 18px 12px 12px"');
  });

  test('codePane.applySourceEdits succeeds on CRLF (\\r\\n) files', () => {
    const crlf = '<html>\r\n<body>\r\n<td style="padding: 12px">Hi</td>\r\n</body>\r\n</html>';
    let latest = crlf;
    const pane = createCodePane({ onChange: (v) => (latest = v), onSave: () => undefined });
    pane.setFile('f1', crlf, '');
    const start = crlf.indexOf('12px');
    expect(pane.applySourceEdits([{ start, end: start + 4, text: '24px' }])).toBe(true);
    expect(latest).toBe(crlf.replace('12px', '24px'));
    pane.dispose();
  });
});
