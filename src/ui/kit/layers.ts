/**
 * Is something floating over the page (a select's list, a popover, a menu, a
 * confirm)? Then Escape is that layer's to close, not the page's.
 */
const FLOATING = '.mjws-backdrop, .mjws-menu, [data-slot="select-content"], [data-slot="popover-content"]';

export const floatingLayerOpen = () => !!document.querySelector(FLOATING);
