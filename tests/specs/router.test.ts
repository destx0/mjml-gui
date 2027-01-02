import { parseRoute, routePath, Route } from '../../src/workspace/router';

describe('app routes', () => {
  const cases: [string, Route][] = [
    ['/projects', { view: 'home' }],
    ['/projects/acme-news', { view: 'project', project: 'acme-news', file: undefined }],
    ['/projects/acme-news/emails/Spring%20sale%20v1.2', { view: 'project', project: 'acme-news', file: { kind: 'email', name: 'Spring sale v1.2' } }],
    ['/projects/acme-news/components/Footer', { view: 'project', project: 'acme-news', file: { kind: 'component', name: 'Footer' } }],
    ['/library', { view: 'project', project: '_library', file: undefined }],
    ['/library/components/Pricing%20card', { view: 'project', project: '_library', file: { kind: 'component', name: 'Pricing card' } }],
    ['/compatibility', { view: 'guide', tab: 'features', slug: '', query: '' }],
    ['/compatibility/css-gap', { view: 'guide', tab: 'features', slug: 'css-gap', query: '' }],
    ['/compatibility/this-email', { view: 'guide', tab: 'email', slug: '', query: '' }],
    ['/compatibility/this-email/html-video', { view: 'guide', tab: 'email', slug: 'html-video', query: '' }],
    ['/send', { view: 'send' }],
    ['/studio', { view: 'studio' }],
    ['/png', { view: 'png' }],
    ['/forensics', { view: 'forensics' }],
    ['/final-touch', { view: 'final' }],
    ['/review', { view: 'review' }],
    ['/review/c268308f88', { view: 'review', id: 'c268308f88' }],
    ['/releases', { view: 'releases' }],
    ['/settings', { view: 'settings' }],
    ['/settings/editor', { view: 'settings', section: 'editor' }],
    ['/settings/appearance', { view: 'settings', section: 'appearance' }],
  ];

  test.each(cases)('%s round-trips', (path, route) => {
    expect(parseRoute(path)).toEqual(route);
    expect(routePath(route)).toBe(path);
  });

  test('/changelog opens the release log, under its own address', () => {
    expect(parseRoute('/changelog')).toEqual({ view: 'releases' });
    expect(routePath(parseRoute('/changelog'))).toBe('/releases');
    expect(parseRoute('/releases/')).toEqual({ view: 'releases' });
    expect(parseRoute('/releases/old')).toEqual({ view: 'home' });
  });

  test('guide search lives in ?q=', () => {
    const route = parseRoute('/compatibility', '?q=%3Cvideo%3E%20rem');
    expect(route).toEqual({ view: 'guide', tab: 'features', slug: '', query: '<video> rem' });
    expect(routePath(route)).toBe('/compatibility?q=%3Cvideo%3E%20rem');
  });

  test('the old /can-i-email address still opens the page, under its new name', () => {
    const route = parseRoute('/can-i-email/this-email/css-gap');
    expect(route).toEqual({ view: 'guide', tab: 'email', slug: 'css-gap', query: '' });
    expect(routePath(route)).toBe('/compatibility/this-email/css-gap');
  });

  test('the old /check, /tools and /minify addresses open Studio (/minify in Split)', () => {
    for (const old of ['/check', '/tools']) {
      expect(parseRoute(old)).toEqual({ view: 'studio' });
      expect(routePath(parseRoute(old))).toBe('/studio');
    }
    expect(parseRoute('/minify')).toEqual({ view: 'studio', mode: 'split' });
    expect(routePath(parseRoute('/minify'))).toBe('/studio');
  });

  test('a bare / parses as home (the app opens Studio there on load)', () => {
    expect(parseRoute('/')).toEqual({ view: 'home' });
  });

  test('unknown addresses and half paths fall back', () => {
    expect(parseRoute('/nope/here')).toEqual({ view: 'home' });
    expect(parseRoute('/projects')).toEqual({ view: 'home' });
    expect(parseRoute('/send/extra')).toEqual({ view: 'home' });
    expect(parseRoute('/png/extra')).toEqual({ view: 'home' });
    expect(parseRoute('/projects/acme/emails')).toEqual({ view: 'project', project: 'acme', file: undefined });
    expect(parseRoute('/projects/acme/weird/x')).toEqual({ view: 'project', project: 'acme', file: undefined });
    expect(parseRoute('/projects/%E0%A4%A')).toEqual({ view: 'project', project: '%E0%A4%A', file: undefined });
  });

  test('names with slashes stay one segment', () => {
    const route: Route = { view: 'project', project: 'p', file: { kind: 'email', name: 'A/B' } };
    expect(routePath(route)).toBe('/projects/p/emails/A%2FB');
    expect(parseRoute(routePath(route))).toEqual(route);
  });
});
