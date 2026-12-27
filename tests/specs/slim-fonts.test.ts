/** The built app carries one Font Awesome font, and a stylesheet that asks for no other. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { copyFontAwesome } from '../../tools/vite-slim.mjs';

test('Font Awesome goes out as its .woff2 and one stylesheet that names only that', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mah-fonts-'));
  try {
    const from = path.resolve('node_modules/font-awesome');
    copyFontAwesome(from, out);
    const files = (fs.readdirSync(out, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(out, f)).isFile()).sort();
    expect(files).toEqual(['README.md', 'css/font-awesome.min.css', 'fonts/fontawesome-webfont.woff2']);
    const css = fs.readFileSync(path.join(out, 'css/font-awesome.min.css'), 'utf8');
    const urls = Array.from(css.matchAll(/url\('([^'?#]+)/g), (m) => m[1]);
    expect(urls).toEqual(['../fonts/fontawesome-webfont.woff2']);
    expect(fs.existsSync(path.resolve(out, 'css', urls[0]))).toBe(true);
    // Everything else as it was: the licence, the icons.
    const rest = (s: string) => s.replace(/@font-face\{[^}]*\}/, '');
    expect(rest(css)).toBe(rest(fs.readFileSync(path.join(from, 'css/font-awesome.min.css'), 'utf8')));
    // What the page asks for.
    expect(fs.readFileSync(path.resolve('index.html'), 'utf8')).toContain("cssIcons: 'vendor/font-awesome/css/font-awesome.min.css'");
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
