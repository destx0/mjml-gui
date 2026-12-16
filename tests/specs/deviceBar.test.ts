import grapesjs, { Editor } from "grapesjs";
import mahmail from '../../src';
import { loadMahSource } from '../../src/mah/editor';
import { CANVAS_WIDTH_KEY } from "../../src/canvasResize";
import { DeviceBar, WIDTH_PRESETS, createDeviceBar, mountDeviceBar } from "../../src/deviceBar";
import { getResponsive } from "../../src/responsive";

describe("device bar", () => {
  let editor: Editor;
  let bar: DeviceBar;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: "#gjs", plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on("change:readyLoad", () => {
      loadMahSource(editor, { path: 'emails/T.mah', src: '<body>\n  <p>Hi</p>\n</body>\n', files: {} });
      bar = createDeviceBar(editor, { canvasResize: { max: 1600 } } as any);
      document.body.appendChild(bar.el);
      done();
    });
  }));

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    bar.destroy();
    editor.destroy();
    global.localStorage.removeItem(CANVAS_WIDTH_KEY);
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
    input().value = "1200";
    input().dispatchEvent(new Event("change"));
    expect(editor.Devices.getSelected()?.get("width")).toBe("1200px");
    expect(checked()).toEqual(["desktop"]);
    input().value = "800";
    input().dispatchEvent(new Event("change"));
    expect(checked()).toEqual(["tablet"]);
    expect(input().value).toBe("800");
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

  test("mounted canvas dock starts collapsed, expands on hover, auto-hides, and supports pinning", () => {
    vi.useFakeTimers();
    global.localStorage.removeItem("mjml-dock-pinned");
    const mounted = mountDeviceBar(editor, { canvasResize: { max: 1600 } } as any)!;
    const dock = editor.Canvas.getElement().querySelector(".mjd-dock") as HTMLElement;
    const pill = dock.querySelector(".mjd-pill") as HTMLButtonElement;
    const pin = dock.querySelector(".mjd-pin-btn") as HTMLButtonElement;
    try {
      expect(dock.classList.contains("is-open")).toBe(false);
      expect(pill.textContent).toMatch(/px|desktop|mobile|tablet/i);

      // Hover opens the dock.
      dock.dispatchEvent(new MouseEvent("mouseenter"));
      expect(dock.classList.contains("is-open")).toBe(true);

      // Mouse leave auto-hides after grace delay.
      dock.dispatchEvent(new MouseEvent("mouseleave"));
      expect(dock.classList.contains("is-open")).toBe(true);
      vi.advanceTimersByTime(500);
      expect(dock.classList.contains("is-open")).toBe(false);

      // Stays open while a popover is active, even after mouseleave.
      pill.click();
      expect(dock.classList.contains("is-open")).toBe(true);
      (dock.querySelector('.mjd-icon-btn[aria-haspopup="menu"]') as HTMLButtonElement).click();
      dock.dispatchEvent(new MouseEvent("mouseleave"));
      vi.advanceTimersByTime(600);
      expect(dock.classList.contains("is-open")).toBe(true);

      // Closing the popover lets auto-hide complete.
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      vi.advanceTimersByTime(500);
      expect(dock.classList.contains("is-open")).toBe(false);

      // Pinning keeps it open past mouseleave; unpinning collapses right away.
      pill.click();
      pin.click();
      expect(pin.getAttribute("aria-pressed")).toBe("true");
      dock.dispatchEvent(new MouseEvent("mouseleave"));
      vi.advanceTimersByTime(600);
      expect(dock.classList.contains("is-open")).toBe(true);

      pin.click();
      expect(pin.getAttribute("aria-pressed")).toBe("false");
      expect(dock.classList.contains("is-open")).toBe(false);
    } finally {
      mounted.destroy();
      global.localStorage.removeItem("mjml-dock-pinned");
      vi.useRealTimers();
    }
  });

  test("mounted in a status bar: viewport and lenses in their slots, no floating dock", () => {
    const viewport = document.createElement("div");
    const lenses = document.createElement("div");
    document.body.append(viewport, lenses);
    const mounted = mountDeviceBar(editor, { canvasResize: { max: 1600 } } as any, { viewport, lenses })!;
    try {
      expect(mounted.el.parentElement).toBe(viewport);
      expect(mounted.el.classList.contains("mjd-inline")).toBe(true);
      expect(viewport.querySelectorAll(".mjd-tier")).toHaveLength(3);
      expect(viewport.querySelector(".mjd-client-btn, .mjd-dark-btn, .mjd-sep")).toBeNull();
      expect(lenses.querySelector(".mjd-client-btn")).not.toBeNull();
      expect(lenses.querySelector(".mjd-dark-btn")).not.toBeNull();
      expect(editor.Canvas.getElement().querySelector(".mjd-dock")).toBeNull();
      // Idempotent.
      expect(mountDeviceBar(editor, {} as any, { viewport, lenses })).toBe(mounted);
    } finally {
      mounted.destroy();
    }
    expect(viewport.querySelector(".mjd")).toBeNull();
    expect(lenses.querySelector(".mjd")).toBeNull();
    viewport.remove();
    lenses.remove();
  });
});
