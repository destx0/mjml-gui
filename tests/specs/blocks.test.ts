import grapesjs, { Editor } from "grapesjs";
import mahmail from "../../src";
import { isBlockForFormat } from "../../src/mah/editor/blocks";
import { loadMahSource } from "../../src/mah/editor";

describe("blocks", () => {
  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: "#gjs", plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on("change:readyLoad", () => done());
  }));

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  test(".mah elements: themed icons, their own categories", () => {
    const mah = editor.Blocks.getAll().filter((b: any) => String(b.getId()).startsWith("mahb-"));
    expect(mah.map((b: any) => b.getId())).toEqual(expect.arrayContaining(["mahb-section", "mahb-row-2", "mahb-btn", "mahb-if"]));
    mah.forEach((b: any) => expect(b.get("media")).toContain('class="mj-block-icon"'));
  });

  test("only .mah blocks exist, shown while a .mah file is open", () => {
    const ids = editor.Blocks.getAll().map((b: any) => String(b.getId()));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id: string) => id.startsWith("mahb-"))).toBe(true);
    expect(isBlockForFormat(editor, "mahb-btn")).toBe(false);
    loadMahSource(editor, { path: "emails/T.mah", src: "<body>\n  <p>x</p>\n</body>\n", files: {} });
    expect(isBlockForFormat(editor, "mahb-btn")).toBe(true);
  });
});
