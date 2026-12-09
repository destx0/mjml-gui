import mjml2html from "mjml-browser";

describe("MJML 5.4.1 fork (libs/mjml)", () => {
  test("compiles MJML 5.4.1 features (gutter, body id, social border, inline style)", async () => {
    const res = await mjml2html(`<mjml>
      <mj-head>
        <mj-style inline="inline">.accent { color: #ff0000; }</mj-style>
      </mj-head>
      <mj-body id="mail-root">
        <mj-section gutter="16px">
          <mj-column>
            <mj-text css-class="accent">Left</mj-text>
          </mj-column>
          <mj-column>
            <mj-social border="1px solid #cccccc">
              <mj-social-element name="github" border="1px solid #999999">GitHub</mj-social-element>
              <mj-social-element name="web">Web</mj-social-element>
            </mj-social>
          </mj-column>
        </mj-section>
      </mj-body>
    </mjml>`);

    expect(res.errors).toHaveLength(0);
    expect(res.html).toContain('id="mail-root"');
    expect(res.html).toContain("mj-column-gutter-");
    expect(res.html).toContain("color: #ff0000");
    expect(res.html).toContain("border:1px solid #cccccc");
    expect(res.html).toContain("border:1px solid #999999");
  });

  test("compiles native mj-icon-card with exact layout, stack CSS, and icon width block", async () => {
    const res = await mjml2html(`<mjml>
      <mj-head>
        <mj-attributes>
          <mj-class name="card-pad" background-color="#f5f5f5" />
        </mj-attributes>
      </mj-head>
      <mj-body>
        <mj-section>
          <mj-column>
            <mj-icon-card mj-class="card-pad" stack-on-mobile="true" gap="12px">
              <mj-image src="x.png" width="48px" padding="0" />
              <mj-text>Hello card</mj-text>
            </mj-icon-card>
          </mj-column>
        </mj-section>
      </mj-body>
    </mjml>`);

    expect(res.errors).toHaveLength(0);
    expect(res.html).toContain("background-color:#f5f5f5");
    expect(res.html).toContain("mjic-stack mjic-g12");
    expect(res.html).toContain("@media only screen and (max-width:479px)");
    expect(res.html).toMatch(/class="mjic-icon"[\s\S]*?<td[^>]*style="width:48px;display:block;"[\s\S]*?x\.png/);
    expect(res.html).toContain("Hello card");
  });

  test("validates mj-icon-card attributes and allowed children natively with line numbers", async () => {
    const res = await mjml2html(`<mjml>
<mj-body>
<mj-section><mj-column>
<mj-icon-card bogus="1">
  <mj-section></mj-section>
</mj-icon-card>
</mj-column></mj-section>
</mj-body>
</mjml>`);

    expect(res.errors.length).toBeGreaterThanOrEqual(2);
    expect(res.errors.some((e) => e.line === 4 && /bogus/i.test(e.message))).toBe(true);
    expect(res.errors.some((e) => e.line === 5 && /mj-section/i.test(e.message))).toBe(true);
  });

  test("supports async minify and sanitizeStyles", async () => {
    const res = await mjml2html(
      `<mjml>
        <mj-head>
          <mj-style>.x { color: {{brandColor}}; }</mj-style>
        </mj-head>
        <mj-body>
          <mj-section>
            <mj-column>
              <mj-text>   Minified   </mj-text>
            </mj-column>
          </mj-section>
        </mj-body>
      </mjml>`,
      { minify: true, sanitizeStyles: true },
    );

    expect(res.errors).toHaveLength(0);
    expect(res.html).toContain("Minified");
    expect(res.html).toContain("{{brandColor}}");
  });
});
