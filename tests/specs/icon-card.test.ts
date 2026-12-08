import grapesjs, { Editor } from "grapesjs";
import mjml2html from "mjml-browser";
import grapesJSMJML from "../../src";
import {
  PLACEHOLDER_ICON,
  addCardIcon,
  closestCard,
  getCardIcon,
  getCardSettings,
  isCardIcon,
  readIconSizes,
  setCardAttrs,
  setImageWidth,
} from "../../src/components/IconCard";
import { cardHtml, expandIconCards } from "../../src/components/iconCardMjml";
import { cardSection } from "../../src/inspector/cardSection";

describe("icon card", () => {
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

  const wrap = (inner: string) => `<mjml><mj-body><mj-section><mj-column>${inner}</mj-column></mj-section></mj-body></mjml>`;
  const load = (blockId: string) => {
    const block = editor.Blocks.get(blockId) as any;
    editor.setComponents(wrap(block.get("content")));
    return editor.getWrapper()!.findType("mj-icon-card")[0] as any;
  };
  const compile = () => editor.Commands.run("mjml-code-to-html");
  const exported = () => editor.Commands.run("mjml-code") as string;

  test("block is a card made of real components", () => {
    const card = load("mj-icon-card");
    expect(card).toBeTruthy();
    expect(getCardIcon(card)!.get("type")).toBe("mj-image");
    expect(card.findType("mj-text")).toHaveLength(2);
    expect(getCardSettings(card)).toMatchObject({ position: "left", gap: 16, valign: "middle", stack: false });
    expect(compile().errors).toHaveLength(0);
  });

  test("every preset compiles to a fixed icon cell and a fluid content cell", () => {
    ["mj-icon-card", "mj-icon-card-right", "mj-icon-card-top"].forEach((id) => {
      load(id);
      const { html, errors } = compile();
      expect(errors).toHaveLength(0);
      expect(html).toContain('class="mjic-icon"');
      expect(html).toContain('class="mjic-body"');
      expect(html).not.toContain("<mj-icon-card");
    });
    load("mj-icon-card-right");
    const html = compile().html;
    // Icon cell first (on top when stacked), shown on the right by `dir`.
    expect(html).toContain('class="mjic-layout" dir="rtl"');
    expect(html.indexOf('class="mjic-icon"')).toBeLessThan(html.indexOf('class="mjic-body"'));
  });

  test("settings are plain attributes and export as clean MJML", () => {
    const card = load("mj-icon-card");
    setCardAttrs(card, { "icon-position": "top", gap: "24px", "stack-on-mobile": true });
    expect(getCardSettings(card)).toMatchObject({ position: "top", gap: 24, stack: true });
    const mjml = exported();
    expect(mjml).toContain('<mj-icon-card icon-position="top" gap="24px"');
    expect(mjml).toContain('stack-on-mobile="true"');
    setCardAttrs(card, { "stack-on-mobile": false });
    expect(card.getAttributes()["stack-on-mobile"]).toBeUndefined();
  });

  test("icon size per breakpoint lives on the icon image", () => {
    const card = load("mj-icon-card");
    const icon = getCardIcon(card)!;
    setImageWidth(editor, icon, "mobile", 40);
    setImageWidth(editor, icon, "desktop", 64);
    expect(icon.getAttributes().width).toBe("40px");
    expect(readIconSizes(icon)).toEqual({ mobile: 40, desktop: 64 });
    setImageWidth(editor, icon, "desktop", null);
    expect(readIconSizes(icon)).toEqual({ mobile: 40 });
    expect(icon.get("responsive")).toBeUndefined();
  });

  test("per-breakpoint icon sizes reach the HTML through the image's own overrides", () => {
    const card = load("mj-icon-card");
    setImageWidth(editor, getCardIcon(card)!, "desktop", 72);
    const { html, errors } = compile();
    expect(errors).toHaveLength(0);
    expect(html).toMatch(/@media only screen and \(min-width: ?768px\)[\s\S]*width: 72px !important/);
    expect(html).toContain("width: auto !important"); // icon cell follows the icon
  });

  test("closestCard / isCardIcon find the card from any part", () => {
    const card = load("mj-icon-card");
    const [title] = card.findType("mj-text");
    expect(closestCard(title)).toBe(card);
    expect(closestCard(card)).toBe(card);
    expect(isCardIcon(getCardIcon(card))).toBe(true);
    expect(isCardIcon(title)).toBe(false);
    expect(closestCard(card.parent())).toBeUndefined();
  });

  test("dropped content compiles inside the card", () => {
    const card = load("mj-icon-card");
    card.components().add({ type: "mj-button", tagName: "mj-button", content: "Go" });
    const { html, errors } = compile();
    expect(errors).toHaveLength(0);
    expect(html).toMatch(/mjic-body[\s\S]*Go[\s\S]*<\/p>/);
  });

  test("nothing lands before the icon, except undo putting things back", () => {
    const card = load("mj-icon-card");
    const icon = getCardIcon(card)!;
    const [added] = [card.components().add({ type: "mj-text", tagName: "mj-text", content: "Top" }, { at: 0 })].flat();
    expect(card.components().indexOf(added)).toBe(1);
    expect(getCardIcon(card)).toBe(icon);

    const um = editor.UndoManager;
    um.clear();
    icon.remove();
    expect(getCardIcon(card)).toBeUndefined();
    um.undo();
    expect(getCardIcon(card)).toBe(icon);
    expect(card.components().at(0)).toBe(icon);
  });

  test("addCardIcon gives an icon-less card a first image", () => {
    const card = load("mj-icon-card-top");
    const icon = getCardIcon(card)!;
    expect(addCardIcon(card)).toBe(icon);
    icon.remove();
    const added = addCardIcon(card)!;
    expect(added.get("type")).toBe("mj-image");
    expect(getCardIcon(card)).toBe(added);
    expect(added.getAttributes()).toMatchObject({ src: PLACEHOLDER_ICON, align: "center" });
  });

  test("the card section shows only for cards", () => {
    const card = load("mj-icon-card");
    expect(cardSection(editor, getCardIcon(card)!)).toBeNull();
    expect(cardSection(editor, card)!.el.textContent).toContain("Replace");
    getCardIcon(card)!.remove();
    expect(cardSection(editor, card)!.el.textContent).toContain("Add icon");
  });

  test("round-trips through exported MJML", () => {
    const card = load("mj-icon-card-right");
    setImageWidth(editor, getCardIcon(card)!, "desktop", 70);
    const mjml = exported();
    editor.setComponents(mjml);
    const again = editor.getWrapper()!.findType("mj-icon-card")[0] as any;
    expect(getCardSettings(again).position).toBe("right");
    expect(readIconSizes(getCardIcon(again))).toEqual({ mobile: 56, desktop: 70 });
    const normalize = (code: string) => code.replace(/mjr-c\d+/g, "mjr-c#");
    expect(normalize(exported())).toBe(normalize(mjml));
  });
});

