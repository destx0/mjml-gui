import { BodyComponent, initComponent } from '../mjml-core'

const MJIC = {
  root: 'mjic',
  layout: 'mjic-layout',
  icon: 'mjic-icon',
  body: 'mjic-body',
  stack: 'mjic-stack',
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
    'icon-position': 'enum(left,right,top)',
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
    const position = this.getAttribute('icon-position') || 'left'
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
    const icon = first && first.tagName === 'mj-image' ? first : null
    const content = icon ? rest : children

    let iconBox = 0
    if (icon) {
      const iconAttrs = icon.attributes || {}
      const iconPad = paddingBox(iconAttrs, IMAGE_DEFAULT_PADDING)
      iconBox = Math.round(
        toPx(iconAttrs.width, DEFAULT_ICON_WIDTH) + iconPad.left + iconPad.right,
      )
    }
    const iconWidth = Math.max(iconBox, 1)

    const outer = toPx(this.context.containerWidth, 600)
    const side = position === 'top' ? 0 : iconBox + (icon ? gap : 0)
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

    if (stack && position !== 'top') {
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
      iconRows !== null ? table(position === 'top' ? ' width="100%"' : '', iconRows) : ''
    const bodyTable = table(' width="100%"', bodyRows)

    const rtl = position === 'right' && iconRows !== null
    const dir = rtl ? ' dir="ltr"' : ''
    let rows
    if (position === 'top') {
      const iconRow =
        iconRows !== null
          ? `<tr><td class="${MJIC.icon}" style="padding-bottom:${gap}px;">${iconTable}</td></tr>`
          : ''
      rows = `${iconRow}<tr><td class="${MJIC.body}">${bodyTable}</td></tr>`
    } else {
      const sidePad = position === 'left' ? 'right' : 'left'
      const iconTd =
        iconRows !== null
          ? `<td class="${MJIC.icon}"${dir} valign="${valign}"${iconWidth ? ` width="${iconWidth}"` : ''} style="vertical-align:${valign};padding-${sidePad}:${gap}px;">${iconTable}</td>`
          : ''
      const bodyTd = `<td class="${MJIC.body}"${dir} valign="${valign}" width="100%" style="vertical-align:${valign};width:100%;">${bodyTable}</td>`
      rows = `<tr>${iconTd}${bodyTd}</tr>`
    }

    const layout = `<table class="${MJIC.layout}"${rtl ? ' dir="rtl"' : ''} role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tbody>${rows}</tbody></table>`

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
      stack && position !== 'top' ? `${MJIC.stack} ${MJIC.root}-g${gap}` : '',
    ]
      .filter(Boolean)
      .join(' ')

    return `<table class="${rootClass}" role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="${boxStyle};"><tbody><tr><td style="padding:${boxCss(innerPad)};">${layout}</td></tr></tbody></table>`
  }
}
