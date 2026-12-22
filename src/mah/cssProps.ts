/**
 * The CSS properties an email can use, with their usual values: the code
 * view completes them, and the Design panel's search edits the ones without
 * a field of their own. What a client doesn't support is the compatibility
 * checks' to say.
 */
export interface CssProp {
  /** Usual keywords or examples. */
  values?: string[];
  /** Takes a colour. */
  color?: boolean;
  /** Other words people look for. */
  words?: string;
}

const LINE = ['1px solid #dddddd', '2px solid #000000', '0', 'none'];
const SIZE = ['auto', '100%'];
const SPACE = ['0', '8px', '16px', '24px'];

export const CSS_PROPS: Record<string, CssProp> = {
  background: { color: true, words: 'fill' },
  'background-color': { color: true, words: 'fill' },
  'background-image': { values: ['url(cid:)', 'none'], words: 'picture photo' },
  'background-position': { values: ['center', 'top', 'bottom', 'left', 'right', 'center top'] },
  'background-repeat': { values: ['no-repeat', 'repeat', 'repeat-x', 'repeat-y'], words: 'tile' },
  'background-size': { values: ['cover', 'contain', 'auto', '100% 100%'], words: 'fit' },
  border: { values: LINE, words: 'outline stroke' },
  'border-bottom': { values: LINE },
  'border-collapse': { values: ['collapse', 'separate'] },
  'border-color': { color: true },
  'border-left': { values: LINE },
  'border-radius': { values: ['0', '4px', '8px', '999px'], words: 'rounded corners' },
  'border-right': { values: LINE },
  'border-spacing': { values: ['0'] },
  'border-style': { values: ['solid', 'dashed', 'dotted', 'double', 'none'] },
  'border-top': { values: LINE },
  'border-width': { values: ['1px', '2px', '0'] },
  'box-shadow': { values: ['none', '0 2px 8px rgba(0,0,0,.15)'], words: 'shadow elevation' },
  'box-sizing': { values: ['border-box', 'content-box'] },
  color: { color: true, words: 'text font' },
  direction: { values: ['ltr', 'rtl'] },
  display: { values: ['block', 'inline-block', 'inline', 'none', 'table', 'table-cell'], words: 'hide show' },
  'font-family': { values: ['Arial, Helvetica, sans-serif', 'Georgia, serif', 'Verdana, sans-serif'], words: 'typeface' },
  'font-size': { values: ['14px', '16px', '18px', '24px', '32px'], words: 'text' },
  'font-style': { values: ['italic', 'normal'], words: 'oblique' },
  'font-variant': { values: ['small-caps', 'normal'] },
  'font-weight': { values: ['400', '700', 'bold', 'normal'], words: 'bold thin' },
  height: { values: SIZE },
  'letter-spacing': { values: ['0', '0.5px', '1px'], words: 'tracking kerning' },
  'line-height': { values: ['1.2', '1.5', '24px'], words: 'leading' },
  'list-style-position': { values: ['outside', 'inside'] },
  'list-style-type': { values: ['disc', 'circle', 'square', 'decimal', 'lower-alpha', 'none'], words: 'bullet' },
  margin: { values: [...SPACE, '0 auto'], words: 'outer spacing gap' },
  'margin-bottom': { values: SPACE, words: 'space after below' },
  'margin-left': { values: [...SPACE, 'auto'] },
  'margin-right': { values: [...SPACE, 'auto'] },
  'margin-top': { values: SPACE, words: 'space before above' },
  'max-height': { values: ['none'] },
  'max-width': { values: ['100%', '600px'] },
  'min-height': { values: ['0'] },
  'min-width': { values: ['0'] },
  'mso-hide': { values: ['all'], words: 'outlook' },
  'mso-line-height-rule': { values: ['exactly', 'at-least'], words: 'outlook' },
  'mso-padding-alt': { values: SPACE, words: 'outlook' },
  'mso-table-lspace': { values: ['0pt'], words: 'outlook' },
  'mso-table-rspace': { values: ['0pt'], words: 'outlook' },
  'object-fit': { values: ['cover', 'contain', 'fill'], words: 'image' },
  opacity: { values: ['1', '0.5', '0'], words: 'transparent' },
  outline: { values: ['none', '0'] },
  overflow: { values: ['hidden', 'visible', 'auto'] },
  padding: { values: SPACE, words: 'inner spacing' },
  'padding-bottom': { values: SPACE },
  'padding-left': { values: SPACE },
  'padding-right': { values: SPACE },
  'padding-top': { values: SPACE },
  'table-layout': { values: ['fixed', 'auto'] },
  'text-align': { values: ['left', 'center', 'right', 'justify'] },
  'text-decoration': { values: ['none', 'underline', 'line-through'], words: 'strikethrough underline' },
  'text-indent': { values: ['0', '16px'] },
  'text-overflow': { values: ['ellipsis', 'clip'] },
  'text-shadow': { values: ['none', '0 1px 2px rgba(0,0,0,.3)'] },
  'text-transform': { values: ['uppercase', 'capitalize', 'lowercase', 'none'], words: 'case caps' },
  'vertical-align': { values: ['top', 'middle', 'bottom', 'baseline'] },
  visibility: { values: ['visible', 'hidden'] },
  'white-space': { values: ['nowrap', 'normal', 'pre-line'], words: 'wrap' },
  width: { values: SIZE },
  'word-break': { values: ['normal', 'break-word', 'break-all'] },
  'word-spacing': { values: ['0', '2px'] },
};
