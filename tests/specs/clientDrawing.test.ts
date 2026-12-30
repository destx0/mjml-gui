/** The full-screen inbox: drawn once for each inbox picked, not over and over. */
import type { Editor } from 'grapesjs';
import { flushSync } from 'svelte';
import { variantById } from '../../src/clientPreview/clients';
import { Drawing } from '../../src/clientPreview/drawing.svelte';
import One from '../../src/clientPreview/view/One.svelte';
import { mountComponent } from '../../src/ui/kit/mount';

test('one inbox is drawn once when it opens, and once for another', async () => {
  // Drawn over and over, the test would hang: the view goes, and the count fails it.
  const html = vi.fn(async (): Promise<string> => {
    if (html.mock.calls.length > 5) stop();
    return '';
  });
  let stop = () => undefined as void;
  const drawing = new Drawing({} as Editor, variantById('gmail')!, html);
  const view = mountComponent(One, { editor: {} as Editor, drawing });
  stop = view.destroy;
  const settled = () => vi.waitFor(() => expect([drawing.busy, drawing.status]).toEqual([false, 'error']), { timeout: 5000 });
  const quiet = () => new Promise((r) => setTimeout(r, 50));
  await settled();
  await quiet();
  expect(html).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[data-side] [data-status]')!.textContent).toContain('draw');

  document.querySelector<HTMLElement>('[data-id="gmail-app"]')!.click();
  flushSync();
  expect(drawing.variant.id).toBe('gmail-app');
  await settled();
  await quiet();
  expect(html).toHaveBeenCalledTimes(2);
  stop();
  drawing.destroy();
});
