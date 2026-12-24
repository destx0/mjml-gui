/** Which devices a row's columns are stacked on: `no-stack`, `stack-at`, and `stack-on` for the rest. */
import type { Component, Editor } from 'grapesjs';
import { getResponsive } from '../../responsive';
import { TABLET_AT, rowInfo } from '../lower';
import { getAttrs, setAttrs } from './attrs';
import { isMahOverrideTier, mahBreakpoints, tierMaxWidth } from './responsive';
import { docStackAt } from './types';
import type { Tier } from './visibility';

const DEVICES: Tier[] = ['desktop', 'tablet', 'mobile'];

export function stackedOn(editor: Editor, row: Component): Tier[] {
  const { under, steps } = rowInfo(getAttrs(row), docStackAt(editor));
  const bp = mahBreakpoints(editor);
  const last = (from: number) => steps.filter((s) => s.bp >= from).pop()?.under ?? under;
  // The narrowest screens are phones, whatever width a row of its own switches at.
  const on = { desktop: under, tablet: last(tierMaxWidth('tablet', bp)), mobile: last(0) };
  return DEVICES.filter((d) => on[d]);
}

/** The attributes for it. A row that stacks on phones only needs none; '' removes one, null writes it bare. */
export function stackAttrs(editor: Editor, on: Tier[]): Record<string, string | null> {
  const tablet = tierMaxWidth('tablet', mahBreakpoints(editor));
  const plain = { 'no-stack': '', 'stack-on': '', 'tablet-at': '' };
  const key = DEVICES.filter((d) => on.includes(d)).join(' ');
  if (key === 'mobile') return plain;
  if (!key) return { ...plain, 'no-stack': null };
  return { ...plain, 'stack-on': key, 'tablet-at': tablet === TABLET_AT ? '' : `${tablet}` };
}

export function setStackedOn(editor: Editor, row: Component, on: Tier[]): void {
  const wide = parseInt(String(getAttrs(row).find((a) => a.name === 'stack-at')?.value || ''), 10) >= tierMaxWidth('tablet', mahBreakpoints(editor));
  setAttrs(row, { ...stackAttrs(editor, on), ...(wide ? { 'stack-at': '' } : {}) });
}

/** Put side by side on a smaller device: from there down. The wider ones stay one under the other. Undefined on desktop. */
export function besideFromHere(editor: Editor): Record<string, string | null> | undefined {
  const tier = getResponsive(editor).getTier();
  return isMahOverrideTier(tier) ? stackAttrs(editor, tier === 'tablet' ? ['desktop'] : ['desktop', 'tablet']) : undefined;
}
