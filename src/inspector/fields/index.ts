/**
 * Compact controls for the Design panel. Every control is bound to element
 * values through a `Binding` and can `update()` itself in place (values change
 * from the canvas, undo, the code dock…) without losing focus.
 */
export { CLS, type Field, escapeHtml, h, resetValue } from './base';
export { type Option, type Segment, segmentedField, selectField, textField, toggleField } from './basic';
export { borderField, sidedBorderField } from './border';
export { type BoxFieldOptions, boxField, radiusField } from './box';
export { colorField, openBrandColors, toHexColor } from './color';
export { fontField } from './font';
export { type NumberFieldOptions, numberField } from './number';
export { DRAG_HINT } from './scrub';
export { BORDER_SIDES, boxShorthand, isNumberValue, normalizeInput, parseBorder, parseBoxValue, parseRadius, radiusShorthand, splitUnit } from './values';
