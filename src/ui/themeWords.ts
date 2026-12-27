/** What a theme looks like, in words: the picker finds "green", "purple" or "night" by them. Never shown. */
import type { ResolvedThemeTokens } from './theme';

const HUES: [number, string][] = [
  [18, 'red warm'],
  [42, 'orange warm brown'],
  [68, 'yellow gold warm'],
  [160, 'green nature forest'],
  [198, 'cyan teal turquoise aqua'],
  [250, 'blue cold ocean'],
  [290, 'purple violet lavender'],
  [340, 'pink magenta rose'],
  [361, 'red warm'],
];

/** The name of a colour (`#7fbbb3`); grey when it has next to none. */
export function hueWords(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const span = max - Math.min(r, g, b);
  if (!(span > 0.08)) return 'grey gray neutral monochrome';
  const h = max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return HUES.find(([to]) => h * 60 < to)![1];
}

export const themeWords = (t: ResolvedThemeTokens): string => {
  const [canvas, , , , accent] = t.swatches;
  return `${t.id} ${/forest/.test(t.id) ? 'green nature ' : ''}${t.mode} ${t.mode === 'dark' ? 'night black dim' : 'day white bright'} ${hueWords(accent)} ${hueWords(canvas)}`;
};
