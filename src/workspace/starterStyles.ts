/**
 * Text styles the shared Library starts with: the type scale of the Nest
 * retirement emails (`fs-32` … `fs-12`, the class names their production
 * HTML uses), in Arial like those emails. Sized mobile-first with larger
 * Tablet/Desktop values. Edit or delete them like any other text style.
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

const text = (name: string, attrs: Record<string, string>, tiers?: Preset['tiers']): Preset => ({ name, kind: 'text', attrs, ...(tiers ? { tiers } : {}) });

export const STARTER_TEXT_STYLES: Preset[] = [
  // Hero title: 24/36 mobile, 28/36 tablet, 32/40 desktop.
  text(
    'fs-32',
    { 'font-family': ARIAL, 'font-weight': 'bold', 'font-size': '24px', 'line-height': '36px', color: NEST.navy },
    { tablet: { 'font-size': '28px', 'line-height': '36px' }, desktop: { 'font-size': '32px', 'line-height': '40px' } },
  ),
  // Section headings: 20/30, 24/32 on desktop.
  text('fs-24', { 'font-family': ARIAL, 'font-weight': 'bold', 'font-size': '20px', 'line-height': '30px', color: NEST.navy }, { desktop: { 'font-size': '24px', 'line-height': '32px' } }),
  // Footer copy on the dark footer: 18/30, 20/30 on desktop.
  text('fs-20', { 'font-family': ARIAL, 'font-weight': 'normal', 'font-size': '18px', 'line-height': '30px', color: '#ffffff' }, { desktop: { 'font-size': '20px', 'line-height': '30px' } }),
  // Footer headings: 18/30, 20/25 on desktop.
  text('fs-20-25', { 'font-family': ARIAL, 'font-weight': 'bold', 'font-size': '18px', 'line-height': '30px', color: '#ffffff' }, { desktop: { 'font-size': '20px', 'line-height': '25px' } }),
  // Body copy: 16/24, 18/28 on desktop.
  text('fs-18', { 'font-family': ARIAL, 'font-weight': 'normal', 'font-size': '16px', 'line-height': '24px', color: NEST.body }, { desktop: { 'font-size': '18px', 'line-height': '28px' } }),
  // Legal small print: 12/16, 14/20 on desktop.
  text('fs-12', { 'font-family': ARIAL, 'font-weight': 'normal', 'font-size': '12px', 'line-height': '16px', color: NEST.muted }, { desktop: { 'font-size': '14px', 'line-height': '20px' } }),
  // Button labels.
  text('cta', { 'font-family': ARIAL, 'font-weight': 'bold', 'font-size': '16px', 'line-height': '24px' }),
];
