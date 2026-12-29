import fs from 'node:fs';
import { describe, expect, test } from 'vitest';

/** The tab's icon each page ends up with at `hostname`. */
function iconAt(page: string, hostname: string) {
  const html = fs.readFileSync(page, 'utf8');
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('favicon-local.svg'))!;
  const link = { href: '/favicon.svg' };
  new Function('location', 'document', script)({ hostname }, { querySelector: () => link });
  return link.href;
}

describe('the tab icon tells this computer from the hosted address', () => {
  test.each(['index.html', 'install/index.html', 'why/index.html'])('%s', (page) => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) expect(iconAt(page, host)).toBe('/favicon-local.svg');
    for (const host of ['mahmail.pugg.in', 'localhost.pugg.in']) expect(iconAt(page, host)).toBe('/favicon.svg');
  });
});
