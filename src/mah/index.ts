/**
 * .mah: mahMail's email format. HTML + CSS/SCSS + Velocity, four layout tags
 * (`box`, `row`, `col`, `btn`) and components (`include`, `content`,
 * `{{props}}`). See docs/mah-plan.md.
 */
export * from './ast';
export { parseMah, matchDirective } from './parse';
export type { ParseOptions, ParseResult } from './parse';
export { formatMah, printMah, printInline, isBlockContent } from './format';
export type { FormatOptions } from './format';
export { expandIncludes, resolvePath, substituteProps, componentProps } from './include';
export type { MahHost, IncludeContext } from './include';
export { parseCss, printCss, parseDecls, specificity, inlineCss } from './css';
export type { CssItem, CssRule, CssAtRule, Decl } from './css';
export { compileStylesheet } from './styles';
export { compileMah, compileMahSource, statsOf } from './compile';
export type { CompileOptions, CompileResult, CompileStats } from './compile';
