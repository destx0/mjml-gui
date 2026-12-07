import { parseRoute, routePath, Route } from '../../src/workspace/router';

describe('app routes', () => {
  const cases: [string, Route][] = [
    ['/', { view: 'home' }],
    ['/projects/acme-news', { view: 'project', project: 'acme-news', file: undefined }],
    ['/projects/acme-news/emails/Spring%20sale%20v1.2', { view: 'project', project: 'acme-news', file: { kind: 'email', name: 'Spring sale v1.2' } }],
    ['/projects/acme-news/components/Footer', { view: 'project', project: 'acme-news', file: { kind: 'component', name: 'Footer' } }],
    ['/library', { view: 'project', project: '_library', file: undefined }],
    ['/library/components/Pricing%20card', { view: 'project', project: '_library', file: { kind: 'component', name: 'Pricing card' } }],
    ['/can-i-email', { view: 'guide', tab: 'features', slug: '', query: '' }],
    ['/can-i-email/css-gap', { view: 'guide', tab: 'features', slug: 'css-gap', query: '' }],
    ['/can-i-email/this-email', { view: 'guide', tab: 'email', slug: '', query: '' }],
    ['/can-i-email/this-email/html-video', { view: 'guide', tab: 'email', slug: 'html-video', query: '' }],
  ];

  test.each(cases)('%s round-trips', (path, route) => {
    expect(parseRoute(path)).toEqual(route);
    expect(routePath(route)).toBe(path);
  });

  test('guide search lives in ?q=', () => {
    const route = parseRoute('/can-i-email', '?q=%3Cvideo%3E%20rem');
    expect(route).toEqual({ view: 'guide', tab: 'features', slug: '', query: '<video> rem' });
    expect(routePath(route)).toBe('/can-i-email?q=%3Cvideo%3E%20rem');
  });

  test('unknown addresses and half paths fall back', () => {
    expect(parseRoute('/nope/here')).toEqual({ view: 'home' });
    expect(parseRoute('/projects')).toEqual({ view: 'home' });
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
