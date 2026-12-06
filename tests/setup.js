import "regenerator-runtime/runtime";
import "whatwg-fetch";
import _ from "underscore";

// jest 24's jsdom predates TextEncoder — browsers all ship it natively.
import { TextEncoder, TextDecoder } from "util";
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;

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
global.__GJS_VERSION__ = "";
global.grapesjs = require("grapesjs");
global.$ = global.grapesjs.$;
global.localStorage = localStorage;
