export interface MJMLParseError {
  line: number;
  message: string;
  tagName: string;
  formattedMessage: string;
}

export interface MJMLJsonObject {
  tagName: string;
  attributes: Record<string, any>;
  children?: MJMLJsonObject[];
  content?: string;
}

export interface MJMLParseResults {
  html: string;
  json: MJMLJsonObject;
  errors: MJMLParseError[];
}

export interface MJMLMinifyOptions {
  collapseWhitespace?: boolean;
  minifyCSS?: boolean;
  minifyCss?: boolean | Record<string, any>;
  removeEmptyAttributes?: boolean;
  removeComments?: boolean;
  [key: string]: any;
}

export interface MJMLTemplateSyntax {
  prefix: string;
  suffix: string;
}

export interface MJMLParsingOptions {
  fonts?: Record<string, string>;
  keepComments?: boolean;
  ignoreIncludes?: boolean;
  beautify?: boolean;
  minify?: boolean;
  validationLevel?: 'strict' | 'soft' | 'skip';
  filePath?: string;
  actualPath?: string;
  preprocessors?: Array<(xml: string) => string>;
  juicePreserveTags?: Record<string, { start: string; end: string }>;
  juiceOptions?: Record<string, any>;
  minifyOptions?: MJMLMinifyOptions;
  mjmlConfigPath?: string;
  useMjmlConfigOptions?: boolean;
  skeleton?: string | ((options: Record<string, any>) => string);
  presets?: Array<{ components: any[]; dependencies: Record<string, any> }>;
  printerSupport?: boolean;
  sanitizeStyles?: boolean;
  templateSyntax?: MJMLTemplateSyntax[];
  allowMixedSyntax?: boolean;
}

export type MjmlParser = (
  input: string | MJMLJsonObject,
  options?: MJMLParsingOptions,
) => Promise<MJMLParseResults> | MJMLParseResults;

declare function mjml2html(
  input: string | MJMLJsonObject,
  options?: MJMLParsingOptions,
): Promise<MJMLParseResults>;

export declare function MJMLParser(
  xml: string,
  options?: {
    addEmptyAttributes?: boolean;
    components?: Record<string, any>;
    convertBooleans?: boolean;
    keepComments?: boolean;
    actualPath?: string;
    preprocessors?: Array<(xml: string) => string>;
  },
): MJMLJsonObject;
export declare const components: Record<string, any>;

export default mjml2html;
