import mjml2htmlCore, {
  components,
  assignComponents,
  registerComponent,
  BodyComponent,
  HeadComponent,
} from './mjml-core'
import {
  dependencies,
  assignDependencies,
  registerDependencies,
} from './mjml-validator'
import presetCore from './mjml-preset-core'
import MJMLParser from './mjml-parser-xml'

assignComponents(components, presetCore.components)
assignDependencies(dependencies, presetCore.dependencies)

export default async function mjml2html(input, options = {}) {
  return mjml2htmlCore(input, options)
}

export {
  MJMLParser,
  components,
  dependencies,
  registerComponent,
  registerDependencies,
  BodyComponent,
  HeadComponent,
}
