/** Temporary attributes the compiler leaves for its later passes (`finish` takes them off). */
export const MARK = {
  box: 'data-mah-box',
  btn: 'data-mah-btn',
  /** `<btn outlook-width>`: how wide Word draws the shape of a button whose label comes from data. */
  wordWidth: 'data-mah-word-width',
  /** A table the compiler makes (row, grid, menu…) whose margins, if any, become padding on a cell around it (post.ts). */
  spacedRow: 'data-mah-spaced-row',
  /** A `<box max-width>` that sits outside the content column (value: px, or `full` for `full-bleed`). */
  wide: 'data-mah-wide',
  /** A `<row fluid>`: drawn fluid-hybrid once its columns' widths are known (post.ts). */
  fluid: 'data-mah-fluid',
  /** The `<tr>` of a row whose columns share its width (`columns.ts`). */
  cols: 'data-mah-cols',
  /** A column with a gap before it: how much, on which side and on which screens (JSON of `ColGap`). */
  colGap: 'data-mah-col-gap',
  /** Hidden on desktop (`hide-on="desktop"`): Outlook never sees it, so no VML for it either. */
  hidden: 'data-mah-hidden',
  /** An Outlook-only table around content (the ghost table), for the text-style pass. */
  ghost: 'data-mah-ghost',
  /** A block a `<box gap>` placed: its margins are the compiler's. */
  gap: 'data-mah-gap',
  /** Where the element is written in the document (offset), for problems found after compiling. */
  at: 'data-mah-at',
};
