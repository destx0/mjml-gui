/** The pictures a block shows, by the attributes the source has (`cmp.getAttributes()` is empty for .mah blocks). */
import type { Component } from 'grapesjs';
import { cssUrls, mapCssUrls } from '../../core/cssUrl';
import { getAttrs, readAttr, setAttrs } from './attrs';
import { T } from './convert';

const NAMED = ['src', 'poster', 'background', 'background-url'];

/** Attributes whose whole value may be a picture: a component's own (`<Card photo="…">`) can have any name. */
const pictureAttrs = (cmp: Component): string[] =>
  cmp.get('type') === T.include
    ? getAttrs(cmp)
        .map((a) => a.name)
        .filter((n) => n !== 'style' && n !== 'class')
    : NAMED;

/** Every picture address of a block: its attributes, then its background. */
export function pictureRefs(cmp: Component): string[] {
  const named = pictureAttrs(cmp).map((n) => readAttr(cmp, n));
  return [...named, ...cssUrls(String(readAttr(cmp, 'style') ?? ''))].filter((v): v is string => typeof v === 'string' && !!v.trim());
}

/** Replaces picture addresses of a block (undefined: stays); nothing is written when none change. */
export function changePictures(cmp: Component, change: (src: string) => string | undefined): void {
  const next: Record<string, string> = {};
  pictureAttrs(cmp).forEach((n) => {
    const to = change(String(readAttr(cmp, n) ?? ''));
    if (to !== undefined) next[n] = to;
  });
  const style = String(readAttr(cmp, 'style') ?? '');
  const drawn = mapCssUrls(style, change);
  if (drawn !== style) next.style = drawn;
  if (Object.keys(next).length) setAttrs(cmp, next);
}

/** The first block with such a picture. */
export function blockWithPicture(root: Component | undefined, test: (src: string) => boolean): Component | undefined {
  let found: Component | undefined;
  root?.onAll((cmp) => {
    if (!found && pictureRefs(cmp).some(test)) found = cmp;
  });
  return found;
}
