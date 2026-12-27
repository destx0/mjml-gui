/** The release log in the command palette: its versions are what `@` finds. */
import { PaletteItem, providePlace } from '../core/palette';
import { bind } from '../palette/catalog';
import { RELEASES } from './data';
import { longDate, releaseId } from './search';

export function provideReleasesPlace(act: { show: (id: string) => unknown; close: () => unknown }): () => void {
  const symbols = () =>
    RELEASES.map(
      (r): PaletteItem => ({
        id: `release:${releaseId(r)}`,
        title: r.early ? r.title : `v${r.version} ${r.title}`,
        detail: longDate(r.date),
        icon: 'release',
        run: () => act.show(releaseId(r)),
      }),
    );
  return providePlace({ id: 'releases-page', priority: 76, active: () => true, commands: () => bind({ 'app.close': () => act.close() }), symbols, symbolsHint: 'Go to a version: 1.60, Outlook, dragging…' });
}
