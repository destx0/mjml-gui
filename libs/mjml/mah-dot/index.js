import { BodyComponent } from '../mjml-core'

/**
 * `<mah-dot>`: a filled circle (legend key, status dot) or, with text, a
 * round badge (step number, count). Outlook draws the dot as a VML oval;
 * a badge there keeps its fill with square corners.
 */
const esc = (value) => String(value).replace(/"/g, '&quot;').replace(/[<>]/g, '')
const toPx = (value, fallback) => {
  const num = parseFloat(String(value ?? ''))
  return Number.isFinite(num) && num > 0 ? num : fallback
}

export default class MahDot extends BodyComponent {
  static componentName = 'mah-dot'

  static endingTag = true

  static allowedAttributes = {
    align: 'enum(left,center,right)',
    'background-color': 'color',
    color: 'color',
    'container-background-color': 'color',
    'css-class': 'string',
    'font-family': 'string',
    'font-size': 'unit(px)',
    'font-weight': 'string',
    padding: 'unit(px,%){1,4}',
    'padding-top': 'unit(px,%)',
    'padding-right': 'unit(px,%)',
    'padding-bottom': 'unit(px,%)',
    'padding-left': 'unit(px,%)',
    width: 'unit(px)',
  }

  static defaultAttributes = {
    align: 'left',
    'background-color': '#295a76',
    color: '#ffffff',
    'font-family': 'Arial, Helvetica, sans-serif',
    'font-size': '12px',
    'font-weight': 'bold',
    padding: '0px',
    width: '18px',
  }

  render() {
    const size = Math.round(toPx(this.getAttribute('width'), 18))
    const fill = esc(this.getAttribute('background-color'))
    const align = esc(this.getAttribute('align'))
    const text = String(this.getContent() || '').trim()
    const table = (inner) =>
      `<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="${align}" style="border-collapse:separate;"><tbody><tr>${inner}</tr></tbody></table>`

    if (!text) {
      const dot = `<div class="mah-dot" style="width:${size}px;height:${size}px;border-radius:50%;background-color:${fill};font-size:0;line-height:0;mso-line-height-rule:exactly;">&nbsp;</div>`
      const oval = `<v:oval xmlns:v="urn:schemas-microsoft-com:vml" style="width:${size}px;height:${size}px;" fillcolor="${fill}" stroke="f"></v:oval>`
      return table(`<td width="${size}" style="width:${size}px;height:${size}px;font-size:0;line-height:0;"><!--[if mso]>${oval}<![endif]--><!--[if !mso]><!-->${dot}<!--<![endif]--></td>`)
    }

    const style = [
      `min-width:${size}px`,
      `height:${size}px`,
      `padding:0 ${Math.round(size / 3)}px`,
      `border-radius:${Math.round(size / 2)}px`,
      `background-color:${fill}`,
      `color:${esc(this.getAttribute('color'))}`,
      `font-family:${esc(this.getAttribute('font-family')).replace(/&quot;/g, "'")}`,
      `font-size:${esc(this.getAttribute('font-size'))}`,
      `font-weight:${esc(this.getAttribute('font-weight'))}`,
      `line-height:${size}px`,
      'mso-line-height-rule:exactly',
      'text-align:center',
      'white-space:nowrap',
      'box-sizing:border-box',
    ].join(';')
    return table(`<td class="mah-badge" height="${size}" bgcolor="${fill}" style="${style};">${text}</td>`)
  }
}
