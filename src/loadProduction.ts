import { lazy } from './core/lazy';

/** production.ts (clean up, minify, plain text), loaded on first use. */
export const loadProduction = lazy(() => import('./production'));
