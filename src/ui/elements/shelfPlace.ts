/** Where the wide shelf of Elements opens: on the canvas, beside the dock its panel is in. */
export interface ShelfPlace {
  left: number;
  /** From the window's top and bottom. */
  top: number;
  bottom: number;
  width: number;
  /** The way to it from the panel: -1 left, 1 right, 0 up. */
  way: -1 | 0 | 1;
}

/** `under`: the dock is at the bottom, and the shelf stands on it. */
export function shelfPlace(dock: { left: number; right: number; top: number; bottom: number }, win: { width: number; height: number }, under = false): ShelfPlace {
  if (under) {
    const width = Math.min(420, win.width - 16);
    return { left: Math.max(8, Math.min(dock.left, win.width - width - 8)), top: Math.max(8, dock.top - 420), bottom: win.height - dock.top, width, way: 0 };
  }
  const toRight = dock.left < win.width - dock.right;
  const room = toRight ? win.width - dock.right : dock.left;
  const width = Math.min(420, Math.max(240, room - 16));
  return { left: toRight ? dock.right : dock.left - width, top: dock.top, bottom: win.height - dock.bottom, width, way: toRight ? 1 : -1 };
}
