/**
 * Dev-server entry (see webpack.config.js). Exposes the local GrapesJS
 * fork as `window.grapesjs` and registers the plugins under their ids, so
 * index.html can use `plugins: ['grapesjs-mjml', 'grapesjs-mjml-workspace']`.
 */
import grapesjs from 'grapesjs';
import plugin from '../src';
import workspace from '../src/workspace';

(window as any).grapesjs = grapesjs;
grapesjs.plugins.add('grapesjs-mjml', plugin);
grapesjs.plugins.add('grapesjs-mjml-workspace', workspace);
