/**
 * Stylesheets: `.css` as is, `.scss`/`.sass` through Dart Sass. Every
 * `@use`/`@import`/`@forward` resolves through the project host, so the same
 * code works on disk (tests) and in the editor's in-memory project.
 */
import type * as SassApi from 'sass';
import { MahDiagnostic } from './ast';
import { MahHost, resolvePath } from './include';

const toUrl = (path: string) => new URL('mah:' + encodeURI(path));
const fromUrl = (url: URL) => decodeURI(url.pathname);
const syntaxOf = (path: string): 'scss' | 'indented' | 'css' => (/\.sass$/i.test(path) ? 'indented' : /\.css$/i.test(path) ? 'css' : 'scss');

/** Candidate files for a Sass import like `tokens` from `styles/system.scss`. */
function candidates(path: string): string[] {
  if (/\.(s[ac]ss|css)$/i.test(path)) {
    const slash = path.lastIndexOf('/');
    return [path, `${path.slice(0, slash + 1)}_${path.slice(slash + 1)}`];
  }
  const slash = path.lastIndexOf('/');
  const dir = path.slice(0, slash + 1);
  const base = path.slice(slash + 1);
  return [`${path}.scss`, `${dir}_${base}.scss`, `${path}.sass`, `${dir}_${base}.sass`, `${path}.css`, `${path}/_index.scss`, `${path}/index.scss`];
}

type Sass = Pick<typeof SassApi, 'compileString'>;
let sassImpl: Sass | null = null;

/**
 * Dart Sass is large (≈5 MB): it is passed in rather than imported, so the
 * browser can load it on demand. Node callers: `registerSass(require('sass'))`.
 */
export function registerSass(impl: Sass): void {
  sassImpl = impl;
}

export const hasSass = () => !!sassImpl;

/** Compile one stylesheet file to CSS. Errors become diagnostics and yield ''. */
export function compileStylesheet(path: string, host: MahHost, diagnostics: MahDiagnostic[]): string {
  const src = host.readFile(path);
  if (src === undefined) {
    diagnostics.push({ level: 'error', code: 'mah/style-missing', message: `Stylesheet not found: ${path}`, file: path });
    return '';
  }
  if (syntaxOf(path) === 'css') return src;
  const sass = sassImpl;
  if (!sass) {
    diagnostics.push({ level: 'error', code: 'mah/sass-unavailable', message: `Sass is not loaded; cannot compile ${path}`, file: path });
    return '';
  }
  try {
    const out = sass.compileString(src, {
      syntax: syntaxOf(path),
      url: toUrl(path),
      style: 'expanded',
      importers: [
        {
          canonicalize(url: string, context: { containingUrl: URL | null }) {
            const base = context.containingUrl ? fromUrl(context.containingUrl) : path;
            const target = url.startsWith('mah:') ? fromUrl(new URL(url)) : resolvePath(base, url);
            const hit = candidates(target).find((p) => host.readFile(p) !== undefined);
            return hit ? toUrl(hit) : null;
          },
          load(url: URL) {
            const p = fromUrl(url);
            const contents = host.readFile(p);
            return contents === undefined ? null : { contents, syntax: syntaxOf(p) };
          },
        },
      ],
      logger: {
        warn(message: string) {
          diagnostics.push({ level: 'warning', code: 'mah/sass', message, file: path });
        },
        debug() {},
      },
    } as any);
    return out.css;
  } catch (err: any) {
    diagnostics.push({ level: 'error', code: 'mah/sass', message: String(err?.message || err), file: path });
    return '';
  }
}
