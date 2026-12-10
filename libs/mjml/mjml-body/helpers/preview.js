/**
 * The inbox preview text: hidden everywhere (Outlook too, `mso-hide`), then
 * padded with invisible `&nbsp;&zwnj;` pairs so the inbox doesn't fill the
 * rest of the preview line with the start of the email.
 */
export const PREVIEW_PADDING = '&nbsp;&zwnj;'.repeat(100)

export default function (content) {
  if (content === '') {
    return ''
  }

  return `
    <div style="display:none;font-size:1px;color:#ffffff;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all;">${content} ${PREVIEW_PADDING}</div>
  `
}
