/** A sum typed in the palette: its result as the first row, Enter copies it. */
import type { PaletteItem } from '../core/palette';
import { sum, sumText } from '../core/math';
import { toast } from '../workspace/ui/kit';

/** What isn't a sum on its own: a date, a version, a phone number, a path. */
const NAME = /^\d+(?:-\d+)+$|^\d+(?:\/\d+){2,}$/;

/** Typed as a sum, finished or not: nothing to search for again. */
export function isSum(typed: string): boolean {
  const text = typed.replace(/^\s*>?\s*/, '');
  return text.startsWith('=') || !!calculate(text)?.certain;
}

/** `certain`: it can't be the name of a file, so it goes on top. */
export function calculate(typed: string): { item: PaletteItem; certain: boolean } | null {
  const text = typed.trim();
  const asked = text.startsWith('=') || text.endsWith('=');
  const what = text.replace(/^=\s*/, '').replace(/\s*=$/, '');
  if (!/\d/.test(what) || what.length > 80) return null;
  const v = sum(what);
  if (!v) return null;
  const result = sumText(v);
  return {
    certain: asked || !NAME.test(what),
    item: {
      id: 'calculate',
      title: `= ${result}`,
      detail: what,
      icon: 'copy',
      value: 'Enter copies it',
      run: () => void navigator.clipboard?.writeText(result).then(() => toast(`Copied ${result}`, { kind: 'done' }), () => toast('The clipboard isn’t available', { kind: 'error' })),
    },
  };
}
