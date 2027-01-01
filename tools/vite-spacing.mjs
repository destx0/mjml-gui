/** What Settings → Appearance → Spacing needs from the build (src/ui/spacing). */
import { scaleValue } from '../src/ui/spacing/scale.ts';

/** PostCSS: Tailwind's utilities and the Svelte components' own rules follow the setting; Monaco's stay as they are. */
export const spacingCss = () => ({
  postcssPlugin: 'mahmail-spacing',
  OnceExit(root, { result }) {
    if ((result.opts.from || '').includes('/node_modules/')) return;
    root.walkDecls((d) => {
      const value = scaleValue(d.prop, d.value);
      if (value !== d.value) d.value = value;
    });
  },
});
