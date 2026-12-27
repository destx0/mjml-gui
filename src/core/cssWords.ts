/**
 * What people call the things a style does, for every search that has styles
 * in it (the Design panel, Classes, Compatibility). Never shown: they only
 * bring "round" to border-radius and "bg" to the background.
 */
const RULES: [RegExp, string][] = [
  [/radius/, 'corners round rounded pill curve curved circle circular soft edges'],
  [/^background(-color)?$|^hover-bg$|^stripe$/, 'bg fill backdrop surface color shade tint paint highlight'],
  [/^background-image$/, 'bg picture photo backdrop hero cover texture pattern gradient'],
  [/^background-(size|position|repeat)/, 'bg picture placement'],
  [/^background-size/, 'cover contain fit fill stretch scale'],
  [/^background-position/, 'focus crop align center'],
  [/^background-repeat/, 'tile pattern wallpaper'],
  [/gradient/, 'bg fade blend fill'],
  [/padding/, 'inner space spacing inset breathing room gap cushion'],
  [/margin/, 'outer space spacing gap offset distance push'],
  [/^(row-|column-)?gap$|border-spacing/, 'gutter space spacing between columns rows distance'],
  [/^border(?!-(radius|collapse|spacing))|^line:|^lines$|^outline/, 'stroke outline frame line edge rule'],
  [/-top$/, 'above before upper'],
  [/-bottom$/, 'below after under lower'],
  [/-left$/, 'side start'],
  [/-right$/, 'side end'],
  [/^font-size$|^phone-text$/, 'text size type bigger smaller larger scale'],
  [/^font-weight$/, 'text bold strong heavy thick thin light semibold'],
  [/^font-family$|font-face/, 'text typeface lettering typography serif sans webfont'],
  [/^font-style$/, 'text italic oblique slanted emphasis'],
  [/^line-height$/, 'text leading line spacing size rows'],
  [/^letter-spacing$|^word-spacing$/, 'text tracking kerning spread characters'],
  [/^color$|^link-color$/, 'text font ink foreground tint'],
  [/^text-align$|^align$/, 'center left right middle justify justified alignment horizontal position'],
  [/^valign$|^vertical-align$/, 'top middle bottom center alignment vertical position'],
  [/^(max-|min-)?width$|^size$/, 'size dimensions w wide wider narrow'],
  [/^(max-|min-)?height$/, 'size dimensions h tall taller short'],
  [/^opacity$/, 'transparent transparency see through alpha faded fade ghost'],
  [/^box-shadow$/, 'shadow elevation depth drop glow raised'],
  [/^text-shadow$/, 'glow depth drop'],
  [/^text-decoration$|^link-underline$/, 'underline underlined strikethrough crossed out line through link'],
  [/^text-transform$/, 'uppercase lowercase capitals caps capitalize case'],
  [/^(display|visibility|hide-on|mso-hide)$/, 'hide show hidden visible invisible'],
  [/^object-fit$/, 'image crop cover contain fill stretch'],
  [/^list-style/, 'bullets dots numbers list'],
  [/^(white-space|word-break|overflow)/, 'wrap wrapping nowrap break clip cut'],
  [/hover/, 'rollover mouse over'],
  [/flex|grid|float/, 'columns side by side layout'],
  [/dark|color-scheme/, 'dark mode night theme'],
  [/media/, 'responsive mobile breakpoint phone'],
];

const cache = new Map<string, string>();

/** Other words for a property (`padding-top`), or for a setting named like one (`gap`, `valign`). */
export function cssWords(name: string): string {
  let words = cache.get(name);
  if (words === undefined) cache.set(name, (words = RULES.flatMap(([is, w]) => (is.test(name) ? w : [])).join(' ')));
  return words;
}
