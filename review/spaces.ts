/**
 * Sessions as spaces, switched at the bottom of the list as in Zen: the reviews
 * an agent opened for one piece of work are one, any other review is its own.
 * Each has an icon, which can be changed; what is over is a dot.
 */
import type { UiIconName } from '../src/icons';
import type { Brief } from './types';

export const ICONS: UiIconName[] = ['star', 'tImage', 'sun', 'target', 'component', 'palette', 'guide', 'shapes', 'moon', 'tPlay', 'release', 'layers', 'tQuote', 'pin', 'zip', 'tHero', 'logic', 'lock'];

export const spaceOf = (b: Brief) => (b.session ? `${b.project}|${b.session}` : b.id);

export interface Space {
  key: string;
  name: string;
  list: Brief[];
  icon: UiIconName;
}

const KEY = 'mahmail.review.spaces';
export function iconsKept(): Record<string, UiIconName> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return Object.fromEntries(Object.entries(kept ?? {}).filter((e): e is [string, UiIconName] => ICONS.includes(e[1] as UiIconName)));
  } catch {
    return {};
  }
}
export function keepIcons(icons: Record<string, UiIconName>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(icons));
  } catch {
    // Then each gets the next free one again.
  }
}

/** In the order they were opened. One without an icon gets the first nobody has. */
export function spacesOf(list: Brief[], icons: Record<string, UiIconName>): Space[] {
  const out = new Map<string, Brief[]>();
  for (const b of [...list].sort((a, b) => a.created - b.created)) out.set(spaceOf(b), [...(out.get(spaceOf(b)) ?? []), b]);
  const taken = new Set([...out.keys()].map((k) => icons[k]).filter(Boolean));
  return [...out].map(([key, all], i) => {
    const icon = icons[key] ?? ICONS.find((n) => !taken.has(n)) ?? ICONS[i % ICONS.length];
    taken.add(icon);
    return { key, name: all.length > 1 ? (all[0].session ?? all[0].title) : all[0].title, list: all, icon };
  });
}
