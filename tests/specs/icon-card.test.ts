import grapesjs, { Editor } from "grapesjs";
import mjml2html from "mjml-browser";
import grapesJSMJML from "../../src";
import {
  closestCard,
  getCardIcon,
  getCardSettings,
  isCardIcon,
  migrateLegacyCard,
  readIconSizes,
  setCardAttrs,
  setImageWidth,
} from "../../src/components/IconCard";
import { cardHtml, expandIconCards } from "../../src/components/iconCardMjml";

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
    expect(html.indexOf("mjic-body")).toBeLessThan(html.indexOf("mjic-icon\""));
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

  test("legacy icon-card sections migrate to mj-icon-card", () => {
    editor.setComponents(`<mjml><mj-body>
      <mj-section css-class="icon-card" padding="12px 24px">
        <mj-group>
          <mj-column css-class="icon-card-body" width="86%" vertical-align="top">
            <mj-text padding="0">Title</mj-text>
          </mj-column>
          <mj-column css-class="icon-card-icon" width="14%" padding-left="20px" vertical-align="top">
            <mj-image src="x.png" width="60px" padding="0"></mj-image>
          </mj-column>
        </mj-group>
      </mj-section></mj-body></mjml>`);
    const section = editor.getWrapper()!.findType("mj-section")[0] as any;
    const card = migrateLegacyCard(section)!;
    expect(card).toBeTruthy();
    expect(section.getAttributes()["css-class"]).toBeUndefined();
    expect(getCardSettings(card)).toMatchObject({ position: "right", gap: 20, valign: "top", stack: false });
    expect(getCardIcon(card)!.getAttributes().width).toBe("60px");
    expect(card.findType("mj-text")).toHaveLength(1);
    expect(compile().errors).toHaveLength(0);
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

  test("cardHtml orders cells by position", () => {
    const left = cardHtml({ "icon-position": "left" }, "<tr><td>I</td></tr>", "<tr><td>B</td></tr>", 48);
    expect(left.indexOf("mjic-icon")).toBeLessThan(left.indexOf("mjic-body"));
    expect(left).toContain('width="48"');
    const right = cardHtml({ "icon-position": "right" }, "<tr><td>I</td></tr>", "<tr><td>B</td></tr>");
    expect(right.indexOf("mjic-body")).toBeLessThan(right.indexOf("mjic-icon"));
    const top = cardHtml({ "icon-position": "top", gap: "10px" }, "<tr><td>I</td></tr>", "");
    expect(top).toContain("padding-bottom:10px");
  });
});
