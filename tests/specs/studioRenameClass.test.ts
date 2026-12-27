/** F2 on a class in Studio: the rules and the elements together, and only names that can be one. */
import { registerStudioHtml } from '../../src/codeEditor/htmlLanguage';

const SRC = '<style>\n.hero { color: red }\n.hero:hover, .card { color: blue }\n</style>\n<p class="hero lead">a</p>\n<p class="hero">b</p>\n<p class="hero-2">c</p>';

describe('renaming a class', () => {
  let provider: any;
  let mode: any;
  const lines = SRC.split('\n');
  const starts = lines.map((_, i) => lines.slice(0, i).join('\n').length + (i ? 1 : 0));
  const model = {
    uri: 'inmemory://a',
    getValue: () => SRC,
    getVersionId: () => 7,
    getLanguageId: () => 'html',
    getOffsetAt: (p: any) => starts[p.lineNumber - 1] + p.column - 1,
    getPositionAt: (o: number) => {
      const i = starts.findLastIndex((s) => s <= o);
      return { lineNumber: i + 1, column: o - starts[i] + 1 };
    },
  };
  const at = (text: string, shift = 1) => model.getPositionAt(SRC.indexOf(text) + shift);
  const renamed = (edits: any[]) =>
    edits
      .map(({ textEdit: { range: r, text } }) => [model.getOffsetAt({ lineNumber: r.startLineNumber, column: r.startColumn }), model.getOffsetAt({ lineNumber: r.endLineNumber, column: r.endColumn }), text] as const)
      .sort((a, b) => b[0] - a[0])
      .reduce((src, [from, to, text]) => src.slice(0, from) + text + src.slice(to), SRC);

  beforeAll(() => {
    const rename = (_language: string, p: any) => void (provider = p);
    const html = { htmlDefaults: { modeConfiguration: { rename: true }, setModeConfiguration: (m: any) => void (mode = m) } };
    const languages = new Proxy({}, { get: (_t, name) => (name === 'html' ? html : name === 'registerRenameProvider' ? rename : () => ({ dispose() {} })) });
    registerStudioHtml({ languages, editor: { registerCommand() {}, registerEditorOpener() {} }, Range: class {} });
  });

  test('from the element or the rule: every use, and no name it only starts', () => {
    for (const where of [at('hero lead'), at('.hero {', 2)]) {
      expect(provider.resolveRenameLocation(model, where).text).toBe('hero');
      expect(renamed(provider.provideRenameEdits(model, where, '.banner').edits)).toBe(SRC.replace(/\bhero\b(?!-)/g, 'banner'));
    }
  });

  test.each([['two words'], ['1st'], [''], ['card'], ['a{b']])('“%s” is refused with a reason', (name) => {
    const res = provider.provideRenameEdits(model, at('hero lead'), name);
    expect(res.edits).toEqual([]);
    expect(res.rejectReason).toBeTruthy();
  });

  test('a tag changes at both ends', () => {
    const where = at('p class="hero lead"');
    expect(provider.resolveRenameLocation(model, where).text).toBe('p');
    expect(renamed(provider.provideRenameEdits(model, where, 'div').edits)).toBe(SRC.replace('<p class="hero lead">a</p>', '<div class="hero lead">a</div>'));
    expect(provider.provideRenameEdits(model, where, 'a b').rejectReason).toBeTruthy();
  });

  test('nothing else can be renamed, and Monaco’s own rename leaves F2 to this one', () => {
    expect(provider.resolveRenameLocation(model, at('color')).rejectReason).toBeTruthy();
    expect(mode.rename).toBe(false);
  });
});

describe('what Monaco cancels when its editor goes', () => {
  const rejected = (reason: unknown) => {
    const e = Object.assign(new Event('unhandledrejection', { cancelable: true }), { reason }) as PromiseRejectionEvent;
    ignoreCanceled(e);
    return e.defaultPrevented;
  };
  let ignoreCanceled: (e: PromiseRejectionEvent) => void;
  // The tests' setup stands in for the loader.
  beforeAll(async () => ({ ignoreCanceled } = await vi.importActual<typeof import('../../src/codeEditor/monacoLoader')>('../../src/codeEditor/monacoLoader')));
  test('is no error; everything else still is', () => {
    expect(rejected(Object.assign(new Error('Canceled'), { name: 'Canceled' }))).toBe(true);
    expect(rejected(new Error('Canceled'))).toBe(false);
    expect(rejected(new TypeError('x is undefined'))).toBe(false);
    expect(rejected('Canceled')).toBe(false);
  });
});
