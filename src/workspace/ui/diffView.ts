/**
 * Vanilla `@pierre/diffs` wrapper synced to mahMail's Everforest light/dark
 * theme, supporting Split / Unified diff views and `.mah` syntax
 * highlighting.
 */
import { BaseDiffOptions, File as PierreFile, FileDiff, parseDiffFromFile, setCustomExtension } from '@pierre/diffs';
import { getOrCreateWorkerPoolSingleton } from '@pierre/diffs/worker';
import type { WorkerPoolManager } from '@pierre/diffs/worker';
import { DiffStyleMode, readDiffStyle, storeDiffStyle } from './diffStyle';

export { readDiffStyle, storeDiffStyle };
export type { DiffStyleMode };

const canUseWorkerPool = () =>
  typeof Worker === 'function' &&
  typeof navigator !== 'undefined' &&
  !/happy-dom|jsdom/i.test(navigator.userAgent || '');

let workerPoolInitFailed = false;
function getDiffWorkerPool(): WorkerPoolManager | undefined {
  if (workerPoolInitFailed || !canUseWorkerPool()) return undefined;
  try {
    return getOrCreateWorkerPoolSingleton({
      poolOptions: {
        poolSize: 2,
        workerFactory: () =>
          new Worker(new URL('@pierre/diffs/worker/worker.js', import.meta.url), {
            type: 'module',
          }),
      },
      highlighterOptions: {
        langs: ['html', 'css'],
        theme: { dark: 'everforest-dark', light: 'everforest-light' },
      },
    });
  } catch {
    workerPoolInitFailed = true;
    return undefined;
  }
}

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

  const view = new FileDiff(buildOptions(), getDiffWorkerPool());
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

export interface MountEditorInput {
  path: string;
  contents: string;
  /** Every change, with the whole text. */
  onChange: (text: string) => void;
  /** Keeps the draft's undo history across remounts of the same file. */
  editKey?: string;
}

export interface MountedEditorHandle {
  focus: () => void;
  cleanUp: () => void;
  /** Settles once the editor is attached (or failed to load). */
  ready: Promise<boolean>;
}

/**
 * An editable `@pierre/diffs` file in `host`, themed like the diff views.
 * The editor (`@pierre/diffs/edit`) loads on first use.
 */
export function mountPierreEditor(host: HTMLElement, input: MountEditorInput): MountedEditorHandle {
  ensureExtensions();
  host.innerHTML = '';
  let closed = false;
  let view: PierreFile | null = null;
  let editor: { focus: () => void; cleanUp: (reason?: 'discard' | 'recycle' | 'complete') => void } | null = null;
  let finish: (() => void) | undefined;
  let observer: MutationObserver | null = null;

  const ready = import('@pierre/diffs/edit')
    .then(({ Editor }) => {
      if (closed) return false;
      view = new PierreFile({
        theme: { dark: 'everforest-dark', light: 'everforest-light' },
        themeType: currentThemeType(),
        overflow: 'wrap',
        disableFileHeader: true,
        onEditChange: (event) => input.onChange(event.file.contents),
        // The page keeps the text (onChange): nothing to put back.
        onEditComplete: () => 'accept',
      });
      view.render({ containerWrapper: host, file: { name: input.path, contents: input.contents } });
      const ed = new Editor('file', {}, input.editKey);
      finish = ed.edit(view);
      editor = ed;
      if (typeof MutationObserver !== 'undefined') {
        observer = new MutationObserver(() => {
          try {
            view?.setThemeType(currentThemeType());
          } catch {
            // best-effort
          }
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mjml-theme'] });
      }
      return true;
    })
    .catch(() => false);

  return {
    ready,
    focus: () => editor?.focus(),
    cleanUp: () => {
      closed = true;
      observer?.disconnect();
      observer = null;
      try {
        finish?.();
      } catch {
        // already detached
      }
      try {
        editor?.cleanUp('discard');
      } catch {
        // already cleaned up
      }
      try {
        view?.cleanUp();
      } catch {
        // already cleaned up
      }
    },
  };
}
