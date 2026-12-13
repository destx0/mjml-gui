import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { scanMjml, expandSelfClosing } from '../../src/mjmlScan';
import { checkTagBalance } from '../../src/codeEditor/diagnostics';
import {
  collapseEmptyColumn,
  equalizeRow,
  flipAxis,
  setSlotSizing,
  smartPairSizing,
  snapColumnPct,
  splitWithDrop,
} from '../../src/layout/rowOps';
import { detectSideZone } from '../../src/layout/autoColumns';
import { openCanvasInlineEdit, parseInlineValue } from '../../src/ui/canvasInlineEdit';
import { slotSizingOf } from '../../src/components/mahRowMjml';

describe('<mah-row> compiler, auto-columns & inline canvas edit', () => {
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

  test('compiles <mah-row> inside <mj-section> to non-stacking HTML tables with gap', async () => {
    editor.setComponents(`<mjml><mj-body><mj-section>
      <mah-row gap="16px">
        <mj-column><mj-text>Left</mj-text></mj-column>
        <mj-column><mj-text>Right</mj-text></mj-column>
      </mah-row>
    </mj-section></mj-body></mjml>`);
    const { html, errors } = await editor.Commands.run('mjml-code-to-html');
    expect(errors).toHaveLength(0);
    expect(html).toContain('class="mahr-layout"');
    expect(html).toMatch(/class="mahr-col mahr-col0"/);
    expect(html).toContain('class="mahr-gap"');
    expect(html).toContain('width="50%"');
    // Default mobile-layout="columns" must NOT emit stacking CSS.
    expect(html).not.toContain('mahr-stack');
    expect(html).not.toContain('mahr-grid2');
  });

  test('compiles 3-column and nested <mah-row> inside <mj-column> (Bento) with zero errors', async () => {
    editor.setComponents(`<mjml><mj-body><mj-section>
      <mj-column>
        <mj-text>Heading</mj-text>
        <mah-row gap="12px">
          <mj-column sizing="hug"><mj-button>Buy</mj-button></mj-column>
          <mj-column><mj-text>Description</mj-text></mj-column>
          <mj-column width="30%" sizing="fixed"><mj-text>Meta</mj-text></mj-column>
        </mah-row>
      </mj-column>
    </mj-section></mj-body></mjml>`);
    const { html, errors } = await editor.Commands.run('mjml-code-to-html');
    expect(errors).toHaveLength(0);
    expect(html).toContain('mahr-col--hug');
    expect(html).toContain('width="30%"');
    expect(html).toContain('Heading');
    expect(html).toContain('Description');
  });

  test('emits mobile stack and 2x2 grid media queries when configured', async () => {
    editor.setComponents(`<mjml><mj-body><mj-section>
      <mah-row gap="16px" mobile-layout="stack">
        <mj-column><mj-text>A</mj-text></mj-column>
        <mj-column><mj-text>B</mj-text></mj-column>
      </mah-row>
    </mj-section></mj-body></mjml>`);
    const stackRes = await editor.Commands.run('mjml-code-to-html');
    expect(stackRes.errors).toHaveLength(0);
    expect(stackRes.html).toContain('mahr-stack');
    expect(stackRes.html).toContain('@media only screen');

    editor.setComponents(`<mjml><mj-body><mj-section>
      <mah-row gap="12px" mobile-layout="grid-2">
        <mj-column><mj-text>1</mj-text></mj-column>
        <mj-column><mj-text>2</mj-text></mj-column>
        <mj-column><mj-text>3</mj-text></mj-column>
        <mj-column><mj-text>4</mj-text></mj-column>
      </mah-row>
    </mj-section></mj-body></mjml>`);
    const gridRes = await editor.Commands.run('mjml-code-to-html');
    expect(gridRes.errors).toHaveLength(0);
    expect(gridRes.html).toContain('mahr-grid2');
  });

  test('scanner and diagnostics recognize <mah-row> cleanly', () => {
    const src = '<mjml><mj-body><mj-section><mah-row gap="12px"><mj-column><mj-text>Hi</mj-text></mj-column></mah-row></mj-section></mj-body></mjml>';
    expect(checkTagBalance(src)).toHaveLength(0);
    const scanned = scanMjml(src);
    const flatten = (nodes: any[]): any[] => nodes.flatMap((n) => [n, ...flatten(n.children || [])]);
    expect(flatten(scanned).some((n) => n.tag === 'mah-row')).toBe(true);
    expect(expandSelfClosing('<mah-row gap="8px"/>')).toBe('<mah-row gap="8px"></mah-row>');
  });

  test('splitWithDrop promotes 1-col → 2-col → 3-col and auto-collapses back down', () => {
    editor.setComponents('<mjml><mj-body><mj-section><mj-column><mj-text>One</mj-text></mj-column></mj-section></mj-body></mjml>');
    const col1 = editor.getWrapper()!.findType('mj-column')[0];
    splitWithDrop(editor, col1, '<mj-text>Two</mj-text>', 'right', 'column');

    let rows = editor.getWrapper()!.findType('mah-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].components()).toHaveLength(2);

    // Add a 3rd column to the right
    const secondCol = rows[0].components().at(1);
    splitWithDrop(editor, secondCol, '<mj-text>Three</mj-text>', 'right', 'column');
    expect(rows[0].components()).toHaveLength(3);

    // Empty the 3rd column → collapses to 2
    const thirdCol = rows[0].components().at(2);
    thirdCol.components().at(0).remove();
    expect(collapseEmptyColumn(thirdCol)).toBe(true);
    expect(rows[0].components()).toHaveLength(2);

    // Empty the 2nd column → unwraps back to a clean 1-column section
    const remSecond = rows[0].components().at(1);
    remSecond.components().at(0).remove();
    expect(collapseEmptyColumn(remSecond)).toBe(true);
    expect(editor.getWrapper()!.findType('mah-row')).toHaveLength(0);
    expect(editor.getWrapper()!.findType('mj-column')).toHaveLength(1);
  });

  test('splitWithDrop with scope="element" splits only that row inside a multi-item column', () => {
    editor.setComponents(`<mjml><mj-body><mj-section><mj-column>
      <mj-text>Header</mj-text>
      <mj-text>Body</mj-text>
      <mj-text>Footer</mj-text>
    </mj-column></mj-section></mj-body></mjml>`);
    const texts = editor.getWrapper()!.findType('mj-text');
    splitWithDrop(editor, texts[1], '<mj-button>CTA</mj-button>', 'right', 'element');

    const col = editor.getWrapper()!.findType('mj-section')[0].components().at(0);
    // Header, <mah-row>, Footer
    expect(col.components()).toHaveLength(3);
    const nestedRow = col.components().at(1);
    expect(nestedRow.get('type')).toBe('mah-row');
    expect(nestedRow.components()).toHaveLength(2);

    // Smart Hug heuristic: Button paired with Text auto-hugs the button slot!
    const leftSlot = nestedRow.components().at(0);
    const rightSlot = nestedRow.components().at(1);
    expect(slotSizingOf(leftSlot.getAttributes())).toBe('fill');
    expect(slotSizingOf(rightSlot.getAttributes())).toBe('hug');
  });

  test('smartPairSizing, equalizeRow, and flipAxis work cleanly', () => {
    editor.setComponents(`<mjml><mj-body><mj-section><mj-column>
      <mj-image width="48px" src="https://example.com/img/48x48.png" />
      <mj-text>Hello</mj-text>
    </mj-column></mj-section></mj-body></mjml>`);
    const col = editor.getWrapper()!.findType('mj-column')[0];
    const [img, txt] = col.components().models;
    expect(smartPairSizing(img, txt)).toEqual(['hug', 'fill']);

    // Flip vertical column → horizontal <mah-row>
    const row = flipAxis(editor, col)!;
    expect(row.get('type')).toBe('mah-row');
    expect(row.components()).toHaveLength(2);
    expect(slotSizingOf(row.components().at(0).getAttributes())).toBe('hug');

    // Set fixed width and equalize
    setSlotSizing(row.components().at(1), 'fixed', '70%');
    expect(slotSizingOf(row.components().at(1).getAttributes())).toBe('fixed');
    equalizeRow(row);
    expect(slotSizingOf(row.components().at(0).getAttributes())).toBe('fill');
    expect(slotSizingOf(row.components().at(1).getAttributes())).toBe('fill');

    // Flip horizontal <mah-row> → vertical <mj-column>
    const backCol = flipAxis(editor, row)!;
    expect(backCol.get('type')).toBe('mj-column');
    expect(backCol.components()).toHaveLength(2);
  });

  test('detectSideZone distinguishes outer column edge vs inner element edge', () => {
    const colRect = { top: 0, left: 0, width: 600, height: 200, right: 600, bottom: 200 };
    const elRect = { top: 60, left: 0, width: 600, height: 50, right: 600, bottom: 110 };

    // Single-item column: outer 25% splits column
    expect(detectSideZone(20, 80, colRect, elRect, 1)).toEqual({ side: 'left', scope: 'column' });
    expect(detectSideZone(580, 80, colRect, elRect, 1)).toEqual({ side: 'right', scope: 'column' });
    expect(detectSideZone(300, 80, colRect, elRect, 1)).toBeNull();

    // Multi-item column: far edge splits column, inner edge splits element
    expect(detectSideZone(10, 80, colRect, elRect, 3)).toEqual({ side: 'left', scope: 'column' });
    expect(detectSideZone(55, 80, colRect, elRect, 3)).toEqual({ side: 'left', scope: 'element' });
    expect(detectSideZone(545, 80, colRect, elRect, 3)).toEqual({ side: 'right', scope: 'element' });
    expect(detectSideZone(590, 80, colRect, elRect, 3)).toEqual({ side: 'right', scope: 'column' });
    expect(detectSideZone(300, 80, colRect, elRect, 3)).toBeNull();
  });

  test('snapColumnPct snaps magnetically to clean ratios and respects alt bypass', () => {
    expect(snapColumnPct(49.2)).toEqual({ pct: 50, snap: '1/2' });
    expect(snapColumnPct(33.8)).toEqual({ pct: 33.33, snap: '1/3' });
    expect(snapColumnPct(49.2, { alt: true })).toEqual({ pct: 49.2, snap: null });
    expect(snapColumnPct(47, { shift: true })).toEqual({ pct: 45, snap: null });
  });

  test('canvas inline value editor parses, nudges, commits on Enter, and cancels on Escape', () => {
    expect(parseInlineValue('24', { defaultUnit: 'px' })?.formatted).toBe('24px');
    expect(parseInlineValue('33.33%', { defaultUnit: 'px' })?.formatted).toBe('33.33%');
    expect(parseInlineValue('hug', { keywords: ['hug', 'fill'] })?.keyword).toBe('hug');

    const anchor = document.createElement('div');
    document.body.appendChild(anchor);
    let committed = '';
    const input = openCanvasInlineEdit({
      anchor,
      value: '20',
      defaultUnit: 'px',
      onCommit: (p) => {
        committed = p.formatted;
      },
    });
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true }));
    expect(input.value).toBe('24px');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(committed).toBe('24px');

    let cancelled = false;
    const input2 = openCanvasInlineEdit({
      anchor,
      value: '10',
      defaultUnit: 'px',
      onCommit: () => {
        committed = 'should-not-happen';
      },
      onCancel: () => {
        cancelled = true;
      },
    });
    input2.value = '99';
    input2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(cancelled).toBe(true);
    expect(committed).toBe('24px');
    anchor.remove();
  });
});
