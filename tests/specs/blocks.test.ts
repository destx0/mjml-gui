import grapesjs, { Editor } from "grapesjs";
import grapesJSMJML from "../../src";
import { blockIcons, categoryOrder } from "../../src/blockIcons";

describe("blocks", () => {
  let editor: Editor;

  beforeEach((done) => {
    editor = grapesjs.init({ container: "#gjs", plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on("change:readyLoad", () => done());
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  const catId = (block: any) => {
    const cat = block.get("category");
    return cat && (cat.get ? cat.get("id") : cat.id || cat);
  };

  // Template-language blocks ("Logic") come after the default ones.
  // (.mah elements, `mahb-…`, are their own set: shown only for .mah files.)
  const defaults = () => editor.Blocks.getAll().filter((b: any) => !/^(tpl|mahb)-/.test(String(b.getId())));

  test(".mah elements: themed icons, their own categories", () => {
    const mah = editor.Blocks.getAll().filter((b: any) => String(b.getId()).startsWith("mahb-"));
    expect(mah.map((b: any) => b.getId())).toEqual(expect.arrayContaining(["mahb-section", "mahb-row-2", "mahb-btn", "mahb-if"]));
    mah.forEach((b: any) => expect(b.get("media")).toContain('class="mj-block-icon"'));
  });

  test("every default block has a themed SVG thumbnail", () => {
    const blocks = defaults();
    expect(blocks.length).toBeGreaterThan(0);
    blocks.forEach((block: any) => {
      expect(block.get("media")).toBe(blockIcons[block.getId()]);
      expect(block.get("media")).toContain('class="mj-block-icon"');
    });
  });

  test("blocks are added grouped in category order", () => {
    const ranks = defaults().map((b: any) => categoryOrder.indexOf(catId(b)));
    expect(ranks.every((r: number) => r >= 0)).toBe(true);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });

  test("logic blocks insert template markers", () => {
    const logic = editor.Blocks.getAll().filter((b: any) => catId(b) === "logic");
    expect(logic.map((b: any) => b.getId())).toEqual(["tpl-if", "tpl-if-else", "tpl-foreach", "tpl-set", "tpl-comment", "tpl-output"]);
    // Blocks are containers (no #end to lose); single directives stay markers.
    expect(logic[0].get("content")).toEqual([{ type: "mah-if", code: "#if($condition)", components: [] }]);
    expect(logic[1].get("content")).toEqual([{ type: "mah-if", code: "#if($condition)", components: [{ type: "mah-else", code: "#else", components: [] }] }]);
    expect(logic[2].get("content")).toEqual([{ type: "mah-each", code: "#foreach($item in $items)", components: [] }]);
    expect(logic[3].get("content")).toEqual([{ type: "mj-tpl", code: '#set($name = "value")' }]);
    logic.forEach((b: any) => expect(b.get("media")).toContain('class="mj-block-icon"'));
  });

  test("card presets compile to valid MJML", async () => {
    for (const id of ["mj-icon-card", "mj-icon-card-right", "mj-icon-card-top"]) {
      const block = editor.Blocks.get(id) as any;
      expect(block).toBeTruthy();
      editor.setComponents(`<mjml><mj-body><mj-section><mj-column>${block.get("content")}</mj-column></mj-section></mj-body></mjml>`);
      expect(editor.getWrapper()!.findType("mj-icon-card")).toHaveLength(1);
      const { errors } = await editor.Commands.run("mjml-code-to-html");
      expect(errors).toHaveLength(0);
    }
  });
});
