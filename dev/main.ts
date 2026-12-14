/**
 * App entry (see webpack.config.js and tools/build-app.js). Injects the
 * local GrapesJS fork's compiled CSS, exposes the fork as `window.grapesjs`,
 * and registers both plugins so index.html can use
 * `plugins: ['mahmail', 'mahmail-workspace']`.
 */
import './styles';
import grapesjs from 'grapesjs';
import plugin from '../src';
import workspace from '../src/workspace';

(window as any).grapesjs = grapesjs;
grapesjs.plugins.add('mahmail', plugin);
grapesjs.plugins.add('mahmail-workspace', workspace);
