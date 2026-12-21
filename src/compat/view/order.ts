import type { CompatFeature, SupportCode, SupportEntry, Tier } from '../data';

export type Category = 'all' | 'css' | 'html' | 'image' | 'others';
export const CATEGORY_LABEL: Record<Category, string> = { all: 'Any type', css: 'CSS', html: 'HTML', image: 'Images', others: 'Other' };

/** Fails first, then partly, works, untested; within each, web before apps before desktop. */
const CODE_ORDER: Record<SupportCode, number> = { n: 0, a: 1, y: 2, u: 3 };
const PLATFORM_ORDER = ['desktop-webmail', 'webmail', 'mobile-webmail', 'outlook-com', 'ios', 'android', 'macos', 'windows', 'windows-mail', 'desktop-app'];
const platRank = (p: string) => PLATFORM_ORDER.indexOf(p) + 1 || 99;
export const bySupport = (a: SupportEntry, b: SupportEntry) => CODE_ORDER[a.code] - CODE_ORDER[b.code] || platRank(a.platform) - platRank(b.platform);

/** A–Z, ignoring the `<`, `@` and `:` that lead tag and rule names. */
export const sortKey = (f: CompatFeature) => f.title.replace(/^[<@:]+/, '').toLowerCase();

export type GuideTab = 'features' | 'email';
/** The page's filters (remembered while the app runs). */
export interface GuideState {
  query: string;
  category: Category;
  tier: Tier | '';
  breaks: string;
  tab: GuideTab;
}
export interface GuideOpen {
  slug?: string;
  tab?: GuideTab;
  query?: string;
}
