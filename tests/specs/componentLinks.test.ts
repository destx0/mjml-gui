/**
 * @vitest-environment happy-dom
 */
import { attachComponentLinks, componentRefAt } from '../../src/codeEditor/componentLinks';

const src = [
  '<body>',
  '  <Benefit',
  '    icon="cid:a"',
  '    text="Hi" />',
  '  <OptionCard title="x">',
  '    <p>Body</p>',
  '  </OptionCard>',
  '  <include src="../components/Footer.mah" />',
  '  <div class="Benefit">Benefit</div>',
  '</body>',
].join('\n');
const at = (needle: string, k = 1) => src.indexOf(needle) + k;

describe('componentRefAt', () => {
  test('a component tag name, open or close', () => {
    expect(componentRefAt(src, at('<Benefit', 3))).toEqual(expect.objectContaining({ start: at('<Benefit'), end: at('<Benefit') + 7, node: expect.objectContaining({ name: 'Benefit' }) }));
    expect(componentRefAt(src, at('</OptionCard', 4))?.node.name).toBe('OptionCard');
  });

  test("an include's src value", () => {
    const ref = componentRefAt(src, at('../components/Footer', 5));
    expect(ref?.node).toEqual(expect.objectContaining({ name: 'include', attrs: [{ name: 'src', value: '../components/Footer.mah' }] }));
    expect(src.slice(ref!.start, ref!.end)).toBe('../components/Footer.mah');
  });

  test('not attributes, text, class names or html tags', () => {
    expect(componentRefAt(src, at('icon="cid', 2))).toBeNull();
    expect(componentRefAt(src, at('"Benefit"', 2))).toBeNull();
    expect(componentRefAt(src, at('>Benefit<', 2))).toBeNull();
    expect(componentRefAt(src, at('<div', 2))).toBeNull();
    expect(componentRefAt(src, at('<p>', 1))).toBeNull();
  });
});

describe('attachComponentLinks', () => {
  /** Just enough of Monaco: offsets as positions. */
  const fake = () => {
    const handlers: Record<string, (e: any) => void> = {};
    const on = (name: string) => (fn: any) => ((handlers[name] = fn), { dispose: () => delete handlers[name] });
    const model = { getValue: () => src, getOffsetAt: (p: any) => p.offset, getPositionAt: (o: number) => ({ lineNumber: 1, column: o + 1 }) };
    let decorations: any[] = [];
    const ed = {
      getModel: () => model,
      getPosition: () => ({ offset: at('<OptionCard', 2) }),
      onMouseMove: on('move'),
      onMouseLeave: on('leave'),
      onKeyUp: on('keyup'),
      onMouseDown: on('down'),
      deltaDecorations: (_old: any, next: any[]) => ((decorations = next), next.map((_, i) => `d${i}`)),
      addAction: (a: any) => ((handlers.action = a.run), { dispose() {} }),
    };
    const monaco = { Range: class {}, KeyCode: { F12: 70 }, languages: { registerHoverProvider: () => ({ dispose() {} }) } };
    return { ed, monaco, handlers, decorations: () => decorations };
  };
  const files: Record<string, string> = { '<Benefit>': 'components/Benefit.mah', '<OptionCard>': 'components/OptionCard.mah' };
  const resolve = (ref: any) => files[`<${ref.node.name}>`];

  test('Ctrl/⌘-click opens the component; a plain click does not', () => {
    const { ed, monaco, handlers } = fake();
    const opened: string[] = [];
    attachComponentLinks(monaco, ed, { resolve, open: (p) => opened.push(p) });
    const click = (offset: number, mods: any) => handlers.down({ target: { position: { offset } }, event: { leftButton: true, preventDefault() {}, stopPropagation() {}, ...mods } });
    click(at('<Benefit', 3), {});
    expect(opened).toEqual([]);
    click(at('<Benefit', 3), { ctrlKey: true });
    click(at('</OptionCard', 4), { metaKey: true });
    click(at('<div', 2), { ctrlKey: true });
    expect(opened).toEqual(['components/Benefit.mah', 'components/OptionCard.mah']);
    handlers.action(null);
    expect(opened).toHaveLength(3);
  });

  test('holding Ctrl/⌘ underlines a followable name only', () => {
    const { ed, monaco, handlers, decorations } = fake();
    attachComponentLinks(monaco, ed, { resolve, open: () => {} });
    handlers.move({ target: { position: { offset: at('<Benefit', 3) } }, event: { ctrlKey: true } });
    expect(decorations()).toHaveLength(1);
    handlers.move({ target: { position: { offset: at('<Benefit', 3) } }, event: {} });
    expect(decorations()).toHaveLength(0);
    // Found nowhere: not a link.
    handlers.move({ target: { position: { offset: at('../components/Footer', 5) } }, event: { ctrlKey: true } });
    expect(decorations()).toHaveLength(0);
  });
});
