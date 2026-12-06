import grapesjs, { Component, Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { formatMjml } from '../../src/codeEditor/mjmlLanguage';
import { alignChildren, componentForNode, nodeForComponent } from '../../src/codeEditor/selectionSync';
import { nodeAtOffset, scanMjml } from '../../src/mjmlScan';

describe('canvas ↔ code selection mapping', () => {
  let editor: Editor;

  beforeEach((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  const SRC = `<mjml><mj-head><mj-font name="A" href="a.css" /></mj-head><mj-body>
    <mj-section><mj-column>
      <mj-text>Hello</mj-text>
      <mj-icon-card><mj-image src="a.png" width="40px" /><mj-text>Card title</mj-text><mj-button>Go</mj-button></mj-icon-card>
    </mj-column></mj-section>
    <mj-section><mj-column><mj-divider /><mj-text>Second</mj-text></mj-column></mj-section>
  </mj-body></mjml>`;

  const setup = () => {
    editor.setComponents(SRC);
    const source = formatMjml(editor.Commands.run('mjml-code') as string);
    const nodes = scanMjml(source);
    const all: Component[] = [];
    editor.getWrapper()!.onAll((c) => void all.push(c));
    const byType = (type: string) => all.filter((c) => c.get('type') === type);
    const mjml = byType('mjml')[0];
    return { source, nodes, byType, mjml };
  };

  test('a component maps to its own element in the formatted source', () => {
    const { source, nodes, byType } = setup();
    const button = byType('mj-button')[0];
    const node = nodeForComponent(nodes, button)!;
    expect(node.tag).toBe('mj-button');
    expect(source.slice(node.start, node.end)).toMatch(/^<mj-button[\s\S]*Go[\s\S]*<\/mj-button>$/);

    const secondText = byType('mj-text')[2];
    const textNode = nodeForComponent(nodes, secondText)!;
    expect(source.slice(textNode.start, textNode.end)).toContain('Second');

    const card = byType('mj-icon-card')[0];
    expect(source.slice(nodeForComponent(nodes, card)!.start)).toMatch(/^<mj-icon-card/);
  });

  test('a source offset selects the innermost matching component', () => {
    const { source, nodes, byType, mjml } = setup();
    const at = (needle: string) => {
      const node = nodeAtOffset(nodes, source.indexOf(needle))!;
      return componentForNode(mjml, nodes, node);
    };
    expect(at('Card title')).toBe(byType('mj-text')[1]);
    expect(at('<mj-divider')).toBe(byType('mj-divider')[0]);
    expect(at('src="a.png"')).toBe(byType('mj-image')[0]);
  });

  test('round-trips every body component', () => {
    const { nodes, mjml } = setup();
    const body: Component[] = [];
    mjml.onAll((c) => /^mj-(section|column|text|image|button|divider|icon-card)$/.test(String(c.get('type'))) && body.push(c));
    expect(body.length).toBeGreaterThan(6);
    body.forEach((cmp) => {
      const node = nodeForComponent(nodes, cmp);
      expect(node).toBeTruthy();
      expect(componentForNode(mjml, nodes, node!)).toBe(cmp);
    });
  });

  test('extra source elements (e.g. an exported <mj-style>) are skipped', () => {
    const nodes = scanMjml('<mjml><mj-body><mj-raw>x</mj-raw><mj-section></mj-section><mj-section></mj-section></mj-body></mjml>');
    const sections = nodes[0].children[0].children;
    const fake = (tag: string) => ({ get: (k: string) => (k === 'tagName' ? tag : undefined) }) as any;
    const a = fake('mj-section');
    const b = fake('mj-section');
    const pairs = alignChildren([a, b], sections);
    expect(pairs.map(([, n]) => n)).toEqual([sections[1], sections[2]]);
  });
});
