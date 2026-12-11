import { BodyComponent } from "../mjml-core"

import widthParser from "../mjml-core/helpers/widthParser"

export default class MjButton extends BodyComponent {
  static componentName = 'mj-button'

  static endingTag = true

  static allowedAttributes = {
    align: 'enum(left,center,right)',
    'background-color': 'color',
    'border-bottom': 'string',
    'border-left': 'string',
    'border-radius': 'string',
    'border-right': 'string',
    'border-top': 'string',
    border: 'string',
    color: 'color',
    'container-background-color': 'color',
    'font-family': 'string',
    'font-size': 'unit(px)',
    'font-style': 'string',
    'font-weight': 'string',
    height: 'unit(px,%)',
    href: 'string',
    name: 'string',
    title: 'string',
    'inner-padding': 'unit(px,%){1,4}',
    'letter-spacing': 'unitWithNegative(px,em)',
    'line-height': 'unit(px,%,)',
    'padding-bottom': 'unit(px,%)',
    'padding-left': 'unit(px,%)',
    'padding-right': 'unit(px,%)',
    'padding-top': 'unit(px,%)',
    padding: 'unit(px,%){1,4}',
    rel: 'string',
    target: 'string',
    'text-decoration': 'string',
    'text-transform': 'string',
    'vertical-align': 'enum(top,bottom,middle)',
    'text-align': 'enum(left,right,center)',
    width: 'unit(px,%)',
    // Outlook (Word) draws the button as a VML shape: rounded corners, real
    // size, all of it clickable. Other clients get the normal button.
    vml: 'boolean',
  }

  static defaultAttributes = {
    align: 'center',
    'background-color': '#414141',
    border: 'none',
    'border-radius': '3px',
    color: '#ffffff',
    'font-family': 'Ubuntu, Helvetica, Arial, sans-serif',
    'font-size': '13px',
    'font-weight': 'normal',
    'inner-padding': '10px 25px',
    'line-height': '120%',
    padding: '10px 25px',
    target: '_blank',
    'text-decoration': 'none',
    'text-transform': 'none',
    'vertical-align': 'middle',
  }

  getStyles() {
    return {
      table: {
        'border-collapse': 'separate',
        width: this.getAttribute('width'),
        'line-height': '100%',
      },
      td: {
        border: this.getAttribute('border'),
        'border-bottom': this.getAttribute('border-bottom'),
        'border-left': this.getAttribute('border-left'),
        'border-radius': this.getAttribute('border-radius'),
        'border-right': this.getAttribute('border-right'),
        'border-top': this.getAttribute('border-top'),
        cursor: 'auto',
        'font-style': this.getAttribute('font-style'),
        height: this.getAttribute('height'),
        'mso-padding-alt': this.getAttribute('inner-padding'),
        'text-align': this.getAttribute('text-align'),
        background: this.getAttribute('background-color'),
      },
      content: {
        display: 'inline-block',
        width: this.calculateAWidth(this.getAttribute('width')),
        background: this.getAttribute('background-color'),
        color: this.getAttribute('color'),
        'font-family': this.getAttribute('font-family'),
        'font-size': this.getAttribute('font-size'),
        'font-style': this.getAttribute('font-style'),
        'font-weight': this.getAttribute('font-weight'),
        'line-height': this.getAttribute('line-height'),
        'letter-spacing': this.getAttribute('letter-spacing'),
        margin: '0',
        'text-decoration': this.getAttribute('text-decoration'),
        'text-transform': this.getAttribute('text-transform'),
        padding: this.getAttribute('inner-padding'),
        'mso-padding-alt': '0px',
        'border-radius': this.getAttribute('border-radius'),
        'box-sizing': this.isFluid() ? 'border-box' : null,
      },
    }
  }

  /** A percentage width: the link fills the button (all of it clickable). */
  isFluid() {
    const width = this.getAttribute('width')
    return !!width && widthParser(width).unit === '%'
  }

  /** Pixels of a CSS length (`24px`, `150%` / `1.5` of the font size). */
  toPx(value, fontSize) {
    const raw = String(value ?? '').trim()
    const num = parseFloat(raw)
    if (!Number.isFinite(num)) return null
    if (raw.endsWith('%')) return (num / 100) * fontSize
    if (/^[\d.]+$/.test(raw)) return num * fontSize
    return num
  }

