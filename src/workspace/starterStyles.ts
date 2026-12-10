/**
 * Text styles the shared Library starts with: the type scale of the Nest
 * retirement emails (`fs-32` … `fs-12`, the class names their production
 * HTML uses), in Arial like those emails. Desktop-first like those emails:
 * Desktop sizes inline (what Outlook shows), smaller Tablet/Mobile values.
 * Edit or delete them like any other text style.
 */
import type { Preset } from '../library/context';

/** The Nest palette of the production retirement emails. */
export const NEST = {
  navy: '#28465f',
  primary: '#295a76',
  body: '#303940',
  link: '#035ea5',
  pink: '#f8e7e7',
  lightBlue: '#e8f1f9',
  tint: '#f4f6f7',
  footer: '#20384c',
  orange: '#e66e00',
  muted: '#5a7386',
};

export const ARIAL = 'Arial, Helvetica, sans-serif';

/** A desktop-first text style: `attrs` are Desktop (inlined, Outlook), Tablet and Mobile override them. */
const text = (name: string, attrs: Record<string, string>, tiers?: Preset['tiers']): Preset => ({
  name,
  kind: 'text',
  mode: 'desktop-first',
  attrs,
  ...(tiers ? { tiers } : {}),
});

export const STARTER_TEXT_STYLES: Preset[] = [
  // Hero title: 32/40 desktop, 28/36 tablet, 24/36 mobile.
  text(
    'fs-32',
    { 'font-family': ARIAL, 'font-weight': 'bold', 'font-size': '32px', 'line-height': '40px', color: NEST.navy },
    { tablet: { 'font-size': '28px', 'line-height': '36px' }, mobile: { 'font-size': '24px', 'line-height': '36px' } },
  ),
  // Section headings: 24/32, 20/30 below desktop.
  text('fs-24', { 'font-family': ARIAL, 'font-weight': 'bold', 'font-size': '24px', 'line-height': '32px', color: NEST.navy }, { tablet: { 'font-size': '20px', 'line-height': '30px' } }),
  // Footer copy on the dark footer: 20/30, 18/30 below desktop.
  text('fs-20', { 'font-family': ARIAL, 'font-weight': 'normal', 'font-size': '20px', 'line-height': '30px', color: '#ffffff' }, { tablet: { 'font-size': '18px', 'line-height': '30px' } }),
  // Footer headings: 20/25, 18/30 below desktop.
  text('fs-20-25', { 'font-family': ARIAL, 'font-weight': 'bold', 'font-size': '20px', 'line-height': '25px', color: '#ffffff' }, { tablet: { 'font-size': '18px', 'line-height': '30px' } }),
  // Body copy: 18/28, 16/24 below desktop.
  text('fs-18', { 'font-family': ARIAL, 'font-weight': 'normal', 'font-size': '18px', 'line-height': '28px', color: NEST.body }, { tablet: { 'font-size': '16px', 'line-height': '24px' } }),
  // Legal small print: 14/20, 12/16 below desktop.
  text('fs-12', { 'font-family': ARIAL, 'font-weight': 'normal', 'font-size': '14px', 'line-height': '20px', color: NEST.muted }, { tablet: { 'font-size': '12px', 'line-height': '16px' } }),
  // Button labels.
  text('cta', { 'font-family': ARIAL, 'font-weight': 'bold', 'font-size': '16px', 'line-height': '24px' }),
];
