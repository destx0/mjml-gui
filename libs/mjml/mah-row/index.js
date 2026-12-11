import { BodyComponent, initComponent } from '../mjml-core'
import bgcolorAttr from '../mjml-core/helpers/bgcolor'

const MAHR = {
  root: 'mahr',
  layout: 'mahr-layout',
  col: 'mahr-col',
  hug: 'mahr-col--hug',
  gap: 'mahr-gap',
  stack: 'mahr-stack',
  grid2: 'mahr-grid2',
  row: 'mahr-r',
  gapRow: 'mahr-gr',
}

const IMAGE_DEFAULT_PADDING = '10px 25px'

const toPx = (value, fallback = 0) => {
  const num = parseFloat(String(value ?? ''))
  return Number.isFinite(num) ? num : fallback
}

const parseBox = (value) => {
  const parts = String(value ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => toPx(p))
  const [top = 0, right = top, bottom = top, left = right] = parts
  return { top, right, bottom, left }
}

const paddingBox = (attrs = {}, fallback = '0px', prefix = 'padding') => {
  const box = parseBox(attrs[prefix] ?? fallback)
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const longhand = attrs[`${prefix}-${side}`]
    if (longhand !== undefined && longhand !== '') box[side] = toPx(longhand)
  }
  return box
}

