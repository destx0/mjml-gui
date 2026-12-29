/** The artworks there are (Settings → Appearance → Artwork). A leaf module: the preferences read it. */
export const FOOT_ARTS = [
  { id: 'valley', label: 'Mail valley' },
  { id: 'camp', label: 'Camp' },
  { id: 'lake', label: 'Autumn lake' },
  { id: 'hills', label: 'Kite hills' },
  { id: 'harbour', label: 'Harbour' },
  { id: 'town', label: 'Old town' },
] as const;
export type FootArtId = (typeof FOOT_ARTS)[number]['id'];
export type FootArtChoice = 'off' | FootArtId;
