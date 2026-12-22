/**
 * The languages diffs are coloured in. The build puts this module in place of
 * `shiki/langs` (tools/vite-slim.mjs), whose ~240 grammars were 4 MB of the
 * app; every other file type shows as plain text.
 */
import { EXTENSION_TO_FILE_FORMAT } from '@pierre/diffs';

type Loader = () => Promise<{ default: any[] }>;

const COLOURED: Record<string, Loader> = {
  html: () => import('shiki/langs/html.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  scss: () => import('shiki/langs/scss.mjs'),
  sass: () => import('shiki/langs/sass.mjs'),
  less: () => import('shiki/langs/less.mjs'),
  javascript: () => import('shiki/langs/javascript.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  xml: () => import('shiki/langs/xml.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
  yml: () => import('shiki/langs/yaml.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
};

/** A grammar with no rules. The diff view fails on a language it can't find, so each one left out gets this. */
const plain =
  (name: string): Loader =>
  () =>
    Promise.resolve({ default: [{ name, scopeName: `text.${name}`, patterns: [], repository: {} }] });

export const bundledLanguages: Record<string, Loader> = {
  ...Object.fromEntries(Object.values(EXTENSION_TO_FILE_FORMAT).map((name) => [name, plain(String(name))])),
  ...COLOURED,
};
