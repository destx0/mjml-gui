/**
 * Lightweight browser-safe HTML/CSS minifier for MJML's `minify: true` option.
 * Preserves Outlook conditional comments (`<!--[if ...]-->` / `<!--<![endif]-->`),
 * `<pre>` / `<textarea>` whitespace, and template tokens.
 */

function minifyCssText(css) {
  let out = ''
  let quote = ''
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i]
    if (quote) {
      out += ch
      if (ch === quote && css[i - 1] !== '\\') quote = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      out += ch
      continue
    }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      i = end >= 0 ? end + 1 : css.length
      continue
    }
    out += ch
  }
  return out
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>~+])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim()
}

export default async function minifyHtml(html, options = {}) {
  const {
    collapseWhitespace = true,
    minifyCSS = true,
    removeComments = true,
  } = options

  const preserved = []
  const stash = (chunk) => {
    const token = `__MJML_MIN_KEEP_${preserved.length}__`
    preserved.push(chunk)
    return token
  }

  let out = String(html)

  // Preserve <pre>, <textarea>, and <script> verbatim.
  out = out.replace(/<(pre|textarea|script)\b[\s\S]*?<\/\1\s*>/gi, (m) => stash(m))

  // Preserve Outlook conditional comments (`<!--[if ...]-->`, `<!--<![endif]-->`, `<![endif]-->`).
  out = out.replace(/<!--\[if[\s\S]*?-->|<!--<!\[endif\]-->|<!\[endif\]-->/gi, (m) => stash(m))

  // Strip regular HTML comments when requested.
  if (removeComments) {
    out = out.replace(/<!--[\s\S]*?-->/g, '')
  } else {
    out = out.replace(/<!--[\s\S]*?-->/g, (m) => stash(m))
  }

  // Minify <style> blocks when enabled (and stash them from HTML whitespace collapsing).
  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi, (_m, open, body, close) => {
    const inner = minifyCSS !== false ? minifyCssText(body) : body
    return stash(`${open}${inner}${close}`)
  })

  // Minify inline style="..." attributes when enabled.
  if (minifyCSS !== false) {
    out = out.replace(/\bstyle="([^"]*)"/gi, (_m, css) => `style="${minifyCssText(css)}"`)
  }

  if (collapseWhitespace) {
    out = out
      .replace(/>\s+</g, '><')
      .replace(/\s{2,}/g, ' ')
      .replace(/^\s+|\s+$/g, '')
  }

  for (let i = preserved.length - 1; i >= 0; i -= 1) {
    out = out.replace(`__MJML_MIN_KEEP_${i}__`, () => preserved[i])
  }

  return out
}
