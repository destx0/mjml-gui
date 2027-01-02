/**
 * Bidirectional Route <-> ViewTarget mapping for URL sync & first-run migration.
 */
import type { Route } from '../router';
import { LIBRARY_ID } from '../workspace';
import type { ViewTarget } from './model';

/** Convert an app `Route` to a `ViewTarget` (null for non-tab routes like `home` or `settings`). */
export function routeToTarget(route: Route, rootId?: string): ViewTarget | null {
  switch (route.view) {
    case 'project':
      if (route.project === LIBRARY_ID) {
        return {
          kind: 'library',
          ...(rootId ? { root: rootId } : {}),
          ...(route.file?.kind === 'component' ? { file: { kind: 'component', name: route.file.name } } : {}),
        };
      }
      return {
        kind: 'email',
        ...(rootId ? { root: rootId } : {}),
        project: route.project,
        ...(route.file ? { file: { kind: route.file.kind, name: route.file.name } } : {}),
      };
    case 'studio':
      return { kind: 'studio', ...(route.mode ? { mode: route.mode } : {}) };
    case 'guide':
      return {
        kind: 'compat',
        tab: route.tab,
        ...(route.slug ? { slug: route.slug } : {}),
        ...(route.query ? { query: route.query } : {}),
      };
    case 'png':
      return { kind: 'png' };
    case 'forensics':
      return { kind: 'forensics' };
    case 'final':
      return { kind: 'final' };
    case 'review':
      return { kind: 'review' };
    case 'send':
      return { kind: 'send' };
    case 'releases':
      return { kind: 'releases' };
    case 'home':
    case 'settings':
      return null;
  }
}

/** Convert a `ViewTarget` back to an app `Route` for URL sync. */
export function targetToRoute(target: ViewTarget): Route {
  switch (target.kind) {
    case 'email':
      return { view: 'project', project: target.project, file: target.file };
    case 'library':
      return { view: 'project', project: LIBRARY_ID, file: target.file };
    case 'studio':
      return { view: 'studio', ...(target.mode === 'split' ? { mode: 'split' } : {}) };
    case 'checker':
      return { view: 'studio' };
    case 'compat':
      return { view: 'guide', tab: target.tab ?? 'features', slug: target.slug ?? '', query: target.query ?? '' };
    case 'png':
      return { view: 'png' };
    case 'forensics':
      return { view: 'forensics' };
    case 'final':
      return { view: 'final' };
    case 'review':
      return { view: 'review' };
    case 'send':
      return { view: 'send' };
    case 'releases':
      return { view: 'releases' };
  }
}
