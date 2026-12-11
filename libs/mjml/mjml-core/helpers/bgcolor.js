/**
 * ` bgcolor="…"` for Outlook (Word drops CSS backgrounds on some tables and
 * cells): only plain colors (hex or names), never `transparent` or `rgba()`.
 */
export default function bgcolorAttr(color) {
  const c = String(color ?? '').trim()
  if (!c || /^(none|transparent|inherit|initial|currentcolor)$/i.test(c)) return ''
  return /^#[0-9a-f]{3,8}$|^[a-z]+$/i.test(c) ? ` bgcolor="${c}"` : ''
}
