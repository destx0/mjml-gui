/**
 * Stands where a page will be until it has loaded. At once: what is behind
 * never shows through. Its header and outline are only made when the page
 * isn't here by the next frame.
 */
import type { WarmId } from '../core/warm';
import { type Mounted, mountComponent } from './kit/mount';
import PageCover from './kit/PageCover.svelte';

export interface Cover {
  el: HTMLElement;
  remove: () => void;
}

export function coverPage(kind: WarmId, opts: { label?: string; onClose?: () => void } = {}): Cover {
  const el = document.createElement('div');
  el.className = 'ui page-overlay mj-cover';
  el.setAttribute('aria-busy', 'true');
  document.body.append(el);
  let inside: Mounted | null = null;
  const frame = requestAnimationFrame(() => (inside = mountComponent(PageCover, { kind, ...opts }, el)));
  return {
    el,
    remove: () => {
      cancelAnimationFrame(frame);
      inside?.destroy();
      el.remove();
    },
  };
}
