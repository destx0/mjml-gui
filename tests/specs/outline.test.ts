import { describe, expect, it } from 'vitest';
import { OutlineNode, buildOutline, moveBlock, pathAt, velocityFolds } from '../../src/htmlTools/outline';

const tree = (nodes: OutlineNode[]): any[] => nodes.map((n) => (n.children.length ? [n.label, tree(n.children)] : n.label));

const EMAIL = `<!doctype html>
<html>
<head>
  <style>.a{color:red} @media (max-width:600px){.a{color:blue}}</style>
</head>
<body>
  <!-- Header -->
  <table class="header"><tr><td><img src="logo.png" alt="Logo"></td></tr></table>
  <table class="main">
    <tr><td><table><tr><td><h1>Welcome back</h1></td></tr></table></td></tr>
    <tr><td><table><tr><td><a href="#">Read it</a></td></tr></table></td></tr>
  </table>
  #if($condn7)
  <div class="offer"><p>Deal</p><p>More</p></div>
  #else
  <div class="none"><p>Nothing</p><p>Here</p></div>
  #end
  <!--[if mso]><table><tr><td><![endif]-->
  <div class="col"><p>a</p></div>
  <!--[if mso]></td></tr></table><![endif]-->
  <!-- START Footer -->
  <div class="footer"><p>Legal</p><p>Unsubscribe</p></div>
  <!-- END Footer -->
</body>
</html>
`;

describe('buildOutline', () => {
  it('names sections by comment, class or their text; keeps #if branches; skips ghost-table halves', () => {
    expect(tree(buildOutline(EMAIL))).toEqual([
      ['Head', ['Styles']],
      'Header',
      ['main', ['“Welcome back”', '“Read it”']],
      ['#if($condn7)', ['offer', ['#else', ['none']]]],
      'col',
      ['Footer', ['footer']],
    ]);
  });

  it('marks what can move and finds the path to an offset', () => {
    const nodes = buildOutline(EMAIL);
    expect(nodes.every((n) => n.whole)).toBe(true);
    const at = EMAIL.indexOf('Read it');
    expect(pathAt(nodes, at).map((n) => n.label)).toEqual(['main', '“Read it”']);
    const header = nodes[1];
    // The naming comment belongs to the block.
    expect(EMAIL.slice(header.start, header.headStart)).toBe('<!-- Header -->\n  ');
  });

  it('a block left open in a branch is not whole', () => {
    const nodes = buildOutline('<table><tr>#if($a)<td class="x"><p>1</p><p>2</p>#else<td class="y"><p>1</p><p>2</p>#end</td></tr></table>');
    const vtl = nodes.find((n) => n.kind === 'if')!;
    expect(vtl.whole).toBe(false);
  });

  it('Velocity and Outlook folds, each branch on its own', () => {
    const folds = velocityFolds(EMAIL);
    const ifLine = EMAIL.split('\n').findIndex((l) => l.includes('#if($condn7)')) + 1;
    expect(folds).toContainEqual({ start: ifLine, end: ifLine + 1, kind: 'block' });
    expect(folds).toContainEqual({ start: ifLine + 2, end: ifLine + 3, kind: 'block' });
    const startLine = EMAIL.split('\n').findIndex((l) => l.includes('START Footer')) + 1;
    expect(folds).toContainEqual({ start: startLine, end: startLine + 1, kind: 'region' });
  });
});

describe('moveBlock', () => {
  it('moves whole lines, with the naming comment, re-indented like the target', () => {
    const nodes = buildOutline(EMAIL);
    const header = nodes[1];
    const footer = nodes[5];
    const r = moveBlock(EMAIL, header, footer, 'after')!;
    expect(r).not.toBeNull();
    expect(r.text.replace(/\s+/g, '')).not.toBe(EMAIL.replace(/\s+/g, ''));
    expect(r.text.indexOf('<!-- Header -->')).toBeGreaterThan(r.text.indexOf('<!-- END Footer -->'));
    expect(r.text).toContain('  <!-- END Footer -->\n  <!-- Header -->\n  <table class="header">');
    expect(buildOutline(r.text).map((n) => n.label)).toEqual(['Head', 'main', '#if($condn7)', 'col', 'Footer', 'Header']);
  });

  it('refuses a block into itself or a partial one', () => {
    const nodes = buildOutline(EMAIL);
    const main = nodes[2];
    expect(moveBlock(EMAIL, main, main.children[0], 'after')).toBeNull();
  });
});
