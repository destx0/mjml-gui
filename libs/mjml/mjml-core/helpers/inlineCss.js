import { parseDocument } from 'htmlparser2'
import render from 'dom-serializer'
import { selectAll } from 'css-select'

const PSEUDO_RE = /:(?:hover|active|focus|visited|link|before|after|first-line|first-letter|selection|placeholder|focus-within|focus-visible)\b/i

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

function parseRules(css) {
  const rules = []
  const src = stripComments(css)
  let i = 0
  let order = 0

  while (i < src.length) {
    while (i < src.length && /\s/.test(src[i])) i += 1
    if (i >= src.length) break

    if (src[i] === '@') {
      // Skip at-rules (@media, @keyframes, @font-face, @import, etc.)
      let depth = 0
      while (i < src.length) {
        const ch = src[i++]
        if (ch === '{') depth += 1
        else if (ch === '}') {
          depth -= 1
          if (depth <= 0) break
        } else if (ch === ';' && depth === 0) {
          break
        }
      }
      continue
    }

    const braceOpen = src.indexOf('{', i)
    if (braceOpen < 0) break
    const selectorText = src.slice(i, braceOpen).trim()
    const braceClose = src.indexOf('}', braceOpen + 1)
    if (braceClose < 0) break
    const body = src.slice(braceOpen + 1, braceClose).trim()
    i = braceClose + 1

    const decls = parseDecls(body)
    if (!decls.length || !selectorText) continue

    for (const rawSel of selectorText.split(',')) {
      const selector = rawSel.trim()
      if (!selector || PSEUDO_RE.test(selector)) continue
      rules.push({
        selector,
        decls,
        specificity: calcSpecificity(selector),
        order: order++,
      })
    }
  }

  return rules
}

function parseDecls(cssText) {
  const out = []
  let buf = ''
  let quote = ''
  let paren = 0

  const flush = () => {
    const part = buf.trim()
    buf = ''
    if (!part) return
    const colon = part.indexOf(':')
    if (colon <= 0) return
    const prop = part.slice(0, colon).trim().toLowerCase()
    let val = part.slice(colon + 1).trim()
    if (!prop || !val) return
    let important = false
    if (/!\s*important\s*$/i.test(val)) {
      important = true
      val = val.replace(/!\s*important\s*$/i, '').trim()
    }
    out.push({ prop, val, important })
  }

  for (let i = 0; i < cssText.length; i += 1) {
    const ch = cssText[i]
    if (quote) {
      buf += ch
      if (ch === quote && cssText[i - 1] !== '\\') quote = ''
    } else if (ch === '"' || ch === "'") {
      quote = ch
      buf += ch
    } else if (ch === '(') {
      paren += 1
      buf += ch
    } else if (ch === ')') {
      paren = Math.max(0, paren - 1)
      buf += ch
    } else if (ch === ';' && paren === 0) {
      flush()
    } else {
      buf += ch
    }
  }
  flush()
  return out
}

function calcSpecificity(selector) {
  let a = 0
  let b = 0
  let c = 0
  const cleaned = selector.replace(/\[[^\]]*\]/g, () => {
    b += 1
    return ''
  })
  const ids = cleaned.match(/#[a-zA-Z0-9_-]+/g)
  if (ids) a += ids.length
  const classes = cleaned.match(/\.[a-zA-Z0-9_-]+|:[a-zA-Z0-9_-]+/g)
  if (classes) b += classes.length
  const stripped = cleaned.replace(/[#.][a-zA-Z0-9_-]+|:[a-zA-Z0-9_-]+(\([^)]*\))?/g, ' ')
  const tags = stripped.match(/\b[a-zA-Z][a-zA-Z0-9_-]*\b/g)
  if (tags) c += tags.length
  return a * 10000 + b * 100 + c
}

function comparePriority(a, b) {
  if (a.important !== b.important) return a.important ? 1 : -1
  if (a.inline !== b.inline) return a.inline ? 1 : -1
  if (a.specificity !== b.specificity) return a.specificity - b.specificity
  return a.order - b.order
}

export default function inlineCss(html, extraCss, preserveTags = null) {
  const rules = parseRules(extraCss || '')
  if (!rules.length) return html

  const blocks = []
  let source = html
  if (preserveTags && typeof preserveTags === 'object') {
    for (const key of Object.keys(preserveTags)) {
      const { start, end } = preserveTags[key] || {}
      if (!start || !end) continue
      const re = new RegExp(`${start}([\\s\\S]*?)${end}`, 'g')
      source = source.replace(re, (match) => {
        const idx = blocks.length
        blocks.push(match)
        return `MJML_INLINE_BLOCK_${idx}_`
      })
    }
  }

  const doc = parseDocument(source, { decodeEntities: false })
  const elementRules = new Map()

  for (const rule of rules) {
    let matches
    try {
      matches = selectAll(rule.selector, doc)
    } catch {
      continue
    }
    for (const el of matches) {
      if (!el || el.type !== 'tag') continue
      let list = elementRules.get(el)
      if (!list) {
        list = []
        elementRules.set(el, list)
      }
      for (const decl of rule.decls) {
        list.push({
          ...decl,
          inline: false,
          specificity: rule.specificity,
          order: rule.order,
        })
      }
    }
  }

  for (const [el, matched] of elementRules.entries()) {
    const existing = parseDecls(el.attribs?.style || '').map((d, idx) => ({
      ...d,
      inline: true,
      specificity: 0,
      order: idx,
    }))
    const winners = new Map()
    for (const entry of [...matched, ...existing]) {
      const prev = winners.get(entry.prop)
      if (!prev || comparePriority(entry, prev) >= 0) {
        winners.set(entry.prop, entry)
      }
    }
    const serialized = Array.from(winners.values())
      .map((d) => `${d.prop}: ${d.val}${d.important ? ' !important' : ''};`)
      .join(' ')
    if (serialized) {
      el.attribs = el.attribs || {}
      el.attribs.style = serialized
    }
  }

  let out = render(doc, { decodeEntities: false })
  for (let idx = 0; idx < blocks.length; idx += 1) {
    out = out.replace(new RegExp(`MJML_INLINE_BLOCK_${idx}_(="")?`, 'g'), () => blocks[idx])
  }
  return out
}
