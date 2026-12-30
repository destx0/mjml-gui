/** The window that dresses the app: a Look, an icon pack and a colour palette, each tried on by pointing at it. */
import { dialog } from '../../workspace/ui/kit';
import { mountComponent } from '../kit/mount';

let closeOpen: (() => void) | null = null;

/** Resolves with the palette that was applied; null when it is as before. */
export async function openThemePicker(): Promise<string | null> {
  const { default: ThemePicker } = await import('./ThemePicker.svelte');
  closeOpen?.();
  const host = document.createElement('div');
  host.className = 'ui flex min-h-0 flex-1 flex-col';
  let close: (value: string) => void = () => {};
  const view = mountComponent(ThemePicker, { onpick: () => close('apply') }, host);
  const done = await dialog({
    title: 'Appearance',
    tall: true,
    body: host,
    buttons: [
      { label: 'Cancel', value: '' },
      { label: 'Apply', value: 'apply', primary: true },
    ],
    onOpen: (_, end) => {
      close = end;
      closeOpen = () => end('');
    },
  });
  closeOpen = null;
  const applied = view.exports.finish(!!done) as string | null;
  view.destroy();
  return applied;
}
