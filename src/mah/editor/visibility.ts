/** Which devices a block is hidden on (`hide-on`, `hide-at`). */
import type { Component, Editor } from 'grapesjs';
import { readAttr } from './attrs';
import { mahBreakpoints, tierMaxWidth } from './responsive';

export type Tier = 'mobile' | 'tablet' | 'desktop';

/** The devices a block is hidden on: `hide-on`, and `hide-at` where tablets don't go with the stack width. */
export function hiddenOn(editor: Editor, cmp: Component): Tier[] {
  const on = String(readAttr(cmp, 'hide-on') ?? '').trim().toLowerCase();
  const bp = mahBreakpoints(editor);
  const wide = (parseInt(String(readAttr(cmp, 'hide-at') ?? ''), 10) || 0) >= tierMaxWidth('tablet', bp);
  if (on === 'mobile') return wide ? ['mobile', 'tablet'] : ['mobile'];
  if (on === 'desktop') return wide ? ['desktop'] : ['tablet', 'desktop'];
  return [];
}

/** After a click on one device. A block is hidden below a width or above it, so never on tablets alone, nor on all three. */
export function toggleHidden(was: Tier[], tier: Tier): Tier[] {
  if (was.includes(tier)) {
    const rest = was.filter((t) => t !== tier);
    return rest.join() === 'tablet' ? [] : rest;
  }
  if (tier === 'tablet') return was.includes('desktop') ? ['tablet', 'desktop'] : ['mobile', 'tablet'];
  const other = tier === 'mobile' ? 'desktop' : 'mobile';
  return was.includes(other) ? [tier] : [...was, tier];
}

const NAMES: Record<Tier, string> = { mobile: 'phones', tablet: 'tablets', desktop: 'desktop' };
export const hiddenLabel = (tiers: Tier[]) => tiers.map((t) => NAMES[t]).join(' and ');
