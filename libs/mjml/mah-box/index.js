import { BodyComponent } from '../mjml-core'
import bgcolorAttr from '../mjml-core/helpers/bgcolor'

/**
 * `<mah-box>`: a card / panel inside a column — fill, border (or per-side
 * borders), rounded corners and an inner padding around stacked content
 * (text, buttons, images, rows, other boxes). One table instead of a
 * section + column with inner-background tricks, so emails stay small.
 *
 * `padding` is the space around the box (on the column's cell, like any
 * content); `inner-padding` is the space inside it.
 */
const SIDES = ['top', 'right', 'bottom', 'left']

export default class MahBox extends BodyComponent {
  static componentName = 'mah-box'

  static allowedAttributes = {
    align: 'enum(left,center,right)',
    'background-color': 'color',
    border: 'string',
    'border-top': 'string',
    'border-right': 'string',
    'border-bottom': 'string',
    'border-left': 'string',
    'border-radius': 'string',
    'container-background-color': 'color',
    'css-class': 'string',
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
    'vertical-align': 'enum(top,middle,bottom)',
    width: 'unit(px,%)',
  }

  static defaultAttributes = {
    align: 'center',
    'inner-padding': '16px',
    padding: '0px',
  }

  innerPadding(direction) {
    return this.getShorthandAttrValue('inner-padding', direction)
  }

  /** Content width: the column's, less the box's own padding, borders and inner padding. */
  getChildContext() {
    const { box } = this.getBoxWidths()
    const width = this.getAttribute('width')
    let outer = box
    if (width) {
      const n = parseFloat(width)
      outer = /%$/.test(width) ? (box * n) / 100 : Math.min(n, box)
    }
    const inner = outer - this.innerPadding('left') - this.innerPadding('right')
    return { ...this.context, containerWidth: `${Math.max(0, inner)}px` }
  }

  /** Borders live on the box table (MJML's getBoxWidths counts them via `border`). */
  getBoxWidths() {
    const { containerWidth } = this.context
    const total = parseInt(containerWidth, 10)
    const paddings = this.getShorthandAttrValue('padding', 'right') + this.getShorthandAttrValue('padding', 'left')
    const borders = this.getShorthandBorderValue('right') + this.getShorthandBorderValue('left')
    return { totalWidth: total, borders, paddings, box: total - paddings - borders }
  }

  getStyles() {
    const radius = this.getAttribute('border-radius')
    const sides = Object.fromEntries(SIDES.map((s) => [`border-${s}`, this.getAttribute(`border-${s}`)]))
    return {
      table: {
        width: this.getAttribute('width') || '100%',
        'background-color': this.getAttribute('background-color'),
        border: this.getAttribute('border'),
        ...sides,
        'border-radius': radius,
        'border-collapse': radius ? 'separate' : undefined,
      },
      cell: {
        padding: this.getAttribute('inner-padding'),
        'padding-top': this.getAttribute('inner-padding-top'),
        'padding-right': this.getAttribute('inner-padding-right'),
        'padding-bottom': this.getAttribute('inner-padding-bottom'),
        'padding-left': this.getAttribute('inner-padding-left'),
        'border-radius': radius,
        'vertical-align': this.getAttribute('vertical-align'),
      },
    }
  }

  renderContent() {
    const { children } = this.props
    return this.renderChildren(children, {
      renderer: (component) =>
        component.constructor.isRawElement()
          ? component.render()
          : `<tr><td ${component.htmlAttributes({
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
            })}>${component.render()}</td></tr>`,
    })
  }

  render() {
    const width = this.getAttribute('width')
    const px = width && !/%$/.test(width) ? parseInt(width, 10) : null
    return `<table ${this.htmlAttributes({
      border: '0',
      cellpadding: '0',
      cellspacing: '0',
      role: 'presentation',
      align: this.getAttribute('align'),
      width: px || '100%',
      style: 'table',
    })}${bgcolorAttr(this.getAttribute('background-color'))}><tbody><tr><td ${this.htmlAttributes({
      class: 'mah-box-cell',
      style: 'cell',
    })}><table border="0" cellpadding="0" cellspacing="0" role="presentation" width="100%" style="width:100%;"><tbody>${this.renderContent()}</tbody></table></td></tr></tbody></table>`
  }
}
