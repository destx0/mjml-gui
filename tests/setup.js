import _ from "underscore";

// A Map behind the Storage API: missing keys read as null, keys never clash
// with the methods.
const store = new Map();
const localStorage = {
  getItem: (key) => (store.has(String(key)) ? store.get(String(key)) : null),
  setItem: (key, value) => void store.set(String(key), String(value)),
  removeItem: (key) => void store.delete(String(key)),
  clear: () => store.clear(),
  key: (i) => Array.from(store.keys())[i] ?? null,
  get length() {
    return store.size;
  },
};

global._ = _;
// After the globals above (imports would load it first).
global.grapesjs = (await import("grapesjs")).default;
global.$ = global.grapesjs.$;
// jsdom's own Storage is a getter on the window: replace it, not assign.
Object.defineProperty(globalThis, "localStorage", { value: localStorage, configurable: true, writable: true });

// Monaco comes from a CDN; tests never load it (the code views keep their
// textarea fallback), as under a DOM that loads no scripts.
vi.mock("../src/codeEditor/monacoLoader", () => ({ loadMonaco: () => new Promise(() => {}), whenMonaco: () => {} }));

// Leaving elements go at once: what is on the page is what the app says is on it.
if (typeof Element !== 'undefined') delete Element.prototype.animate;
