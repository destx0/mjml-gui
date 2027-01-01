import { ICON_COLOURS, PACK_TONES, TONED_PACKS, type IconColour } from '../../src/icons/colors';

const literal = (name: string, mode: 'dark' | 'light'): string => {
  const pack = TONED_PACKS.find((p) => name.startsWith(`${p}-`));
  return pack ? PACK_TONES[pack][name.slice(pack.length + 1)][mode === 'dark' ? 0 : 1] : ICON_COLOURS[mode][name as IconColour];
};
/** The same markup with the colours written out, to look at them. */
export const withLiteralColours = (markup: string, mode: 'dark' | 'light'): string => markup.replace(/var\(--mj-ic-([\w-]+), [^)]*\)/g, (_, name: string) => literal(name, mode));
