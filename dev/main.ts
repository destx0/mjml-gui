/**
 * App entry (see vite.config.mjs): its pages, Projects and the address bar. The
 * email editor, with our GrapesJS fork, is a chunk of its own (`editor.ts`).
 */
import { startApp } from '../src/app/start';
import { findDaemon } from '../src/core/daemon';
import { loadIconPack, readIconPack } from '../src/icons';
import { settingsOnDisk } from '../src/settings/onDisk';
import { registerServiceWorker, reportMissingParts } from '../src/workspace/serviceWorker';

declare global {
  interface ImportMeta {
    /** Vite fills it in. */
    readonly env: { readonly PROD: boolean };
  }
}

reportMissingParts();
if (import.meta.env.PROD) registerServiceWorker();

// The server on this computer, if there is one: what opens first is in its folders, and the settings
// are the ones it keeps. Then the icons someone chose, when they aren't the default ones: no flash of those.
const ready = async () => {
  if (await findDaemon()) await settingsOnDisk();
  await loadIconPack(readIconPack());
};
void ready().then(() => {
  (window as any).editor = startApp({
    container: document.getElementById('gjs')!,
    loadEditor: () => import('./editor'),
    // The app's own fonts, served from fonts/ (see fonts/README.md).
    // Brand fonts belong to projects (their fonts.json), not here.
    webFonts: [
      {
        family: 'Mulish',
        fallback: 'Arial, Helvetica, sans-serif',
        faces: [
          { url: 'fonts/Mulish-400.woff2', weight: 400 },
          { url: 'fonts/Mulish-700.woff2', weight: 700 },
        ],
      },
    ],
  });
});
