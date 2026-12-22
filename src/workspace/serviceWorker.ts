/**
 * This browser's own copy of the app (tools/sw.js): later visits open from it,
 * offline too. Also says so when a part of the app can't be loaded, which
 * happens in a tab left open while the app was updated.
 */
import { toast } from './ui/kit';

/** Production builds only: the dev server has no sw.js, and must never serve old files. */
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  // After the app has opened: the first visit fills the copy (a few MB) in the background.
  const start = () =>
    setTimeout(() => {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch((err: unknown) => {
        console.warn('mahMail: no offline copy', err);
      });
    }, 2000);
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}

let told = false;

/** Vite's event for a part of the app that didn't load. The caller still gets the error. */
export function reportMissingParts() {
  window.addEventListener('vite:preloadError', () => {
    if (told) return;
    told = true;
    setTimeout(() => (told = false), 10000);
    toast('Part of mahMail didn’t load. If it was just updated, reload the page.', {
      kind: 'error',
      ms: 15000,
      action: 'Reload',
      onAction: () => location.reload(),
    });
  });
}
