/** The Inspector's own commands: the same in the editor and Studio. `show` opens it. */
import type { PaletteItem } from '../../core/palette';
import { type InspectTab, inspectPrefs } from '../../inspect/prefs';
import { flip } from '../catalog';

export function inspectCommands(show: () => void): Record<string, Partial<PaletteItem>> {
  const now = inspectPrefs.get();
  const tab = (id: InspectTab) => flip(!now.devtools && now.tab === id, () => (inspectPrefs.set({ tab: id, devtools: false }), show()));
  return {
    'inspect.styles': tab('styles'),
    'inspect.why': tab('why'),
    'inspect.only': flip(now.only, () => void inspectPrefs.set({ only: !now.only })),
    'inspect.devtools': flip(now.devtools, () => (inspectPrefs.set({ devtools: !now.devtools }), show())),
  };
}
