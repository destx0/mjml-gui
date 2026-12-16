/**
 * Vanilla `@pierre/diffs` wrapper synced to mahMail's Everforest light/dark
 * theme, supporting Split / Unified diff views and `.mah` syntax
 * highlighting.
 */
import { BaseDiffOptions, FileDiff, parseDiffFromFile, setCustomExtension } from '@pierre/diffs';
import { DiffStyleMode, readDiffStyle, storeDiffStyle } from './diffStyle';

export { readDiffStyle, storeDiffStyle };
export type { DiffStyleMode };

let extensionsRegistered = false;
function ensureExtensions() {
  if (extensionsRegistered) return;
  extensionsRegistered = true;
  try {
    setCustomExtension('mah', 'html');
  } catch {
    // non-fatal if custom extension mapping isn't available
  }
}

const currentThemeType = (): 'light' | 'dark' =>
  typeof document !== 'undefined' && document.documentElement.getAttribute('data-mjml-theme') === 'light' ? 'light' : 'dark';

export interface MountDiffInput {
  path: string;
  before: string | null;
  after: string | null;
  binary?: boolean;
  diffStyle?: DiffStyleMode;
  /** More `FileDiff` options (wrap, inline diff type, no header…), over the defaults. */
  options?: Pick<BaseDiffOptions, 'overflow' | 'disableFileHeader' | 'lineDiffType' | 'expandUnchanged' | 'diffIndicators'> & { hunkSeparators?: 'simple' | 'metadata' | 'line-info' | 'line-info-basic' };
  /** Shown in place of the view when both sides are the same. */
  emptyText?: string;
}

export interface MountedDiffHandle {
  setDiffStyle: (style: DiffStyleMode) => void;
  cleanUp: () => void;
}

/**
 * Mount a `@pierre/diffs` `FileDiff` view inside `host`.
 * Handles binary files, unchanged files, live theme switches, and clean teardown.
 */
export function mountPierreDiff(host: HTMLElement, input: MountDiffInput): MountedDiffHandle {
  ensureExtensions();
  host.innerHTML = '';

  if (input.binary) {
    const note = document.createElement('p');
    note.className = 'mjws-diff-empty';
    note.textContent = `${input.path} is a binary file (preview unavailable as text diff).`;
    host.appendChild(note);
    return { setDiffStyle: () => {}, cleanUp: () => {} };
  }

  const oldText = input.before ?? '';
  const newText = input.after ?? '';
  if (oldText === newText && input.before != null && input.after != null) {
    const note = document.createElement('p');
    note.className = 'mjws-diff-empty';
    note.textContent = input.emptyText ?? `No text differences in ${input.path}.`;
    host.appendChild(note);
    return { setDiffStyle: () => {}, cleanUp: () => {} };
  }

  let diffStyle: DiffStyleMode = input.diffStyle ?? readDiffStyle();
  const fileDiff = parseDiffFromFile(
    { name: input.path, contents: oldText },
    { name: input.path, contents: newText },
  );

  const buildOptions = () => ({
    diffStyle,
    theme: { dark: 'everforest-dark', light: 'everforest-light' } as const,
    themeType: currentThemeType(),
    diffIndicators: 'bars' as const,
    hunkSeparators: 'line-info' as const,
    overflow: 'scroll' as const,
    ...input.options,
  });

  const view = new FileDiff(buildOptions());
  view.render({ containerWrapper: host, fileDiff });

  let observer: MutationObserver | null = null;
  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    observer = new MutationObserver(() => {
      try {
        view.setThemeType(currentThemeType());
      } catch {
        // best-effort
      }
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mjml-theme'] });
  }

  return {
    setDiffStyle: (next) => {
      if (next === diffStyle) return;
      diffStyle = next;
      storeDiffStyle(next);
      view.setOptions(buildOptions());
      view.rerender();
    },
    cleanUp: () => {
      observer?.disconnect();
      observer = null;
      try {
        view.cleanUp();
      } catch {
        // already cleaned up
      }
    },
  };
}
