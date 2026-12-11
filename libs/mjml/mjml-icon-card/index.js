import { BodyComponent, initComponent } from '../mjml-core'
import bgcolorAttr from '../mjml-core/helpers/bgcolor'

const MJIC = {
  root: 'mjic',
  layout: 'mjic-layout',
  icon: 'mjic-icon',
  body: 'mjic-body',
  stack: 'mjic-stack',
  iconRow: 'mjic-ri',
  bodyRow: 'mjic-rb',
}

const POSITIONS = ['left', 'right', 'top', 'bottom']
const isSide = (position) => position === 'left' || position === 'right'

/** The editor's responsive meta (mode, breakpoints, overrides) from `<mj-style>`. */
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

const tierMedia = (tier, meta) => {
  const { tablet, desktop } = meta.breakpoints
  if (meta.mode === 'desktop-first') return `only screen and (max-width:${(tier === 'mobile' ? tablet : desktop) - 1}px)`
  return `only screen and (min-width:${tier === 'desktop' ? desktop : tablet}px)`
}
const overrideTiers = (meta) => (meta.mode === 'desktop-first' ? ['tablet', 'mobile'] : ['tablet', 'desktop'])

/**
 * CSS placing the icon at `to` in a card laid out for `base`. Every rule
 * sets the full property set, so a later tier can switch it again.
 */
const positionRules = (T, base, to, { gap, iconWidth, valign }) => {
  const L = `${T} > tbody`
  const I = `${L} td.${MJIC.icon}`
  const B = `${L} td.${MJIC.body}`
  const r = (sel, decls) => `${sel} { ${decls.map((d) => `${d} !important;`).join(' ')} }`
  if (isSide(base)) {
    const R = `${L} > tr`
    if (isSide(to)) {
      return [
        r(T, [`direction:${to === 'right' ? 'rtl' : 'ltr'}`]),
        r(R, ['display:table-row', 'width:auto']),
        r(I, ['display:table-cell', 'width:auto', 'direction:ltr', `padding:${to === 'left' ? `0 ${gap}px 0 0` : `0 0 0 ${gap}px`}`]),
        r(`${I} > table`, ['margin:0']),
        r(B, ['display:table-cell', 'width:100%', 'direction:ltr']),
      ].join(' ')
    }
    // Side by side → icon above / below: the cells become header / footer groups.
    return [
      r(T, ['direction:ltr']),
      r(R, ['display:table', 'width:100%']),
      r(I, [`display:${to === 'top' ? 'table-header-group' : 'table-footer-group'}`, 'width:100%', 'direction:ltr', 'padding:0']),
      r(`${I} > table`, [to === 'top' ? `margin:0 0 ${gap}px 0` : `margin:${gap}px 0 0 0`]),
      r(B, [`display:${to === 'top' ? 'table-footer-group' : 'table-header-group'}`, 'width:100%', 'direction:ltr']),
    ].join(' ')
  }
  const Ri = `${L} > tr.${MJIC.iconRow}`
  const Rb = `${L} > tr.${MJIC.bodyRow}`
  if (isSide(to)) {
    // Stacked rows → cells. DOM order is icon first for `top`, content first for `bottom`.
    const iconFirst = base === 'top'
    const reverse = (to === 'left') !== iconFirst
    return [
      r(L, ['display:table', 'width:100%', `direction:${reverse ? 'rtl' : 'ltr'}`]),
      r(Ri, ['display:table-cell', `width:${iconWidth}px`, `vertical-align:${valign}`, 'direction:ltr']),
      r(Rb, ['display:table-cell', 'width:100%', `vertical-align:${valign}`, 'direction:ltr']),
      r(I, [`padding:${to === 'left' ? `0 ${gap}px 0 0` : `0 0 0 ${gap}px`}`]),
    ].join(' ')
  }
  return [
    r(L, ['display:table', 'width:100%', 'direction:ltr']),
    r(Ri, [`display:${to === 'top' ? 'table-header-group' : 'table-footer-group'}`, 'width:auto']),
    r(Rb, [`display:${to === 'top' ? 'table-footer-group' : 'table-header-group'}`, 'width:auto']),
    r(I, [to === 'top' ? `padding:0 0 ${gap}px 0` : `padding:${gap}px 0 0 0`]),
  ].join(' ')
}

const DEFAULT_ICON_WIDTH = 48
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
 * MJML sizes an image as `width:100%` inside a `width:Npx` cell. Such an
 * image has no minimum width, so next to the `width:100%` content cell the
 * icon cell collapsed to nothing (no icon in Chrome / Apple Mail). As a
 * block, the image's cell keeps its width, including per-breakpoint widths.
 */