  /** `2px solid #28465f` → stroke weight and color (none: no stroke). */
  stroke() {
    const border = String(this.getAttribute('border-top') || this.getAttribute('border') || 'none')
    if (/^\s*(none|0(px)?)\s*$/i.test(border)) return { weight: 0, color: null }
    const weight = parseFloat((/([\d.]+)px/.exec(border) || [])[1] || '1')
    const color = (/(#[0-9a-f]{3,8}|rgba?\([^)]*\)|\b[a-z]+\b)\s*$/i.exec(border) || [])[1] || null
    return { weight, color: color === 'solid' ? null : color }
  }

  /**
   * The button as a VML round rectangle, for Outlook (Word) only. Without a
   * link it's still drawn (not clickable) so Outlook keeps the shape.
   */
  renderVml() {
    const href = this.getAttribute('href')
    const fontSize = parseFloat(this.getAttribute('font-size')) || 13
    const lineHeight = this.toPx(this.getAttribute('line-height'), fontSize) || fontSize * 1.2
    const pad = (side) => this.getShorthandAttrValue('inner-padding', side)
    const { weight, color: strokeColor } = this.stroke()
    const height =
      parseFloat(this.getAttribute('height')) ||
      Math.round(lineHeight + pad('top') + pad('bottom') + weight * 2)

    const widthAttr = this.getAttribute('width')
    let width
    if (widthAttr) {
      const { parsedWidth, unit } = widthParser(widthAttr)
      if (unit === '%') {
        // Word's VML doesn't size a shape by percent reliably: the share of
        // the column's content box, in pixels.
        const { totalWidth, paddings } = this.getBoxWidths()
        const box = totalWidth - paddings
        width = Number.isFinite(box) && box > 0 ? `${Math.round((box * parsedWidth) / 100)}px` : `${parsedWidth}%`
      } else width = `${parsedWidth}px`
    } else {
      // No width: about what the text takes, like the HTML button.
      const text = String(this.getContent()).replace(/<[^>]*>/g, '').replace(/&[a-z#0-9]+;/gi, ' ').trim()
      width = `${Math.round(text.length * fontSize * 0.6 + pad('left') + pad('right') + weight * 2)}px`
    }

    const radius = parseFloat(this.getAttribute('border-radius')) || 0
    const arcsize = Math.min(50, Math.round((radius / height) * 100))
    const bg = this.getAttribute('background-color')
    const fill = !bg || bg === 'none' || bg === 'transparent' ? 'filled="f"' : `fillcolor="${bg}"`
    const strokeAttrs = weight ? `strokecolor="${strokeColor || bg}" strokeweight="${weight}px"` : 'stroke="f"'
    const font = String(this.getAttribute('font-family') || '').replace(/"/g, "'")
    const centerStyle = [
      `color:${this.getAttribute('color')}`,
      `font-family:${font}`,
      `font-size:${fontSize}px`,
      `font-weight:${this.getAttribute('font-weight')}`,
      this.getAttribute('font-style') && `font-style:${this.getAttribute('font-style')}`,
      this.getAttribute('letter-spacing') && `letter-spacing:${this.getAttribute('letter-spacing')}`,
      this.getAttribute('text-transform') !== 'none' && `text-transform:${this.getAttribute('text-transform')}`,
    ]
      .filter(Boolean)
      .join(';')
    const esc = (v) => String(v).replace(/"/g, '&quot;')
    return (
      `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" ${href ? `href="${esc(href)}" ` : ''}` +
      `style="height:${height}px;v-text-anchor:middle;width:${width};" arcsize="${arcsize}%" ${strokeAttrs} ${fill}>` +
      `<w:anchorlock/><center style="${esc(centerStyle)};">${this.getContent()}</center></v:roundrect><![endif]-->`
    )
  }

  calculateAWidth(width) {
    if (!width) return null

    const { parsedWidth, unit } = widthParser(width)

    // impossible to handle percents because it depends on padding and text width
    if (unit === '%') return '100%'
    if (unit !== 'px') return null

    const { borders } = this.getBoxWidths()

    const innerPaddings =
      this.getShorthandAttrValue('inner-padding', 'left') +
      this.getShorthandAttrValue('inner-padding', 'right')

    return `${parsedWidth - innerPaddings - borders}px`
  }

  render() {
    const tag = this.getAttribute('href') ? 'a' : 'p'
    const vmlAttr = this.getAttribute('vml')
    const vml = vmlAttr === true || vmlAttr === 'true' ? this.renderVml() : ''

    return `${vml}${vml ? '<!--[if !mso]><!-->' : ''}
      <table
        ${this.htmlAttributes({
          border: '0',
          cellpadding: '0',
          cellspacing: '0',
          role: 'presentation',
          style: 'table',
        })}
      >
        <tbody>
          <tr>
            <td
              ${this.htmlAttributes({
                align: 'center',
                bgcolor:
                  this.getAttribute('background-color') === 'none'
                    ? undefined
                    : this.getAttribute('background-color'),
                role: 'presentation',
                style: 'td',
                valign: this.getAttribute('vertical-align'),
              })}
            >
              <${tag}
                ${this.htmlAttributes({
                  href: this.getAttribute('href'),
                  name: this.getAttribute('name'),
                  rel: this.getAttribute('rel'),
                  title: this.getAttribute('title'),
                  style: 'content',
                  target: tag === 'a' ? this.getAttribute('target') : undefined,
                })}
              >
                ${this.getContent()}
              </${tag}>
            </td>
          </tr>
        </tbody>
      </table>${vml ? '<!--<![endif]-->' : ''}
    `
  }
}
