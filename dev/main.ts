/**
 * App entry (see vite.config.mjs). Injects the
 * local GrapesJS fork's compiled CSS, exposes the fork as `window.grapesjs`,
 * and puts both plugins on `window` so index.html can use
 * `plugins: ['mahmail', 'mahmail-workspace']`.
 */
import './styles';
import grapesjs from 'grapesjs';
import plugin from '../src';
import workspace from '../src/workspace';
import { loadIconPack, readIconPack } from '../src/icons';
import { registerServiceWorker, reportMissingParts } from '../src/workspace/serviceWorker';

declare global {
  interface ImportMeta {
    /** Vite fills it in. */
    readonly env: { readonly PROD: boolean };
  }
}

(window as any).grapesjs = grapesjs;
// `plugins: ['<id>']` looks ids up on `window`.
(window as any).mahmail = plugin;
(window as any)['mahmail-workspace'] = workspace;
/** index.html starts the app after it: no flash of the default icons before the chosen ones. */
(window as any).mahmailReady = loadIconPack(readIconPack());

reportMissingParts();
if (import.meta.env.PROD) registerServiceWorker();
