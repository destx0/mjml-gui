/**
 * Split or Unified, remembered for every diff view (history, Minify). Kept
 * apart from diffView so pages can read it without loading @pierre/diffs.
 */
export type DiffStyleMode = 'split' | 'unified';

const DIFF_STYLE_KEY = 'mjml-diff-style';

export function readDiffStyle(): DiffStyleMode {
  try {
    const raw = globalThis.localStorage?.getItem(DIFF_STYLE_KEY);
    return raw === 'unified' ? 'unified' : 'split';
  } catch {
    return 'split';
  }
}

export function storeDiffStyle(style: DiffStyleMode) {
  try {
    globalThis.localStorage?.setItem(DIFF_STYLE_KEY, style);
  } catch {
    // storage unavailable
  }
}
