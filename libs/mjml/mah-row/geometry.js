/**
 * `<mah-row>` geometry shared by the export (`./index.js`, email tables) and
 * the editor canvas (`src/components/mahRowMjml.ts`, a flex track): class
 * names, settings with their defaults, how a column is sized (Fill / Hug /
 * Fixed) and how wide each column is. One source, so the canvas and the
 * email agree.
 */

export const MAHR = {
  root: 'mahr',
  layout: 'mahr-layout',
  col: 'mahr-col',
  hug: 'mahr-col--hug',
  gap: 'mahr-gap',
  stack: 'mahr-stack',
  grid2: 'mahr-grid2',
  row: 'mahr-r',
  gapRow: 'mahr-gr',
  /** Canvas: the flex track holding the columns. */
  track: 'mahr-track',
  /** Canvas: the row is stacked on the tier being edited. */
  tierStack: 'mahr-tier-stack',
}

export const ROW_DEFAULTS = {
  gap: '12px',
  'vertical-align': 'top',
  'mobile-layout': 'columns',
  layout: 'row',
  align: 'left',
  padding: '0px',
  'inner-padding': '0px',
}

export const toPx = (value, fallback = 0) => {
  const num = parseFloat(String(value ?? ''))
  return Number.isFinite(num) ? num : fallback
}

export const parseBox = (value) => {
  const parts = String(value ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => toPx(p))
  const [top = 0, right = top, bottom = top, left = right] = parts
  return { top, right, bottom, left }
}

/** A padding shorthand with its longhands applied (`padding`, `inner-padding`). */
export const paddingBox = (attrs = {}, fallback = '0px', prefix = 'padding') => {
  const box = parseBox(attrs[prefix] ?? fallback)
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const longhand = attrs[`${prefix}-${side}`]
    if (longhand !== undefined && longhand !== '') box[side] = toPx(longhand)
  }
  return box
}

const VALIGNS = ['top', 'middle', 'bottom']
const MOBILE_LAYOUTS = ['columns', 'stack', 'grid-2']

/** A row's settings, defaults filled in. */
export function rowSettings(attrs = {}) {
  const a = { ...ROW_DEFAULTS, ...attrs }
  return {
    gap: Math.max(0, Math.round(toPx(a.gap, 12))),
    valign: VALIGNS.includes(a['vertical-align']) ? a['vertical-align'] : 'top',
    mobileLayout: MOBILE_LAYOUTS.includes(a['mobile-layout']) ? a['mobile-layout'] : 'columns',
    padding: paddingBox(attrs, ROW_DEFAULTS.padding),
    innerPadding: paddingBox(attrs, ROW_DEFAULTS['inner-padding'], 'inner-padding'),
  }
}

/**
 * How a column is sized: an explicit `sizing` wins; otherwise `width="auto"`
 * hugs its content, any other width is fixed, no width fills.
 */
export function slotSizing(attrs = {}) {
  const s = String(attrs.sizing || '').toLowerCase()
  if (s === 'fill' || s === 'hug' || s === 'fixed') return s
  const w = String(attrs.width || '').trim().toLowerCase()
  if (w === 'auto' || w === 'hug') return 'hug'
  if (w) return 'fixed'
  return 'fill'
}

/**
 * Column widths for `available` px (the row less its gaps). `hugWidth(slot)`
 * measures a hugging column (the export estimates from its content).
 * Fill columns share what's left: as percentages when every other column is
 * a percentage too (fluid), in px otherwise.
 */
export function computeSlotWidths(slots, availableWidth, hugWidth = () => availableWidth) {
  const specs = slots.map((slot) => {
    const attrs = slot.attrs || {}
    return { slot, mode: slotSizing(attrs), rawWidth: String(attrs.width || '').trim(), pct: null, px: 0 }
  })

  let usedPct = 0
  let usedPx = 0
  const fillSpecs = []

  for (const sp of specs) {
    if (sp.mode === 'hug') {
      sp.px = Math.min(availableWidth, hugWidth(sp.slot))
      usedPx += sp.px
    } else if (sp.mode === 'fixed' && sp.rawWidth) {
      if (sp.rawWidth.endsWith('%')) {
        const pct = Math.max(1, Math.min(100, parseFloat(sp.rawWidth) || 0))
        sp.pct = pct
        sp.px = Math.round((availableWidth * pct) / 100)
        usedPct += pct
      } else {
        const px = Math.max(1, Math.round(toPx(sp.rawWidth, availableWidth / Math.max(slots.length, 1))))
        sp.px = px
        usedPx += px
      }
    } else {
      // Fixed without a width fills, like the canvas shows it.
      sp.mode = 'fill'
      fillSpecs.push(sp)
    }
  }

  const hasHugOrPx = specs.some((sp) => sp.mode === 'hug' || (sp.mode === 'fixed' && sp.pct === null))
  if (fillSpecs.length) {
    if (!hasHugOrPx) {
      const remainingPct = Math.max(1, 100 - usedPct)
      const eachPct = Math.round((remainingPct / fillSpecs.length) * 10000) / 10000
      for (const sp of fillSpecs) {
        sp.pct = eachPct
        sp.px = Math.max(24, Math.round((availableWidth * eachPct) / 100))
      }
    } else {
      const remPx = Math.max(40, availableWidth - usedPx - Math.round((availableWidth * usedPct) / 100))
      const eachPx = Math.max(24, Math.round(remPx / fillSpecs.length))
      for (const sp of fillSpecs) sp.px = eachPx
    }
  }

  return { specs, hasHugOrPx }
}

/**
 * The canvas flex style of one column: the same sizing as the export, as
 * flex (hug columns size to their real content there).
 */
export function slotFlexStyle(attrs = {}, siblingCount = 1, gap = 12) {
  const mode = slotSizing(attrs)
  if (mode === 'hug') return { flex: '0 0 auto', width: 'auto', minWidth: '0' }
  const raw = String(attrs.width || '').trim()
  if (mode === 'fixed' && raw) {
    if (raw.endsWith('%')) {
      const pct = Math.max(1, Math.min(100, parseFloat(raw) || 100 / Math.max(1, siblingCount)))
      const totalGap = Math.max(0, siblingCount - 1) * gap
      const basis = totalGap > 0 ? `calc((100% - ${totalGap}px) * ${(pct / 100).toFixed(6)})` : `${pct}%`
      return { flex: `0 0 ${basis}`, width: basis, minWidth: '0' }
    }
    return { flex: `0 0 ${raw}`, width: raw, minWidth: '0' }
  }
  return { flex: '1 1 0%', width: 'auto', minWidth: '0' }
}
