/**
 * What can lie over the canvas, or stand in for editing it: Preview, the
 * email with its test data, an email client's view. They overlap (a client's
 * view inside Preview), so the class is read from all of them each time one
 * opens or closes, never kept by each on its own.
 *
 * A class, not `html:has(…)`: with `:has()` on the root every change of the
 * page made the browser check the whole of it again.
 */
const COVERS = '.mjml-preview, .mjcp-stage, .mjtplp:not([hidden])';

/** On `<html>` while the canvas isn't what is being edited. */
export const CANVAS_COVERED = 'mah-canvas-covered';

export const canvasCovered = (): boolean => typeof document !== 'undefined' && !!document.querySelector(COVERS);

/** One of them opened or closed. */
export function syncCanvasCovered(): void {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle(CANVAS_COVERED, canvasCovered());
}
