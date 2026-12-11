/**
 * The editor's responsive meta (mode, breakpoints, per-element overrides)
 * from the email's `<mj-style>`: `/* grapesjs-mjml:responsive {…} *\/`.
 */
export function readResponsiveMeta(globalData) {
  const styles = Array.isArray(globalData?.style) ? globalData.style : []
  for (const entry of styles) {
    const css = typeof entry === 'function' ? '' : String(entry ?? '')
    const meta = /grapesjs-mjml:responsive\s+(\{[\s\S]*?\})\s*\*\//.exec(css)
    if (!meta) continue
    try {
      return JSON.parse(meta[1]) || null
    } catch {
      // malformed meta
    }
  }
  return null
}

/** Overrides of an element's `mjr-` class token, per tier ({} when none). */
export function overridesOf(globalData, cssClass) {
  const token = String(cssClass || '').split(/\s+/).find((c) => /^mjr-[\w-]+$/.test(c))
  if (!token) return {}
  const meta = readResponsiveMeta(globalData)
  return (meta && meta.overrides && meta.overrides[token]) || {}
}
