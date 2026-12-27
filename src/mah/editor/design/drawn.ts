/** Values as the canvas draws them, for fields with none set. */
import type { Component } from 'grapesjs';
import { readSpacing } from '../../../ui/canvasInspector';

/** Padding or margin as the canvas draws it. */
export const drawnSpacing = (cmp: Component, kind: 'padding' | 'margin') => {
  const el = cmp.getEl?.() as HTMLElement | undefined;
  if (!el?.isConnected) return undefined;
  const { top, right, bottom, left } = readSpacing(el, kind);
  return { top: `${top}px`, right: `${right}px`, bottom: `${bottom}px`, left: `${left}px` };
};
/** The size of its text on the canvas. */
export const drawnSize = (cmp: Component): string => {
  const el = cmp.getEl?.() as HTMLElement | undefined;
  return el?.isConnected ? el.ownerDocument.defaultView?.getComputedStyle(el).fontSize || '' : '';
};

/** Where a button without an `align` stands: at the left, unless the block around it says otherwise. */
export const placeOf = (cmp: Component): string => {
  const around = cmp.parent()?.getEl?.() as HTMLElement | undefined;
  const align = around?.isConnected ? around.ownerDocument.defaultView?.getComputedStyle(around).textAlign : '';
  return /^-(?:webkit|moz)-(center|right)$/.exec(align || '')?.[1] ?? 'left';
};
