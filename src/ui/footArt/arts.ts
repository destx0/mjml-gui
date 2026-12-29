import { PAINTED_ARTS, type PaintedArtId } from './painted';

/** The artworks drawn in the theme's colours (Settings → Appearance → Artwork). A leaf module: the preferences read it. */
export const FOOT_ARTS = [
  { id: 'valley', label: 'Mail valley' },
  { id: 'camp', label: 'Camp' },
  { id: 'lake', label: 'Autumn lake' },
  { id: 'hills', label: 'Kite hills' },
  { id: 'harbour', label: 'Harbour' },
  { id: 'town', label: 'Old town' },
] as const;
export type FootArtId = (typeof FOOT_ARTS)[number]['id'];
/** All of them: the drawn ones, then the painted ones (downloaded when chosen). */
export const ALL_ARTS: readonly { id: FootArtId | PaintedArtId; label: string }[] = [...FOOT_ARTS, ...PAINTED_ARTS];
export type FootArtChoice = 'off' | FootArtId | PaintedArtId;
export const paintedArt = (id: FootArtChoice) => PAINTED_ARTS.find((a) => a.id === id);
