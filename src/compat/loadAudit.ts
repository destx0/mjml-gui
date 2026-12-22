import { lazy } from '../core/lazy';

/** The checks of a compiled email (htmlAudit.ts, with the entity tables it needs), loaded on first use. */
export const loadHtmlAudit = lazy(() => import('./htmlAudit'));
