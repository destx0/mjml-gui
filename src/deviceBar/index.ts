/**
 * What the canvas shows, in the middle of the status bar:
 *
 *   [ phone | tablet | desktop ]  600 px ▾  100 % ▾  │  Inboxes  ☾
 *
 * The lit device always follows the canvas width, so a width that was typed,
 * picked or dragged with the canvas grips lights the device it falls into.
 */
import type { Editor } from 'grapesjs';
import type { RequiredPluginOptions } from '../types';
import { mountComponent } from '../ui/kit/mount';
import Lenses from './view/Lenses.svelte';
import Viewport from './view/Viewport.svelte';

export { WIDTH_PRESETS } from './presets';

/** The two slots of the status bar: the size of the canvas, and how it is seen (an inbox, dark). */
export interface DeviceBarHost {
  viewport: HTMLElement;
  lenses: HTMLElement;
}

export interface DeviceBar {
  destroy(): void;
}

const bars = new WeakMap<Editor, DeviceBar>();

/** Once an editor: asked again, it is the same one. */
export function mountDeviceBar(editor: Editor, opts: RequiredPluginOptions, host: DeviceBarHost): DeviceBar {
  const there = bars.get(editor);
  if (there) return there;
  const parts = [mountComponent(Viewport, { editor, resize: opts.canvasResize || {} }, host.viewport), mountComponent(Lenses, { editor }, host.lenses)];
  const bar: DeviceBar = {
    destroy() {
      parts.forEach((p) => p.destroy());
      bars.delete(editor);
    },
  };
  bars.set(editor, bar);
  editor.on('destroy', () => bar.destroy());
  return bar;
}
