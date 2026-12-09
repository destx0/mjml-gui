import mjml2html from 'mjml-browser';
import type {
  MJMLJsonObject,
  MJMLMinifyOptions,
  MJMLParseError,
  MJMLParseResults,
  MJMLParsingOptions,
  MJMLTemplateSyntax,
  MjmlParser,
} from '../../libs/mjml';

export type {
  MJMLJsonObject,
  MJMLMinifyOptions,
  MJMLParseError,
  MJMLParseResults,
  MJMLParsingOptions,
  MJMLTemplateSyntax,
  MjmlParser,
};

/**
 * MJML 5.4.1 browser parser instance (hard fork with native `mj-icon-card`).
 */
export default mjml2html as MjmlParser;