const fitIconRows = (rows) =>
  rows.replace(/(<td\b[^>]*\bstyle=")(width:[\d.]+px;)/, '$1$2display:block;')

const CARD_CSS = `@media screen { .${MJIC.root} .${MJIC.icon} { width: auto !important; } }`
const STACK_CELLS = `.${MJIC.stack} .${MJIC.layout} > tbody > tr > td { display: block !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; }`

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

export default class MjIconCard extends BodyComponent {
  static componentName = 'mj-icon-card'

  static allowedAttributes = {
    align: 'enum(left,center,right)',
    'background-color': 'color',
    border: 'string',
    'border-radius': 'string',
    'container-background-color': 'color',
    'css-class': 'string',
    gap: 'unit(px)',
    'icon-position': 'enum(left,right,top,bottom)',
    'inner-padding': 'unit(px,%){1,4}',
    'inner-padding-top': 'unit(px,%)',
    'inner-padding-right': 'unit(px,%)',
    'inner-padding-bottom': 'unit(px,%)',
    'inner-padding-left': 'unit(px,%)',
    padding: 'unit(px,%){1,4}',
    'padding-top': 'unit(px,%)',
    'padding-right': 'unit(px,%)',
    'padding-bottom': 'unit(px,%)',
    'padding-left': 'unit(px,%)',
    'stack-on-mobile': 'boolean',
    'vertical-align': 'enum(top,middle,bottom)',
  }

  static defaultAttributes = {
    align: 'left',
    gap: '16px',
    'icon-position': 'left',
    'inner-padding': '0px',
    padding: '10px 25px',
    'stack-on-mobile': false,
    'vertical-align': 'middle',
  }

  headStyle = () => CARD_CSS

  /** The card's responsive class (`mjr-…`), when it has one. */
  tierToken() {
    return String(this.getAttribute('css-class') || '')
      .split(/\s+/)
      .find((c) => /^mjr-[\w-]+$/.test(c))
  }

  renderChildList(children, containerWidth) {
    if (!children.length) return ''
    const childContext = {
      ...this.context,
      containerWidth: `${containerWidth}px`,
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
    const rawPosition = this.getAttribute('icon-position')
    const position = POSITIONS.includes(rawPosition) ? rawPosition : 'left'
    const stacked = !isSide(position)
    const gap = Math.max(0, Math.round(toPx(this.getAttribute('gap'), 16)))
    const valign = this.getAttribute('vertical-align') || 'middle'
    const stackAttr = this.getAttribute('stack-on-mobile')
    const stack = stackAttr === true || stackAttr === 'true'

    const pad = paddingBox(this.attributes, MjIconCard.defaultAttributes.padding)
    const innerPad = paddingBox(
      this.attributes,
      MjIconCard.defaultAttributes['inner-padding'],
      'inner-padding',
    )

    const { children = [] } = this.props
    const [first, ...rest] = children
    // The icon: an image, or a dot (legend key, step badge).
    const icon = first && (first.tagName === 'mj-image' || first.tagName === 'mah-dot') ? first : null
    const content = icon ? rest : children

    let iconBox = 0
    if (icon) {
      const iconAttrs = icon.attributes || {}
      const isDot = icon.tagName === 'mah-dot'
      const iconPad = paddingBox(iconAttrs, isDot ? '0px' : IMAGE_DEFAULT_PADDING)
      iconBox = Math.round(
        toPx(iconAttrs.width, isDot ? 18 : DEFAULT_ICON_WIDTH) + iconPad.left + iconPad.right,
      )
    }
    const iconWidth = Math.max(iconBox, 1)

    const outer = toPx(this.context.containerWidth, 600)
    // Content width: the narrowest of the positions this card takes (base + tiers).
    const token = this.tierToken()
    const meta = token && icon ? readMeta(this.context.globalData) : null
    const own = (meta && meta.overrides[token]) || {}
    const tierPositions = Object.keys(own)
      .map((tier) => own[tier] && own[tier]['icon-position'])
      .filter((p) => POSITIONS.includes(p))
    const anySide = !stacked || tierPositions.some(isSide)
    const side = anySide ? iconBox + (icon ? gap : 0) : 0
    const contentWidth = Math.max(
      Math.round(
        outer -
          pad.left -
          pad.right -
          innerPad.left -
          innerPad.right -
          side,
      ),
      40,
    )

    const iconRows = icon ? fitIconRows(this.renderChildList([icon], iconWidth)) : null
    const bodyRows = this.renderChildList(content, contentWidth)

    if (stack && !stacked) {
      const globalData = this.context.globalData
      this.context.addHeadStyle(`mj-icon-card-stack-base`, (breakpoint) => {
        const bp = resolveMobileBreakpoint(globalData, breakpoint)
        return `@media only screen and (max-width:${bp - 1}px) { ${STACK_CELLS} }`
      })
      this.context.addHeadStyle(`mj-icon-card-stack-g${gap}`, (breakpoint) => {
        const bp = resolveMobileBreakpoint(globalData, breakpoint)
        return `@media only screen and (max-width:${bp - 1}px) { .${MJIC.stack}.${MJIC.root}-g${gap} .${MJIC.icon} { padding-bottom: ${gap}px !important; } }`
      })
    }

    const iconTable =
      iconRows !== null ? table(stacked ? ' width="100%"' : '', iconRows) : ''
    const bodyTable = table(' width="100%"', bodyRows)

    const rtl = position === 'right' && iconRows !== null
    const dir = rtl ? ' dir="ltr"' : ''
    let rows
    if (stacked) {
      const top = position === 'top'
      const iconRow =
        iconRows !== null
          ? `<tr class="${MJIC.iconRow}"><td class="${MJIC.icon}" style="padding-${top ? 'bottom' : 'top'}:${gap}px;">${iconTable}</td></tr>`
          : ''
      const bodyRow = `<tr class="${MJIC.bodyRow}"><td class="${MJIC.body}">${bodyTable}</td></tr>`
      rows = top ? `${iconRow}${bodyRow}` : `${bodyRow}${iconRow}`
    } else {
      const sidePad = position === 'left' ? 'right' : 'left'
      const iconTd =
        iconRows !== null
          ? `<td class="${MJIC.icon}"${dir} valign="${valign}"${iconWidth ? ` width="${iconWidth}"` : ''} style="vertical-align:${valign};padding-${sidePad}:${gap}px;">${iconTable}</td>`
          : ''
      const bodyTd = `<td class="${MJIC.body}"${dir} valign="${valign}" width="100%" style="vertical-align:${valign};width:100%;">${bodyTable}</td>`
      rows = `<tr>${iconTd}${bodyTd}</tr>`
    }

    const layoutClass = [MJIC.layout, token && iconRows !== null ? `${MJIC.root}-l-${token}` : ''].filter(Boolean).join(' ')
    const layout = `<table class="${layoutClass}"${rtl ? ' dir="rtl"' : ''} role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tbody>${rows}</tbody></table>`

    const boxStyle = [
      'border-collapse:separate',
      this.getAttribute('background-color') &&
        `background-color:${esc(this.getAttribute('background-color'))}`,
      this.getAttribute('border') && `border:${esc(this.getAttribute('border'))}`,
      this.getAttribute('border-radius') &&
        `border-radius:${esc(this.getAttribute('border-radius'))}`,
      // Rounded corners clip the content (an edge-to-edge image) too.
      this.getAttribute('border-radius') && 'overflow:hidden',
    ]
      .filter(Boolean)
      .join(';')

    const rootClass = [
      MJIC.root,
      `${MJIC.root}--${position}`,
      stack && !stacked ? `${MJIC.stack} ${MJIC.root}-g${gap}` : '',
    ]
      .filter(Boolean)
      .join(' ')

    const tierGaps = Object.keys(own).some((tier) => own[tier] && own[tier].gap !== undefined)
    if (meta && iconRows !== null && (tierPositions.length || tierGaps)) {
      let current = position
      let currentGap = gap
      overrideTiers(meta).forEach((tier) => {
        const o = own[tier] || {}
        const next = POSITIONS.includes(o['icon-position']) ? o['icon-position'] : current
        const g = o.gap !== undefined && Number.isFinite(parseFloat(o.gap)) ? Math.max(0, Math.round(parseFloat(o.gap))) : currentGap
        if (next === current && g === currentGap) return
        // The full rule set for the position at that tier, with its gap.
        const rules = positionRules(`table.${MJIC.root}-l-${token}`, position, next, { gap: g, iconWidth, valign })
        this.context.addHeadStyle(`mj-icon-card-pos-${token}-${tier}`, () => `@media ${tierMedia(tier, meta)} { ${rules} }`)
        current = next
        currentGap = g
      })
    }

    // bgcolor: Outlook (Word) fills the card even where it drops CSS backgrounds.
    const bg = bgcolorAttr(this.getAttribute('background-color'))
    return `<table class="${rootClass}" role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"${bg} style="${boxStyle};"><tbody><tr><td${bg} style="padding:${boxCss(innerPad)};">${layout}</td></tr></tbody></table>`
  }
}
