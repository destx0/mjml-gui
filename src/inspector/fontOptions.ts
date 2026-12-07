/** Font and weight choices for the Design panel and the text style editor. */
import type { Editor } from 'grapesjs';
import { fontStack, getWebFonts } from '../webFonts';
import type { Option } from './fields';

export const WEB_FONTS: Option[] = [
  { value: 'Ubuntu, Helvetica, Arial, sans-serif', label: 'Ubuntu (MJML default)' },
  { value: 'Arial, Helvetica, sans-serif', label: 'Arial' },
  { value: 'Helvetica, Arial, sans-serif', label: 'Helvetica' },
  { value: 'Verdana, Geneva, sans-serif', label: 'Verdana' },
  { value: 'Tahoma, Geneva, sans-serif', label: 'Tahoma' },
  { value: "'Trebuchet MS', Helvetica, sans-serif", label: 'Trebuchet MS' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: "'Times New Roman', Times, serif", label: 'Times New Roman' },
  { value: "'Courier New', Courier, monospace", label: 'Courier New' },
];

/** Font picker options: the app's own web fonts first, then web-safe stacks. */
export const fontOptions = (editor: Editor): Option[] => [
  ...getWebFonts(editor).map((f) => ({ value: fontStack(f), label: f.label || f.family })),
  ...WEB_FONTS,
];

export const WEIGHTS: Option[] = [
  { value: '300', label: 'Light' },
  { value: 'normal', label: 'Regular' },
  { value: '500', label: 'Medium' },
  { value: '600', label: 'Semibold' },
  { value: 'bold', label: 'Bold' },
  { value: '800', label: 'Extra bold' },
];
