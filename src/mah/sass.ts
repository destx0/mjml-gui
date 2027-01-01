/** Dart Sass, loaded when a stylesheet needs compiling. */
import { hasSass, registerSass } from './styles';

/** Load Dart Sass on demand (its own chunk in the app build). */
export async function ensureSass(): Promise<void> {
  if (hasSass()) return;
  // Dart Sass (dart2js) leaves traces that break Monaco's AMD loader, so
  // the code view would never open: Node-style globals (`require`,
  // `exports`, `__filename`) and enumerable `call$N` helpers on
  // `Function.prototype`. Drop the globals; hide the helpers (Sass uses them).
  const g = globalThis as any;
  const before = new Set(Object.keys(g));
  const mod: any = await import('sass');
  [Function.prototype, Object.prototype].forEach((proto) =>
    Object.keys(proto).forEach((k) => {
      try {
        Object.defineProperty(proto, k, { enumerable: false });
      } catch {
        // non-configurable: leave it
      }
    }),
  );
  ['require', 'exports', 'module', '__filename', '__dirname'].forEach((k) => {
    if (!before.has(k) && k in g) {
      try {
        delete g[k];
      } catch {
        g[k] = undefined;
      }
    }
  });
  registerSass(mod.compileString ? mod : mod.default);
}
