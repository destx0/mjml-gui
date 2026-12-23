import data from '../../src/compat/caniemail-data.json';
import { familyIcon } from '../../src/compat/familyIcons';

describe('compatibility: client icons', () => {
  test('every client family caniemail tracks has a real icon', () => {
    const missing = Object.keys(data.families).filter((fam) => !/^<(img|svg)\b/.test(familyIcon(fam).trim()));
    expect(missing).toEqual([]);
  });
  test('an unknown family has none (the page shows its letter)', () => {
    expect(familyIcon('nope')).toBe('');
  });
});
