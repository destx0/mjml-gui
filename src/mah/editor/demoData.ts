/**
 * The demo email's data: its web fonts (the project's `fonts.json`) and the
 * sample data scenarios for Preview with data (`Retirement.data.json`).
 */
import type { WebFont } from '../../webFonts';

/**
 * The demo project's web fonts (its `fonts.json`): the brand's Hurme,
 * served by the app from `fonts/hurme/` when those (licensed, untracked)
 * files are there. Projects list their own fonts; nothing is global.
 */
export const DEMO_FONTS: WebFont[] = [
  {
    family: 'Hurme Geometric Sans 4',
    fallback: 'Mulish, Arial, sans-serif',
    faces: [
      { url: 'fonts/hurme/HurmeGeometricSans4-Regular.woff2', weight: 400 },
      { url: 'fonts/hurme/HurmeGeometricSans4-Bold.woff2', weight: 700 },
    ],
  },
  {
    family: 'Hurme Geometric Sans 3',
    fallback: 'Mulish, Arial, sans-serif',
    faces: [
      { url: 'fonts/hurme/HurmeGeometricSans3-Regular.woff2', weight: 400 },
      { url: 'fonts/hurme/HurmeGeometricSans4-Bold.woff2', weight: 700 },
    ],
  },
];

/** Values every scenario shares (flags come as strings, as Java hands them over). */
const member = {
  addresseeFirstName: 'Asha',
  fundVal: '48,250.00',
  valuationDate: '1 December 2026',
  fundVal25per: '12,062.50',
  fundVal75per: '36,187.50',
  savingsPot: '32,400.00',
  savingsPot25per: '8,100.00',
  savingsPot75per: '24,300.00',
  flexibleIncomePot: '15,850.00',
  memIRD: '21 January 2027',
  currentFundName: 'Nest 2027 Retirement Date Fund',
  dateofMemBdaySPA: '14 March 2028',
  mem75BirthDate: '14 March 2036',
  mem105BirthDate: '14 March 2066',
  ifMemRegistered: 'true',
  ifSavingsPotGreaterThanZero: 'true',
  ifMemberInFad: 'false',
  isFundVlZero: 'false',
  potValLs5k: 'false',
  ifNGRF: 'false',
  memAgeLs104n6: 'true',
  condn1: 'false',
  condn2: 'false',
  condn3: 'false',
  condn4: 'false',
  condn5: 'false',
  condn6: 'false',
  condn7: 'false',
  condn8: 'false',
};

const scenarios = {
  'Registered + FAD': { ...member, ifMemberInFad: 'true' },
  'Registered + Standard': { ...member, addresseeFirstName: 'Tom', condn1: 'true', condn2: 'true' },
  'Unregistered + Standard': { ...member, addresseeFirstName: 'Priya', ifMemRegistered: 'false', potValLs5k: 'true', condn4: 'true' },
  'Unregistered + Zero Pot': {
    ...member,
    addresseeFirstName: 'Sam',
    ifMemRegistered: 'false',
    ifSavingsPotGreaterThanZero: 'false',
    isFundVlZero: 'true',
    fundVal: '0.00',
    fundVal25per: '0.00',
    fundVal75per: '0.00',
  },
};

/** Sample data scenarios for Preview with data (`Welcome.data.json`). */
export const DEMO_DATA = `${JSON.stringify({ $active: 'Registered + FAD', $scenarios: scenarios }, null, 2)}\n`;
