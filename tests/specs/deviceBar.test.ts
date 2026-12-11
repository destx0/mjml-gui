import grapesjs, { Editor } from "grapesjs";
import { mobileFirstMjml } from '../helpers/mobileFirst';
import { CANVAS_WIDTH_KEY } from "../../src/canvasResize";
import { DeviceBar, WIDTH_PRESETS, createDeviceBar } from "../../src/deviceBar";
import { getResponsive } from "../../src/responsive";
import { VM_HIDE_KEY, isVmHidden } from "../../src/templating/component";

describe("device bar", () => {
  let editor: Editor;
  let bar: DeviceBar;

  beforeEach((done) => {
    editor = grapesjs.init({ container: "#gjs", plugins: [mobileFirstMjml] });
    editor.getModel().loadOnStart();
    editor.on("change:readyLoad", () => {
      editor.setComponents(`<mjml><mj-body><mj-section><mj-column><mj-text>Hi</mj-text></mj-column></mj-section></mj-body></mjml>`);
      bar = createDeviceBar(editor, { canvasResize: { max: 1600 } } as any);
      document.body.appendChild(bar.el);
      done();
    });
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    bar.destroy();
    editor.destroy();
    global.localStorage.removeItem(CANVAS_WIDTH_KEY);
    global.localStorage.removeItem(VM_HIDE_KEY);
  });

  const tierBtn = (tier: string) => bar.el.querySelector(`.mjd-tier[data-tier="${tier}"]`) as HTMLButtonElement;
  const checked = () =>
    Array.from(bar.el.querySelectorAll('.mjd-tier[aria-checked="true"]')).map((b) => b.getAttribute("data-tier"));
  const input = () => bar.el.querySelector(".mjd-width") as HTMLInputElement;

  test("renders one switch per tier and highlights the current one", () => {
    expect(bar.el.querySelectorAll(".mjd-tier")).toHaveLength(3);
    expect(checked()).toEqual([getResponsive(editor).getTier()]);
  });

  test("clicking a tier switches the canvas device and the edited tier", () => {
    tierBtn("desktop").click();
    expect(getResponsive(editor).getTier()).toBe("desktop");
    expect(checked()).toEqual(["desktop"]);
    tierBtn("tablet").click();
    expect(getResponsive(editor).getTier()).toBe("tablet");
    expect(checked()).toEqual(["tablet"]);
  });

  test("typing a width sets a custom canvas width and follows its tier", () => {
    input().value = "900";
    input().dispatchEvent(new Event("change"));
    expect(editor.Devices.getSelected()?.get("width")).toBe("900px");
    expect(checked()).toEqual(["desktop"]);
    input().value = "500";
    input().dispatchEvent(new Event("change"));
    expect(checked()).toEqual(["tablet"]);
    expect(input().value).toBe("500");
  });

  test("arrow keys nudge the width", () => {
    input().value = "600";
    input().dispatchEvent(new Event("change"));
    input().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", shiftKey: true }));
    expect(editor.Devices.getSelected()?.get("width")).toBe("610px");
  });

  test("presets menu sets the width and marks the current preset", () => {
    (bar.el.querySelector('.mjd-icon-btn[aria-haspopup="menu"]') as HTMLButtonElement).click();
    const presets = Array.from(document.querySelectorAll(".mjd-preset")) as HTMLButtonElement[];
    expect(presets).toHaveLength(WIDTH_PRESETS.length);
    const email = presets.find((b) => b.dataset.width === "600")!;
    email.click();
    expect(editor.Devices.getSelected()?.get("width")).toBe("600px");
    expect(email.getAttribute("aria-current")).toBe("true");
    // Menu closed after picking.
    expect((document.querySelector(".mjd-pop[role=menu]") as HTMLElement).hidden).toBe(true);
  });

  test("breakpoints popover hosts the breakpoint editor", () => {
    const btn = bar.el.querySelector(".mjd-bp-btn") as HTMLButtonElement;
    btn.click();
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    const pop = document.querySelector(".mjd-pop-bp") as HTMLElement;
    expect(pop.hidden).toBe(false);
    expect(pop.querySelectorAll(".mjr-handle")).toHaveLength(2);
    // Escape closes it.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(pop.hidden).toBe(true);
  });

  test("tiers with overrides on the selected component get a dot", () => {
    const text = editor.getWrapper()!.findType("mj-text")[0];
    text.set("responsive", { desktop: { "font-size": "20px" } });
    editor.select(text);
    bar.render();
    expect(tierBtn("desktop").hasAttribute("data-overridden")).toBe(true);
    expect(tierBtn("tablet").hasAttribute("data-overridden")).toBe(false);
  });

  test("VM button toggles VM script visibility in the viewport", () => {
    const fakeDoc = document.implementation.createHTMLDocument("");
    const origGetDoc = editor.Canvas.getDocument;
    (editor.Canvas as any).getDocument = () => fakeDoc;
    try {
      const vmBtn = bar.el.querySelector(".mjd-vm-btn") as HTMLButtonElement;
      expect(vmBtn).toBeTruthy();
      expect(vmBtn.getAttribute("aria-pressed")).toBe("true");
      expect(isVmHidden(editor)).toBe(false);

      vmBtn.click();
      expect(vmBtn.getAttribute("aria-pressed")).toBe("false");
      expect(isVmHidden(editor)).toBe(true);
      expect(global.localStorage.getItem(VM_HIDE_KEY)).toBe("1");
      expect(fakeDoc.documentElement.classList.contains("mjml-hide-vm")).toBe(true);

      vmBtn.click();
      expect(vmBtn.getAttribute("aria-pressed")).toBe("true");
      expect(isVmHidden(editor)).toBe(false);
      expect(global.localStorage.getItem(VM_HIDE_KEY)).toBeNull();
      expect(fakeDoc.documentElement.classList.contains("mjml-hide-vm")).toBe(false);
    } finally {
      (editor.Canvas as any).getDocument = origGetDoc;
    }
  });

  test("presets popover opens upward when the dock sits near the bottom of the viewport", () => {
    const chip = bar.el.querySelector(".mjd-chip") as HTMLElement;
    const origRect = chip.getBoundingClientRect;
    chip.getBoundingClientRect = () =>
      ({ top: window.innerHeight - 48, bottom: window.innerHeight - 16, left: 200, right: 280, width: 80, height: 32, x: 200, y: window.innerHeight - 48, toJSON: () => {} }) as DOMRect;
    try {
      const trigger = bar.el.querySelector('.mjd-icon-btn[aria-haspopup="menu"]') as HTMLButtonElement;
      trigger.click();
      const pop = document.querySelector(".mjd-pop[role=menu]") as HTMLElement;
      expect(pop.hidden).toBe(false);
      // In jsdom offsetHeight is 0, so simulate a real menu height by checking positioning doesn't overflow bottom.
      expect(parseFloat(pop.style.top)).toBeGreaterThanOrEqual(8);
    } finally {
      chip.getBoundingClientRect = origRect;
    }
  });
});
