/** Small pictures of the painted artworks, for the picker: these are in the app. */
import type { PaintedArtId } from './painted';
import linocut from './thumbs/linocut.webp';
import papercut from './thumbs/papercut.webp';
import delft from './thumbs/delft.webp';
import bear from './thumbs/bear.webp';
import meadow from './thumbs/meadow.webp';
import hillsDay from './thumbs/hills-day.webp';
import hillsNight from './thumbs/hills-night.webp';
import garden from './thumbs/garden.webp';
import pixel from './thumbs/pixel.webp';

export const ART_THUMBS: Record<PaintedArtId, string> = { linocut, papercut, delft, bear, meadow, 'hills-day': hillsDay, 'hills-night': hillsNight, garden, pixel };
