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

/** `@pierre/trees` takes its row height only when a tree is made: this adds `setItemHeight`, for the trees already open. */
export function treeRowHeights() {
  const ANCHOR = '\tsetComposition(composition) {';
  return {
    name: 'mahmail:tree-row-heights',
    enforce: 'pre',
    transform(code, id) {
      if (!/@pierre\/trees\/dist\/render\/FileTree\.js/.test(id)) return null;
      if (!code.includes(ANCHOR) || !code.includes('#viewOptions') || !code.includes('#density')) throw new Error('@pierre/trees changed: see treeRowHeights (tools/vite-spacing.mjs)');
      const method = `\tsetItemHeight(itemHeight) {
		this.#density = { ...this.#density, itemHeight };
		this.#viewOptions = { ...this.#viewOptions, itemHeight };
		this.#fileTreeContainer?.style.setProperty("--trees-item-height", \`\${itemHeight}px\`);
		const mountedTree = this.#getMountedTreeElements();
		if (mountedTree != null) renderFileTreeRoot(mountedTree.wrapper, this.#getViewProps());
	}
`;
      return { code: code.replace(ANCHOR, method + ANCHOR), map: null };
    },
  };
}
