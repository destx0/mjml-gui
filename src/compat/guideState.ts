/**
 * Whether the Compatibility page is open, and how to close it: its own module,
 * so the app menu (which the page's header uses) can ask without a cycle.
 */
export interface GuideOptions {
  slug?: string;
  tab?: 'features' | 'email';
  query?: string;
}

export interface GuidePlace {
  /** Feature the user picked or opened ('' while showing the first result). */
  slug: string;
  tab: 'features' | 'email';
  query: string;
}

export interface OpenGuide {
  close: (silent?: boolean) => void;
  go: (opts: GuideOptions) => void;
}

let open: OpenGuide | null = null;

export const openGuide = () => open;
export const setOpenGuide = (next: OpenGuide | null) => (open = next);

/** Close the guide without announcing it (the app's router already moved on). */
export const closeCompatGuide = () => open?.close(true);
/** Close the guide as the user would (the router follows), e.g. the app menu's Projects. */
export const leaveCompatGuide = () => open?.close(false);
export const isCompatGuideOpen = () => open !== null;