const boxCss = (box) => `${box.top}px ${box.right}px ${box.bottom}px ${box.left}px`
const esc = (value) => String(value).replace(/"/g, '&quot;').replace(/[<>]/g, '')

const table = (extra = '', inner = '') =>
  `<table role="presentation" border="0" cellpadding="0" cellspacing="0"${extra}><tbody>${inner}</tbody></table>`

/**
 * Keep images in a hug column from collapsing to 0px in Chrome / Apple Mail
 * (same technique as mj-icon-card).
 */
const fitHugRows = (rows) =>
  rows.replace(/(<td\b[^>]*\bstyle=")(width:[\d.]+px;)/g, '$1$2display:block;')

/** The editor's responsive meta (mode, breakpoints, per-element overrides), from the email's `<mj-style>`. */
const readMeta = (globalData) => {
  const styles = Array.isArray(globalData?.style) ? globalData.style : []
  for (const entry of styles) {
    const css = typeof entry === 'function' ? '' : String(entry ?? '')
    const meta = /grapesjs-mjml:responsive\s+(\{[\s\S]*?\})\s*\*\//.exec(css)
    if (!meta) continue
    try {
      const raw = JSON.parse(meta[1]) || {}
      const mode = raw.mode === 'desktop-first' ? 'desktop-first' : 'mobile-first'
      const fallback = mode === 'desktop-first' ? { tablet: 768, desktop: 992 } : { tablet: 480, desktop: 768 }
      const tablet = toPx(raw.breakpoints?.tablet, fallback.tablet) || fallback.tablet
      const desktop = toPx(raw.breakpoints?.desktop, fallback.desktop) || fallback.desktop
      return { mode, breakpoints: { tablet, desktop }, overrides: raw.overrides || {} }
    } catch {
      // malformed meta
    }
  }
  return null
}

/** Media query of an override tier (same as the editor's `mediaQueryFor`). */
const tierMedia = (tier, meta) => {
  const { tablet, desktop } = meta.breakpoints
  if (meta.mode === 'desktop-first') return `only screen and (max-width:${(tier === 'mobile' ? tablet : desktop) - 1}px)`
  return `only screen and (min-width:${tier === 'desktop' ? desktop : tablet}px)`
}
const overrideTiers = (meta) => (meta.mode === 'desktop-first' ? ['tablet', 'mobile'] : ['tablet', 'desktop'])

const resolveMobileBreakpoint = (globalData, fallbackBreakpoint) => {
  const styles = Array.isArray(globalData?.style) ? globalData.style : []
  for (const entry of styles) {
    const css = typeof entry === 'function' ? entry(fallbackBreakpoint) : String(entry ?? '')
    const meta = /grapesjs-mjml:responsive\s+(\{[\s\S]*?\})\s*\*\//.exec(css)
    if (meta) {
      try {
        const tablet = toPx(JSON.parse(meta[1])?.breakpoints?.tablet)
        if (tablet > 0) return tablet
      } catch {
        // malformed meta — fall through
      }
    }
  }
  const bp = toPx(fallbackBreakpoint, 480)
  return bp > 0 ? bp : 480
}

const BASE_CSS = `@media screen { .${MAHR.root} .${MAHR.hug} { width: auto !important; } }`
const STACK_CSS = [
  `.${MAHR.stack} > tbody > tr > td.${MAHR.col} { display: block !important; width: 100% !important; min-width: 0 !important; max-width: 100% !important; box-sizing: border-box !important; }`,
  `.${MAHR.stack} > tbody > tr > td.${MAHR.gap} { display: block !important; width: 100% !important; min-width: 0 !important; padding: 0 !important; }`,
].join(' ')
const GRID2_CSS = [
  `.${MAHR.grid2} > tbody > tr { display: flex !important; flex-wrap: wrap !important; }`,
  `.${MAHR.grid2} > tbody > tr > td.${MAHR.col} { display: block !important; width: 50% !important; min-width: 0 !important; max-width: 50% !important; box-sizing: border-box !important; }`,
  `.${MAHR.grid2} > tbody > tr > td.${MAHR.gap} { display: none !important; }`,
].join(' ')

const estimateHugWidth = (children) => {
  if (!children || !children.length) return 60
  let maxW = 48
  for (const child of children) {
    const attrs = child.attributes || {}
    if (child.tagName === 'mj-image') {
      const pad = paddingBox(attrs, IMAGE_DEFAULT_PADDING)
      maxW = Math.max(maxW, Math.round(toPx(attrs.width, 48) + pad.left + pad.right))
    } else if (child.tagName === 'mj-button') {
      const pad = paddingBox(attrs, '10px 25px')
      const explicit = toPx(attrs.width, 0)
      const labelLen = String(child.content || '').replace(/<[^>]*>/g, '').trim().length
      const approx = explicit || Math.max(80, labelLen * 8 + 50)
      maxW = Math.max(maxW, Math.round(approx + pad.left + pad.right))
    } else if (attrs.width) {
      maxW = Math.max(maxW, Math.round(toPx(attrs.width, 80)))
    }
  }
  return maxW
}

/**
 * Compute per-slot sizing specs for a list of non-raw slots.
 * Each slot has `{ mode: 'fill' | 'hug' | 'fixed', widthAttr, px, pct }`.
 */
function computeSlotWidths(slots, availableWidth) {
  const specs = slots.map((slot) => {
    const attrs = slot.attrs || {}
    const rawSizing = String(attrs.sizing || '').toLowerCase()
    const rawWidth = String(attrs.width || '').trim()
    let mode = 'fill'
    if (rawSizing === 'hug' || rawWidth === 'auto' || rawWidth === 'hug') {
      mode = 'hug'
    } else if (rawSizing === 'fixed' || (rawWidth && rawSizing !== 'fill')) {
      mode = 'fixed'
    }
    return {
      slot,
      mode,
      rawWidth,
      pct: null,
      px: 0,
    }
  })

  let usedPct = 0
  let usedPx = 0
  const fillSpecs = []

  for (const sp of specs) {
    if (sp.mode === 'hug') {
      sp.px = Math.min(availableWidth, estimateHugWidth(sp.slot.children))
      usedPx += sp.px
    } else if (sp.mode === 'fixed') {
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
      for (const sp of fillSpecs) {
        sp.px = eachPx
      }
    }
  }

  return { specs, hasHugOrPx }
}

export default class MahRow extends BodyComponent {
  static componentName = 'mah-row'

  static allowedAttributes = {
    align: 'enum(left,center,right)',
    'background-color': 'color',
    border: 'string',
    'border-radius': 'string',
    'container-background-color': 'color',
    'css-class': 'string',
    gap: 'unit(px)',
    'inner-padding': 'unit(px,%){1,4}',
    'mobile-layout': 'enum(columns,stack,grid-2)',
    // Base layout: side by side, or stacked (Outlook too). Other tiers can
    // switch it (responsive overrides on the row's `mjr-` class).
    layout: 'enum(row,stack)',
    padding: 'unit(px,%){1,4}',
    'padding-top': 'unit(px,%)',
    'padding-right': 'unit(px,%)',
    'padding-bottom': 'unit(px,%)',
    'padding-left': 'unit(px,%)',
    'vertical-align': 'enum(top,middle,bottom)',
  }

  static defaultAttributes = {
    align: 'left',
    gap: '12px',
    'mobile-layout': 'columns',
    padding: '0px',
    'vertical-align': 'top',
  }

  headStyle = () => BASE_CSS

  /** The row's responsive class (`mjr-…`), when it has one. */
  tierToken() {
    return String(this.getAttribute('css-class') || '')
      .split(/\s+/)
      .find((c) => /^mjr-[\w-]+$/.test(c))
  }

  /**
   * Per-tier layout (`layout` overrides on the row's `mjr-` class): CSS that
   * stacks a side-by-side row, or lays a stacked one out side by side, with
   * this row's own column widths and gap.
   */
  addTierLayoutCss(baseLayout, cellWidths, gap, hasHugOrPx, cellTokens = []) {
    const token = this.tierToken()
    const meta = token && readMeta(this.context.globalData)
    if (!meta) return
    const own = meta.overrides[token] || {}
    const T = `table.${MAHR.layout}.${MAHR.root}-l-${token}`
    const L = `${T} > tbody`
    const cells = (fn) => cellWidths.map(fn).join(' ')
    const css = {
      // From side by side: cells become blocks.
      'row>stack': (g) =>
        `${T} { width: 100% !important; } ` +
        `${L} > tr > td.${MAHR.col} { display: block !important; width: 100% !important; min-width: 0 !important; max-width: 100% !important; box-sizing: border-box !important; } ` +
        `${L} > tr > td.${MAHR.gap} { display: block !important; width: 100% !important; min-width: 0 !important; height: ${g}px !important; line-height: ${g}px !important; padding: 0 !important; }`,
      // Back to side by side after a stacked tier.
      'row>row': (g) =>
        `${L} > tr > td.${MAHR.col} { display: table-cell !important; max-width: none !important; } ` +
        cells((c, i) => `${L} > tr > td.${MAHR.col}${i} { width: ${c.width} !important; }`) +
        ` ${L} > tr > td.${MAHR.gap} { display: table-cell !important; width: ${g}px !important; min-width: ${g}px !important; height: auto !important; }`,
      // From stacked rows: each row becomes a cell.
      'stack>row': (g) =>
        `${L} { display: table !important; width: 100% !important; table-layout: ${hasHugOrPx ? 'auto' : 'fixed'} !important; } ` +
        cells((c, i) => `${L} > tr.${MAHR.row}${i} { display: table-cell !important; width: ${c.width} !important; vertical-align: ${c.valign} !important; }`) +
        // The cell inside a row-turned-cell fills it (an anonymous table would shrink-wrap).
        ` ${L} > tr.${MAHR.row} > td.${MAHR.col} { display: block !important; width: 100% !important; box-sizing: border-box !important; }` +
        ` ${L} > tr.${MAHR.gapRow} { display: table-cell !important; width: ${g}px !important; } ${L} > tr.${MAHR.gapRow} > td { height: auto !important; }`,
      // Stacked again after a side-by-side tier.
      'stack>stack': (g) =>
        `${L} { display: table-row-group !important; } ${L} > tr.${MAHR.row}, ${L} > tr.${MAHR.gapRow} { display: table-row !important; width: auto !important; } ` +
        `${L} > tr.${MAHR.row} > td.${MAHR.col} { display: table-cell !important; } ` +
        `${L} > tr.${MAHR.gapRow} > td { height: ${g}px !important; line-height: ${g}px !important; }`,
    }
    /** Only the gap changes (same layout as the tier before). */
    const gapRules = (layout, g) => {
      if (layout === 'row')
        return baseLayout === 'row'
          ? `${L} > tr > td.${MAHR.gap} { width: ${g}px !important; min-width: ${g}px !important; }`
          : `${L} > tr.${MAHR.gapRow} { width: ${g}px !important; }`
      return baseLayout === 'row'
        ? `${L} > tr > td.${MAHR.gap} { height: ${g}px !important; line-height: ${g}px !important; }`
        : `${L} > tr.${MAHR.gapRow} > td { height: ${g}px !important; line-height: ${g}px !important; }`
    }
    /** A column's own width on a tier (side by side only). */
    const widthRules = (tier) =>
      cellTokens
        .map((cellToken, i) => {
          const w = cellToken && meta.overrides[cellToken] && meta.overrides[cellToken][tier] && meta.overrides[cellToken][tier].width
          if (!w) return ''
          return baseLayout === 'row'
            ? `${L} > tr > td.${MAHR.col}${i} { width: ${w} !important; }`
            : `${L} > tr.${MAHR.row}${i} { width: ${w} !important; }`
        })
        .filter(Boolean)
        .join(' ')
    const px = (v) => {
      const n = Math.round(parseFloat(v))
      return Number.isFinite(n) && n >= 0 ? n : null
    }
    let current = baseLayout
    let currentGap = gap
    overrideTiers(meta).forEach((tier) => {
      const o = own[tier] || {}
      const next = (o.layout === 'row' || o.layout === 'stack') && cellWidths.length >= 2 ? o.layout : current
      const g = o.gap !== undefined && px(o.gap) !== null ? px(o.gap) : currentGap
      const rules = []
      if (next !== current) rules.push(css[`${baseLayout}>${next}`](g))
      else if (g !== currentGap && cellWidths.length >= 2) rules.push(gapRules(next, g))
      if (next === 'row') rules.push(widthRules(tier))
      current = next
      currentGap = g
      const text = rules.map((r) => r.trim()).filter(Boolean).join(' ')
      if (text) this.context.addHeadStyle(`mah-row-layout-${token}-${tier}`, () => `@media ${tierMedia(tier, meta)} { ${text} }`)
    })
  }

  getStyles() {
    return {
      tdOutlook: {
        'vertical-align': this.getAttribute('vertical-align') || 'top',
        width: this.context.containerWidth,
      },
    }
  }

  renderChildList(children, containerWidth) {
    if (!children || !children.length) return ''
    const childContext = {
      ...this.context,
      containerWidth: `${Math.max(24, Math.round(containerWidth))}px`,
      inColumn: true,
    }
    const sibling = children.length
    const nonRawSiblings = children.filter((child) => {
      const Cmp = this.context.components[child.tagName]
      return !Cmp || !Cmp.isRawElement()
    }).length

    let output = ''
    children.forEach((child, index) => {
      const component = initComponent({
        name: child.tagName,
        initialDatas: {
          ...child,
          context: childContext,
          props: {
            first: index === 0,
            index,
            last: index + 1 === sibling,
            sibling,
            nonRawSiblings,
          },
        },
      })
      if (component === null) return
      if (component.constructor.isRawElement()) {
        output += component.render()
      } else {
        output += `<tr><td${component.htmlAttributes({
          align: component.getAttribute('align'),
          class: component.getAttribute('css-class'),
          style: {
            background: component.getAttribute('container-background-color'),
            'font-size': '0px',
            padding: component.getAttribute('padding'),
            'padding-top': component.getAttribute('padding-top'),
            'padding-right': component.getAttribute('padding-right'),
            'padding-bottom': component.getAttribute('padding-bottom'),
            'padding-left': component.getAttribute('padding-left'),
            'word-break': 'break-word',
          },
        })}>${component.render()}</td></tr>`
      }
    })
    return output
  }

  render() {
    const gap = Math.max(0, Math.round(toPx(this.getAttribute('gap'), 12)))
    const valign = this.getAttribute('vertical-align') || 'top'
    const mobileLayout = this.getAttribute('mobile-layout') || 'columns'
    const pad = paddingBox(this.attributes, MahRow.defaultAttributes.padding)
    const innerPad = paddingBox(this.attributes, '0px', 'inner-padding')

    const { children = [] } = this.props
    const slots = []
    // Raw children (template directives like `#if(…)` / `#end`) stay in
    // place between the cells: `before[i]` prints before slot i, `after`
    // after the last one.
    const before = []
    let pendingRaw = []
    const rawHtml = (child) => {
      const component = initComponent({
        name: child.tagName,
        initialDatas: { ...child, context: this.context, props: {} },
      })
      return component ? component.render() : ''
    }
    for (const child of children) {
      const Cmp = this.context.components[child.tagName]
      if (Cmp && Cmp.isRawElement()) {
        pendingRaw.push(rawHtml(child))
        continue
      }
      before.push(pendingRaw.join(''))
      pendingRaw = []
      if (child.tagName === 'mj-column') {
        slots.push({
          attrs: child.attributes || {},
          children: child.children || [],
        })
      } else {
        slots.push({
          attrs: {},
          children: [child],
        })
      }
    }

    const outer = toPx(this.context.containerWidth, 600)
    const totalGap = slots.length > 1 ? gap * (slots.length - 1) : 0
    const available = Math.max(
      40,
      Math.round(outer - pad.left - pad.right - innerPad.left - innerPad.right - totalGap),
    )

    const { specs, hasHugOrPx } = computeSlotWidths(slots, available)

    if (mobileLayout === 'stack' && slots.length > 1) {
      const globalData = this.context.globalData
      this.context.addHeadStyle('mah-row-stack-base', (breakpoint) => {
        const bp = resolveMobileBreakpoint(globalData, breakpoint)
        return `@media only screen and (max-width:${bp - 1}px) { ${STACK_CSS} }`
      })
      if (gap > 0) {
        this.context.addHeadStyle(`mah-row-stack-g${gap}`, (breakpoint) => {
          const bp = resolveMobileBreakpoint(globalData, breakpoint)
          return `@media only screen and (max-width:${bp - 1}px) { .${MAHR.stack}.${MAHR.root}-g${gap} > tbody > tr > td.${MAHR.gap} { height: ${gap}px !important; line-height: ${gap}px !important; } }`
        })
      }
    } else if (mobileLayout === 'grid-2' && slots.length > 2) {
      const globalData = this.context.globalData
      this.context.addHeadStyle('mah-row-grid2-base', (breakpoint) => {
        const bp = resolveMobileBreakpoint(globalData, breakpoint)
        return `@media only screen and (max-width:${bp - 1}px) { ${GRID2_CSS} }`
      })
    }

    const fillCount = specs.filter((sp) => sp.mode === 'fill').length
    const baseLayout = this.getAttribute('layout') === 'stack' && slots.length > 1 ? 'stack' : 'row'
    const cellWidths = []
    const cellsHtml = specs
      .map((sp, i) => {
        const colAttrs = sp.slot.attrs || {}
        const colPad = paddingBox(colAttrs, '0px')
        const cellInnerWidth = Math.max(20, sp.px - colPad.left - colPad.right)
        let rows = this.renderChildList(sp.slot.children, cellInnerWidth)
        if (sp.mode === 'hug') rows = fitHugRows(rows)

        const cellValign = colAttrs['vertical-align'] || valign
        const cellBoxStyle = [
          `vertical-align:${esc(cellValign)}`,
          colAttrs['background-color'] && `background-color:${esc(colAttrs['background-color'])}`,
          colAttrs.border && `border:${esc(colAttrs.border)}`,
          colAttrs['border-radius'] && `border-radius:${esc(colAttrs['border-radius'])}`,
          colAttrs['border-radius'] && 'overflow:hidden',
          (colPad.top || colPad.right || colPad.bottom || colPad.left) && `padding:${boxCss(colPad)}`,
          'word-break:break-word',
        ]
          .filter(Boolean)

        let tdWidthAttr = ''
        const clsList = [MAHR.col, `${MAHR.col}${i}`]
        if (colAttrs['css-class']) clsList.push(esc(colAttrs['css-class']))

        if (sp.mode === 'hug') {
          clsList.push(MAHR.hug)
          tdWidthAttr = ` width="${sp.px}"`
          cellBoxStyle.push(`width:${sp.px}px`)
        } else if (sp.pct !== null) {
          tdWidthAttr = ` width="${sp.pct}%"`
          cellBoxStyle.push(`width:${sp.pct}%`)
        } else if (sp.mode === 'fixed') {
          tdWidthAttr = ` width="${sp.px}"`
          // min-width: next to a 100% column, auto layout would shrink it to its content.
          cellBoxStyle.push(`width:${sp.px}px`, `min-width:${sp.px}px`)
        } else if (fillCount === 1) {
          tdWidthAttr = ' width="100%"'
          cellBoxStyle.push('width:100%')
        } else {
          tdWidthAttr = ` width="${sp.px}"`
          cellBoxStyle.push(`width:${sp.px}px`)
        }

        cellWidths.push({
          width: sp.mode === 'hug' ? 'auto' : sp.pct !== null ? `${sp.pct}%` : fillCount === 1 && sp.mode === 'fill' ? '100%' : `${sp.px}px`,
          valign: cellValign,
        })
        const innerTable = table(sp.mode === 'hug' ? '' : ' width="100%"', rows)
        if (baseLayout === 'stack') {
          // One row per cell: stacked everywhere, Outlook included.
          const stackStyle = cellBoxStyle.filter((d) => !/^width:/.test(d)).concat('width:100%')
          const cell = `<tr class="${MAHR.row} ${MAHR.row}${i}"><td class="${clsList.join(' ')}" valign="${esc(cellValign)}" width="100%"${bgcolorAttr(colAttrs['background-color'])} style="${stackStyle.join(';')};">${innerTable}</td></tr>`
          const gapRow =
            i > 0 && gap > 0
              ? `<tr class="${MAHR.gapRow}"><td class="${MAHR.gap}" style="height:${gap}px;line-height:${gap}px;font-size:0px;padding:0;">&nbsp;</td></tr>`
              : ''
          return (before[i] || '') + gapRow + cell
        }
        const td = `<td class="${clsList.join(' ')}" valign="${esc(cellValign)}"${tdWidthAttr}${bgcolorAttr(colAttrs['background-color'])} style="${cellBoxStyle.join(';')};">${innerTable}</td>`
        // The gap goes with the cell after it, inside that cell's directives:
        // a slot hidden by `#if` takes its gap with it.
        const gapTd =
          i > 0 && gap > 0
            ? `<td class="${MAHR.gap}" width="${gap}" style="width:${gap}px;min-width:${gap}px;font-size:0px;line-height:0px;padding:0;">&nbsp;</td>`
            : ''
        return (before[i] || '') + gapTd + td
      })
      .join('') + pendingRaw.join('')

    const layoutClass = [
      MAHR.layout,
      mobileLayout === 'stack' ? `${MAHR.stack} ${MAHR.root}-g${gap}` : '',
      mobileLayout === 'grid-2' ? MAHR.grid2 : '',
      this.tierToken() ? `${MAHR.root}-l-${this.tierToken()}` : '',
    ]
      .filter(Boolean)
      .join(' ')

    // No column fills the row: it hugs its columns, placed by `align`.
    const justify = this.getAttribute('align') || 'left'
    const hugs = baseLayout === 'row' && fillCount === 0 && specs.every((sp) => sp.pct === null)
    const margin = justify === 'center' ? 'margin:0 auto;' : justify === 'right' ? 'margin:0 0 0 auto;' : ''
    const layoutStyle = hugs
      ? `width:auto;${margin}border-collapse:separate;`
      : hasHugOrPx || baseLayout === 'stack'
        ? 'width:100%;border-collapse:separate;'
        : 'width:100%;table-layout:fixed;border-collapse:separate;'
    const layoutAttrs = hugs ? (justify !== 'left' ? ` align="${esc(justify)}"` : '') : ' width="100%"'
    const layoutRows = baseLayout === 'stack' ? cellsHtml : `<tr>${cellsHtml}</tr>`
    const layoutTable = `<table class="${layoutClass}" role="presentation" border="0" cellpadding="0" cellspacing="0"${layoutAttrs} style="${layoutStyle}"><tbody>${layoutRows}</tbody></table>`

    const cellTokens = specs.map((sp) =>
      String((sp.slot.attrs || {})['css-class'] || '')
        .split(/\s+/)
        .find((c) => /^mjr-[\w-]+$/.test(c)),
    )
    this.addTierLayoutCss(baseLayout, cellWidths, gap, hasHugOrPx, cellTokens)

    const boxStyle = [
      'border-collapse:separate',
      this.getAttribute('background-color') && `background-color:${esc(this.getAttribute('background-color'))}`,
      this.getAttribute('border') && `border:${esc(this.getAttribute('border'))}`,
      this.getAttribute('border-radius') && `border-radius:${esc(this.getAttribute('border-radius'))}`,
      this.getAttribute('border-radius') && 'overflow:hidden',
    ]
      .filter(Boolean)
      .join(';')

    const rootClass = [MAHR.root, !this.context.inColumn && this.getAttribute('css-class') ? esc(this.getAttribute('css-class')) : '']
      .filter(Boolean)
      .join(' ')

    const innerPadCss =
      innerPad.top || innerPad.right || innerPad.bottom || innerPad.left ? `padding:${boxCss(innerPad)};` : 'padding:0px;'

    const bg = bgcolorAttr(this.getAttribute('background-color'))
    const card = `<table class="${rootClass}" role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"${bg} style="${boxStyle};"><tbody><tr><td${bg} style="${innerPadCss}">${layoutTable}</td></tr></tbody></table>`

    if (this.context.inColumn) return card

    // Direct child of <mj-section>: apply outer padding / container-background-color ourselves.
    const wrapStyle = [
      'font-size:0px',
      `padding:${boxCss(pad)}`,
      this.getAttribute('container-background-color') &&
        `background:${esc(this.getAttribute('container-background-color'))}`,
    ]
      .filter(Boolean)
      .join(';')
    return `<div style="width:100%;"><table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tbody><tr><td style="${wrapStyle};">${card}</td></tr></tbody></table></div>`
  }
}
