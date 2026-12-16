/**
 * "Remove all files", for the Files heading of the Email checker and Minify.
 * A trash icon that asks once in place: the first click turns it into
 * "Remove all?", a second click within a few seconds removes every file.
 * No dialog: Esc, a click elsewhere or the timeout puts it back.
 */
import { uiIcon } from '../icons';

const ARM_MS = 3500;

export interface ClearAllButton {
  el: HTMLButtonElement;
  /** Shown only while there are files. */
  setCount: (n: number) => void;
}

export function clearAllButton(cls: string, onClear: () => void): ClearAllButton {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `${cls}-icon ${cls}-clear`;
  let timer = 0;
  let count = 0;
  const idle = () => {
    clearTimeout(timer);
    delete b.dataset.armed;
    b.innerHTML = uiIcon('trash');
    b.setAttribute('aria-label', 'Remove all files');
    b.title = count === 1 ? 'Remove the file from this list' : `Remove all ${count} files from this list`;
  };
  const arm = () => {
    b.dataset.armed = '';
    b.innerHTML = `${uiIcon('trash')}<span>Remove all?</span>`;
    b.setAttribute('aria-label', `Remove all ${count} files: click again to confirm`);
    b.title = 'Click again to remove every file from this list';
    clearTimeout(timer);
    timer = window.setTimeout(idle, ARM_MS);
  };
  b.addEventListener('click', () => {
    if (b.dataset.armed === undefined) return arm();
    idle();
    onClear();
  });
  b.addEventListener('blur', () => b.dataset.armed !== undefined && idle());
  b.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && b.dataset.armed !== undefined) {
      ev.preventDefault();
      ev.stopPropagation();
      idle();
    }
  });
  idle();
  return {
    el: b,
    setCount: (n) => {
      count = n;
      b.hidden = !n;
      b.dataset.armed === undefined || !n ? idle() : arm();
    },
  };
}

/** Its styles, under the page's class prefix. */
export const clearAllCss = (cls: string) => `
.${cls}-clear[hidden] { display: none; }
.${cls}-clear[data-armed] { width: auto; gap: 5px; padding: 0 8px; background: color-mix(in srgb, var(--mj-danger) 14%, transparent); color: var(--mj-danger); font-size: 11px; font-weight: 600; white-space: nowrap; }
.${cls}-clear[data-armed]:hover { background: color-mix(in srgb, var(--mj-danger) 22%, transparent); color: var(--mj-danger); }
.${cls}-clear[data-armed] svg { width: 13px; height: 13px; }
`;
