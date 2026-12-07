import { blockLabel, blockOf, scanVm } from '../../src/codeEditor/vmBlocks';

describe('VM comment blocks', () => {
  const SRC = `<mjml>
  <!--[vm #set($name = "there")]-->
  <mj-body>
    <!--[vm #if($lead.Tier == "Gold")]-->
    <mj-section></mj-section>
    <!--[vm #elseif($lead.Tier == "Silver")]-->
    <mj-section></mj-section>
    <!--[vm #else]-->
    <!--[vm #foreach($item in $items)]-->
    <mj-section></mj-section>
    <!--[vm #end]-->
    <!--[vm #end]-->
    <!--[vm ## a note]-->
    <!--[vm #if($a)#set($b = "#end")#end]-->
    <!-- plain comment -->
  </mj-body>
</mjml>`;

  test('reads directives and pairs blocks', () => {
    const scan = scanVm(SRC);
    expect(scan.directives.map((d) => `${d.keyword}:${d.role}`)).toEqual([
      'set:line', 'if:open', 'elseif:mid', 'else:mid', 'foreach:open', 'end:close', 'end:close', '##:line', 'if:line',
    ]);
    expect(scan.blocks).toEqual([
      { open: 1, mids: [2, 3], close: 6 },
      { open: 4, mids: [], close: 5 },
    ]);
    expect(scan.stray).toEqual([]);
    expect(blockOf(scan, 3)).toBe(scan.blocks[0]);
    expect(blockOf(scan, 0)).toBeNull();
    expect(SRC.slice(scan.directives[1].start, scan.directives[1].end)).toBe('<!--[vm #if($lead.Tier == "Gold")]-->');
  });

  test('unclosed and stray directives', () => {
    const scan = scanVm('<!--[vm #end]--><!--[vm #foreach($i in $x)]--><!--[vm #else]--><!--[vm #if($y)]-->');
    expect(scan.stray).toEqual([0, 2]); // #end with nothing open; #else inside a #foreach
    expect(scan.blocks.map((b) => b.close)).toEqual([null, null]);
  });

  test('labels stay short', () => {
    expect(blockLabel('#if($a == 1)')).toBe('#if($a == 1)');
    expect(blockLabel(`#if(${'x'.repeat(60)})`, 20)).toHaveLength(20);
  });
});