describe("mj-icon-card expansion", () => {
  const compile = (src: string) => (mjml2html as any)(src, { keepComments: true });

  test("sources without cards are untouched", () => {
    const src = "<mjml><mj-body></mj-body></mjml>";
    expect(expandIconCards(src, compile)).toBe(src);
  });

  test("keeps line numbers and adds the card styles to the head", () => {
    const src = `<mjml>
<mj-body>
<mj-section><mj-column>
<mj-icon-card stack-on-mobile="true" gap="12px">
  <mj-image src="x.png" width="48px" padding="0"/>
  <mj-text>Hi</mj-text>
</mj-icon-card>
<mj-text>after</mj-text>
</mj-column></mj-section>
</mj-body>
</mjml>`;
    const out = expandIconCards(src, compile);
    expect(out.split("\n")).toHaveLength(src.split("\n").length);
    expect(out.split("\n")[7]).toBe("<mj-text>after</mj-text>");
    expect(out).toContain("<mj-head><mj-style>");
    expect(out).toContain("@media only screen and (max-width:479px)");
    expect(out).toContain("mjic-stack mjic-g12");
  });

  test("the icon image keeps its width beside the fluid content cell", () => {
    const src = `<mjml><mj-body><mj-section><mj-column><mj-icon-card>
  <mj-image src="x.png" width="48px" padding="0"/><mj-text>Hi</mj-text>
</mj-icon-card></mj-column></mj-section></mj-body></mjml>`;
    const html = compile(expandIconCards(src, compile)).html;
    // A `width:100%` image in an auto cell has no minimum width: as a block,
    // its cell keeps the icon's width (no collapsed icon in Chrome / Apple Mail).
    expect(html).toMatch(/class="mjic-icon"[\s\S]*?<td[^>]*style="width:48px;display:block;"[\s\S]*?x\.png/);
  });

  test("cardHtml orders cells by position", () => {
    const left = cardHtml({ "icon-position": "left" }, "<tr><td>I</td></tr>", "<tr><td>B</td></tr>", 48);
    expect(left.indexOf("mjic-icon")).toBeLessThan(left.indexOf("mjic-body"));
    expect(left).toContain('width="48"');
    const right = cardHtml({ "icon-position": "right" }, "<tr><td>I</td></tr>", "<tr><td>B</td></tr>");
    expect(right).toContain('dir="rtl"');
    expect(right.indexOf("mjic-icon")).toBeLessThan(right.indexOf("mjic-body"));
    expect(right).toContain('class="mjic-body" dir="ltr"');
    const noIcon = cardHtml({ "icon-position": "right" }, null, "<tr><td>B</td></tr>");
    expect(noIcon).not.toContain("dir=");
    const top = cardHtml({ "icon-position": "top", gap: "10px" }, "<tr><td>I</td></tr>", "");
    expect(top).toContain("padding-bottom:10px");
  });
});
