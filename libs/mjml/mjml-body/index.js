import { BodyComponent } from "../mjml-core"
import buildPreview from './helpers/preview'

export default class MjBody extends BodyComponent {
  static componentName = 'mj-body'

  static allowedAttributes = {
    width: 'unit(px)',
    'background-color': 'color',
    id: 'string',
    // mahMail: space around the email (e.g. a side gutter on phones).
    padding: 'unit(px,%){1,4}',
  }

  static defaultAttributes = {
    width: '600px',
  }

  getChildContext() {
    return {
      ...this.context,
      containerWidth: this.getAttribute('width'),
    }
  }

  getStyles() {
    return {
      body: {
        'word-spacing': 'normal',
        'background-color': this.getAttribute('background-color'),
      },
      div: {
        'word-spacing': 'normal',
        'background-color': this.getAttribute('background-color'),
        padding: this.getAttribute('padding'),
      },
    }
  }

  render() {
    const {
      globalData: { lang, dir, title, preview },
    } = this.context

    return `
      <body ${this.htmlAttributes({
        id: this.getAttribute('id'),
        class: this.getAttribute('css-class'),
        style: 'body',
      })}>
        ${buildPreview(preview)}
        <div
          ${this.htmlAttributes({
            ...(title && { 'aria-label': title }),
            'aria-roledescription': 'email',
            role: 'article',
            lang,
            dir,
            // Also here: Gmail drops <body> and its class.
            class: this.getAttribute('css-class'),
            style: 'div',
          })}
        >
        ${this.renderChildren()}
      </div>
      </body>
    `
  }
}
