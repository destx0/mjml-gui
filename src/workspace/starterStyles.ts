/**
 * Text styles the shared Library starts with: Hurme headings and Mulish
 * body copy (the fonts the app ships), sized mobile-first with larger
 * Tablet/Desktop values. Edit or delete them like any other text style.
 */
import type { Preset } from '../library/context';

const HURME = "'Hurme Geometric Sans 4', Mulish, Arial, sans-serif";
const MULISH = 'Mulish, Arial, Helvetica, sans-serif';
const NAVY = '#28465f';
const BODY = '#3c3c3c';

const text = (name: string, attrs: Record<string, string>, tiers?: Preset['tiers']): Preset => ({ name, kind: 'text', attrs, ...(tiers ? { tiers } : {}) });

export const STARTER_TEXT_STYLES: Preset[] = [
  text(
    'heading-1',
    { 'font-family': HURME, 'font-weight': 'bold', 'font-size': '28px', 'line-height': '34px', color: NAVY },
    { tablet: { 'font-size': '32px', 'line-height': '40px' }, desktop: { 'font-size': '36px', 'line-height': '44px' } },
  ),
  text(
    'heading-2',
    { 'font-family': HURME, 'font-weight': 'bold', 'font-size': '22px', 'line-height': '28px', color: NAVY },
    { tablet: { 'font-size': '24px', 'line-height': '30px' }, desktop: { 'font-size': '28px', 'line-height': '34px' } },
  ),
  text('heading-3', { 'font-family': HURME, 'font-weight': 'bold', 'font-size': '18px', 'line-height': '24px', color: NAVY }, { tablet: { 'font-size': '20px', 'line-height': '26px' } }),
  text('body', { 'font-family': MULISH, 'font-weight': 'normal', 'font-size': '16px', 'line-height': '24px', color: BODY }),
  text('small', { 'font-family': MULISH, 'font-weight': 'normal', 'font-size': '13px', 'line-height': '20px', color: BODY }),
  text('button', { 'font-family': HURME, 'font-weight': 'bold', 'font-size': '16px', 'line-height': '20px' }),
];
