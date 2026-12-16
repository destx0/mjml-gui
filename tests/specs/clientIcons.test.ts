import { clientGroupIcon, clientIcon } from '../../src/clientPreview/clientIcons';
import { CLIENT_GROUPS } from '../../src/clientPreview/clients';

describe('client icons', () => {
  test('every client group has an icon', () => {
    for (const group of CLIENT_GROUPS) expect(clientGroupIcon(group, 'x')).toMatch(/class="x"/);
    expect(clientGroupIcon('Nope')).toBe('');
  });

  test('colour logos are images, one-colour logos follow the text colour', () => {
    expect(clientGroupIcon('Outlook')).toMatch(/^<img [^>]*src="data:image\/svg\+xml,/);
    expect(clientGroupIcon('Gmail')).toMatch(/^<img /);
    for (const group of ['Apple Mail', 'AOL']) {
      const html = clientGroupIcon(group, 'x');
      expect(html).toMatch(/^<svg class="x" fill="currentColor" aria-hidden="true"/);
      expect(html).not.toMatch(/<script|\son\w+=/i);
    }
    const yahoo = clientIcon({ group: 'Yahoo' }, 'y');
    expect(yahoo).toBe(clientGroupIcon('Yahoo', 'y'));
    expect(yahoo).toContain('style="color:var(--mj-brand-yahoo,#6001d2)"');
    expect(yahoo).not.toMatch(/#5f01d1/i);
  });
});
