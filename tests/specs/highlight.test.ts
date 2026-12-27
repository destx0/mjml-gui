/** Colours in the code: what each word is called, which colour it gets in every theme, and the colour of each depth of `#if`. */
import { stylesheetGrammar } from '../../src/codeEditor/grammar/css';
import { markupGrammar } from '../../src/codeEditor/grammar/markup';
import { defineMahTheme } from '../../src/codeEditor/mahLanguage';
import { blockDepths, directiveMarks, scanVm } from '../../src/codeEditor/vmBlocks';
import { enableVmHighlight } from '../../src/codeEditor/vmHighlight';
import { colorDistance } from '../../src/ui/colorMath';
import { DEPTHS, DESK, depthVar } from '../../src/ui/depthColors';
import { applyTheme, listThemes } from '../../src/ui/theme';
import { buildMonacoThemeData, contrastRatio } from '../../src/ui/themeTokens';
import { nameOf, tokensOf } from '../helpers/monarch';

describe('words of the languages', () => {
  test('markup: tags, attributes and their values, comments, entities', () => {
    const t = tokensOf('<box class="card" bg=red no-stack>Tom &amp; Co</box><!-- note --><!doctype html>');
    expect(nameOf(t, 'box')).toBe('tag');
    expect(nameOf(t, 'class')).toBe('attribute.name');
    expect(nameOf(t, 'card')).toBe('attribute.value.class');
    expect(nameOf(t, 'red')).toBe('attribute.value');
    expect(nameOf(t, 'no-stack')).toBe('attribute.name');
    expect(nameOf(t, '&amp;')).toBe('string.escape');
    expect(nameOf(t, 'note')).toBe('comment');
    expect(nameOf(t, 'html')).toBe('metatag.content');
  });

  test.each(['mah', 'html'] as const)('CSS is the same in a <style>, a style="…" and a file (%s)', (language) => {
    const css = 'color: #ff0; padding: 10px $x !important; width: calc(100% - 2px); font: bold';
    const kinds = (list: [string, string][]) => {
      const from = list.findIndex(([s]) => s === 'color');
      return list.slice(from).filter(([s]) => /[\w#%!]/.test(s)).slice(0, 14);
    };
    const file = kinds(tokensOf(`.a { ${css} }`, 'css'));
    expect(file.map((x) => x[1])).toEqual([
      'property.css', 'number.hex', 'property.css', 'number.css', 'unit.css', 'variable.vtl', 'keyword.important',
      'property.css', 'function.css', 'number.css', 'unit.css', 'number.css', 'unit.css', 'property.css',
    ]);
    expect(kinds(tokensOf(`<p style="${css}">x</p>`, language))).toEqual(file);
    expect(kinds(tokensOf(`<style>\n.a { ${css} }\n</style>`, language))).toEqual(file);
  });

  test('selectors, at-rules and comments', () => {
    const t = tokensOf('/* c */ @media (max-width: 600px) { #top > a.link:hover[href="x"], td { margin: 0 } }', 'css');
    expect(nameOf(t, '/* c */')).toBe('comment.css');
    expect(nameOf(t, '@media')).toBe('keyword.at');
    expect(nameOf(t, 'max-width')).toBe('property.css');
    expect(nameOf(t, '#top')).toBe('selector.id');
    expect(nameOf(t, '.link')).toBe('selector.class');
    expect(nameOf(t, ':hover')).toBe('selector.pseudo');
    expect(nameOf(t, 'href')).toBe('selector.attribute');
    expect(nameOf(t, 'td')).toBe('selector.tag');
  });

  test('Velocity in text: directives, variables, properties, methods, strings, notes', () => {
    const t = tokensOf('Hi $!{user.name} #if($a.size() > 3 && !$b) x #else y #end #set($q = "Dear $n") #* note *# $5.00 #fff ## rest');
    expect(nameOf(t, '#if')).toBe('keyword.vtl');
    expect(nameOf(t, '#else')).toBe('keyword.vtl');
    expect(nameOf(t, '#set')).toBe('keyword.vtl.set');
    expect(nameOf(t, 'user')).toBe('variable.vtl');
    expect(nameOf(t, 'name')).toBe('variable.vtl.property');
    expect(nameOf(t, 'size')).toBe('variable.vtl.method');
    expect(nameOf(t, '3')).toBe('number.vtl');
    expect(nameOf(t, '&&')).toBe('operator.vtl');
    expect(nameOf(t, '"Dear')).toBe('string.vtl');
    expect(nameOf(t, '$n')).toBe('variable.vtl');
    expect(nameOf(t, '#* note *#')).toBe('comment.vtl');
    expect(nameOf(t, '## rest')).toBe('comment.vtl');
    // A price and a colour are text.
    expect(t.find(([s]) => s.includes('$5.00 #fff'))?.[1]).toBe('');
  });

  test('Velocity in class, style and <style>, with its own quotes and braces', () => {
    const t = tokensOf('<p class="btn-${size} #if($a == "x")on#end" style="#if($wide)width: 10px;#{else}$!{css.box}#end color: ${brand}" id="last">x</p>');
    expect(nameOf(t, 'btn-')).toBe('attribute.value.class');
    expect(nameOf(t, 'size')).toBe('variable.vtl');
    expect(nameOf(t, '"x"')).toBe('string.vtl');
    expect(nameOf(t, 'on')).toBe('attribute.value.class');
    expect(nameOf(t, 'style')).toBe('attribute.name');
    expect(nameOf(t, 'width')).toBe('property.css');
    expect(nameOf(t, '#{else}')).toBe('keyword.vtl');
    expect(nameOf(t, 'box')).toBe('variable.vtl.property');
    expect(nameOf(t, 'brand')).toBe('variable.vtl');
    // The attribute ends where it does.
    expect(nameOf(t, 'id')).toBe('attribute.name');
    expect(nameOf(t, 'last')).toBe('attribute.value');

    const s = tokensOf('<style>\n#if($wide)\n.btn-${size}:hover { color: $c; padding: ${pad}px }\n#end\n</style>\n<h1>after</h1>');
    expect(nameOf(s, '#if')).toBe('keyword.vtl');
    expect(nameOf(s, '.btn-')).toBe('selector.class');
    expect(nameOf(s, ':hover')).toBe('selector.pseudo');
    expect(nameOf(s, '$c')).toBe('variable.vtl');
    expect(nameOf(s, 'px')).toBe('unit.css');
    expect(nameOf(s, '#end')).toBe('keyword.vtl');
    expect(nameOf(s, 'h1')).toBe('tag');
  });

  test('Velocity in comments is a comment to Monaco: its brackets pair with no tag', () => {
    const t = tokensOf('<!--[vm #if($a > 2)]--><!--[vm ## note]--><!--[if mso]><td width="$w"><![endif]--><b>x</b>');
    expect(nameOf(t, '#if')).toBe('comment.vm.keyword');
    expect(nameOf(t, '$a')).toBe('comment.vm.variable');
    expect(nameOf(t, '>')).toBe('comment.vm.operator');
    expect(nameOf(t, '## note')).toBe('comment.vm.note');
    expect(nameOf(t, '$w')).toBe('comment.vm.variable');
    expect(nameOf(t, 'b')).toBe('tag');
  });

  test('half-typed code colours what comes after it again', () => {
    for (const src of ['#if($a && \n<p>x</p>', '<p class="#if($a">\n<p>x</p>', '${a.b(\n<p>x</p>', '<style>.a { color: $x.\n</style><p>x</p>', '<td width=$w\n<p>x</p>']) {
      const t = tokensOf(src);
      expect([src, t.filter(([s]) => s === 'p').pop()?.[1]]).toEqual([src, 'tag']);
    }
  });

  test('Sass keeps its own variables', () => {
    const t = tokensOf('$gap: 4px;\n.a { &:hover { margin: $gap; } // note\n}', 'scss');
    expect(nameOf(t, '$gap')).toBe('variable.vtl');
    expect(nameOf(t, '&')).toBe('selector.tag');
    expect(nameOf(t, '// note')).toBe('comment.css');
  });
});

describe('colours of the words', () => {
  /** Every name the grammars give. */
  const names = () => {
    const out = new Set<string>();
    const add = (x: unknown): void => {
      if (typeof x === 'string') x && !x.startsWith('@') && out.add(x);
      else if (Array.isArray(x)) x.forEach(add);
      else if (x && typeof x === 'object') add((x as any).token);
    };
    for (const g of [markupGrammar(), stylesheetGrammar({ sass: false }), stylesheetGrammar({ sass: true })]) {
      Object.values(g.tokenizer as Record<string, any[]>).forEach((rules) => rules.forEach((r) => add(r[1])));
    }
    return [...out].filter((n) => n !== 'source.vtl');
  };
  const ruleOf = (rules: { token: string; foreground?: string }[], name: string) =>
    rules.filter((r) => r.token && r.foreground && (name === r.token || name.startsWith(`${r.token}.`))).sort((a, b) => b.token.length - a.token.length)[0];

  test('each has one of the theme’s colours, 4.5:1 on the code, in all 28 themes', () => {
    const all = names();
    expect(all.length).toBeGreaterThan(40);
    const wrong: string[] = [];
    for (const t of listThemes()) {
      const { rules, colors } = buildMonacoThemeData(t.id);
      for (const n of all) {
        const rule = ruleOf(rules, n);
        if (!rule) wrong.push(`${n}: no rule`);
        else if (contrastRatio(`#${rule.foreground}`, colors['editor.background']) < 4.5 && n !== 'comment.vm') wrong.push(`${t.id}: ${n}`);
      }
    }
    expect([...new Set(wrong)]).toEqual([]);
  });

  test('what stands side by side differs', () => {
    const { rules } = buildMonacoThemeData('everforest');
    const color = (n: string) => ruleOf(rules, n)?.foreground;
    const differ = (...list: string[]) => expect(new Set(list.map(color)).size).toBe(list.length);
    differ('tag', 'attribute.name', 'attribute.value', 'delimiter');
    differ('property.css', 'value.css', 'number.css', 'unit.css', 'function.css', 'variable.vtl');
    differ('selector.class', 'selector.id', 'selector.tag', 'selector.pseudo');
    differ('keyword.vtl', 'keyword.vtl.set', 'variable.vtl', 'variable.vtl.property', 'variable.vtl.method', 'string.vtl');
  });

  test('every open editor follows the theme', () => {
    const setTheme = vi.fn();
    const monaco = { editor: { defineTheme: () => {}, setTheme } };
    defineMahTheme(monaco);
    defineMahTheme(monaco);
    applyTheme('nord');
    expect(setTheme.mock.calls).toEqual([['mah-nord']]);
    applyTheme('white');
    expect(setTheme).toHaveBeenLastCalledWith('mah-white');
  });
});

describe('a colour for each depth of #if and #foreach', () => {
  test('six in every theme, told apart, readable on the code and on the canvas', () => {
    for (const t of listThemes()) {
      const list = Array.from({ length: DEPTHS }, (_, i) => t.vars[depthVar(i)]);
      list.forEach((c, i) => {
        for (const on of ['code-bg', 'canvas']) expect(contrastRatio(c, t.vars[`--mj-${on}`])).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c, DESK[t.mode])).toBeGreaterThanOrEqual(3);
        list.slice(i + 1).forEach((other) => expect(colorDistance(c, other)).toBeGreaterThan(0.04));
      });
      const { colors } = buildMonacoThemeData(t.id);
      expect(list).toEqual(list.map((_, i) => colors[`editorBracketHighlight.foreground${i + 1}`]));
    }
    // After the sixth they start again.
    expect(depthVar(DEPTHS)).toBe(depthVar(0));
  });

  test('a block has the depth of what is around it, its #else and #end too', () => {
    const scan = scanVm('#if($a) #foreach($i in $l) #if($b) x #end #end #else y #end #if($c) z #end');
    expect(blockDepths(scan)).toEqual([0, 1, 2, 0]);
    expect(blockDepths(scanVm('#if($a) #if($b) x'))).toEqual([0, 1]);
  });

  test('the coloured parts of a directive: its name and its brackets', () => {
    const parts = (src: string) => directiveMarks(scanVm(src).directives[0]).map((m) => src.slice(m.start, m.end));
    expect(parts('#if($a.b("x)") > 1) y #end')).toEqual(['#if', '(', ')']);
    expect(parts('<!--[vm #if ($a)]-->x')).toEqual(['#if', '(', ')']);
    expect(parts('#{else}')).toEqual(['#{else}']);
  });

  test('the code view colours them', () => {
    const src = '#if($a)\n#if($b)\nx\n#end\n#end';
    const at = (o: number) => ({ lineNumber: src.slice(0, o).split('\n').length, column: o - src.lastIndexOf('\n', o - 1) });
    const model = { getValue: () => src, getPositionAt: at, getOffsetAt: () => 0 };
    let first: any[] = [];
    const editor = { getModel: () => model, getPosition: () => null, deltaDecorations: (_: string[], next: any[]) => ((first = first.length ? first : next), []) };
    class Range {
      constructor(readonly line: number, readonly from: number) {}
    }
    const off = enableVmHighlight({ Range, editor: {} }, editor);
    const seen = first.map((d) => [d.range.line, d.range.from, d.options.inlineClassName]);
    expect(seen).toEqual([
      [1, 1, 'mjml-vm-depth-1'], [1, 4, 'mjml-vm-depth-1'], [1, 7, 'mjml-vm-depth-1'], [5, 1, 'mjml-vm-depth-1'],
      [2, 1, 'mjml-vm-depth-2'], [2, 4, 'mjml-vm-depth-2'], [2, 7, 'mjml-vm-depth-2'], [4, 1, 'mjml-vm-depth-2'],
    ]);
    expect(document.getElementById('mjml-vm-style')!.textContent).toContain('.mjml-vm-depth-2 { color: var(--mj-depth-2)');
    off();
  });
});
