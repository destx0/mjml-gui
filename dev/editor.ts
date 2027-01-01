/** The email editor's chunk: our GrapesJS fork with its stylesheet. */
import grapesjs from 'grapesjs';
import './styles';

// For the browser console and tools/ux.
(window as any).grapesjs = grapesjs;

export { openEditor } from '../src/app/editor';
