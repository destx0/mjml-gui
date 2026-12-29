/**
 * The painted artworks (written by tools/foot-art/pack.py). They are not in the
 * app: each is downloaded once, when it is chosen or with "Download all", and
 * kept in this browser (./download). A leaf module: the preferences read it.
 */
export const PAINTED_ARTS = [
  { id: 'linocut', label: 'Linocut', hint: 'A snowy village, black and cream', file: 'linocut.536446ea.webp', bytes: 232312 },
  { id: 'papercut', label: 'Cut paper', hint: 'Balloons over paper hills', file: 'papercut.a19c6295.webp', bytes: 69844 },
  { id: 'delft', label: 'Delft tiles', hint: 'A canal, painted in blue on tiles', file: 'delft.ee18ef7c.webp', bytes: 204782 },
  { id: 'bear', label: 'Rainy walk', hint: 'A girl, a bear and one umbrella', file: 'bear.eadf3899.webp', bytes: 254520 },
  { id: 'meadow', label: 'Kite meadow', hint: 'Wildflowers from dusk into night', file: 'meadow.6dc921d0.webp', bytes: 165552 },
  { id: 'hills-day', label: 'Soft hills, day', hint: 'Lilac grass and a walker', file: 'hills-day.9bb0eb2c.webp', bytes: 217762 },
  { id: 'hills-night', label: 'Soft hills, night', hint: 'Amber grass and a lantern', file: 'hills-night.48142ee9.webp', bytes: 314378 },
  { id: 'garden', label: 'Water garden', hint: 'A teahouse by a lily pond', file: 'garden.6c7b023b.webp', bytes: 267076 },
  { id: 'pixel', label: 'Pixel street', hint: 'Shops on a rainy night', file: 'pixel.e719daa8.webp', bytes: 10268 },
] as const;
export type PaintedArtId = (typeof PAINTED_ARTS)[number]['id'];
