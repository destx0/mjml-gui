/** Compatibility: any HTML or CSS feature looked up from anywhere, and what the code warns about. */
import { compatData, loadCompat, searchFeatures } from '../../compat/data';
import { isCompatGuideOpen, leaveCompatGuide, openGuide } from '../../compat/guideState';
import { compatSettings, setCompatSettings } from '../../compat/settings';
import { LEVELS } from '../../compat/ui';
import { PaletteItem, PaletteStep, providePlace } from '../../core/palette';
import type { Route } from '../../workspace/router';
import { bind } from '../catalog';

export function provideCompat(go: (route: Route) => unknown, inEmail: () => boolean): () => void {
  const show = (slug: string) => (isCompatGuideOpen() ? openGuide()!.go({ slug, tab: 'features', query: '' }) : go({ view: 'guide', slug, tab: 'features', query: '' }));
  const row = (f: { slug: string; title: string; category: string }): PaletteItem => ({ id: `feature:${f.slug}`, title: f.title, detail: f.category, icon: 'guide', run: () => show(f.slug) });
  const featureStep = (): PaletteStep => ({
    title: 'Look up a feature',
    placeholder: 'border-radius, flex, <video>…',
    filtered: true,
    items: async (query) => {
      const { features } = compatData() || (await loadCompat());
      return (query.trim() ? searchFeatures(query) : features).slice(0, 200).map(row);
    },
  });
  const commands = () => {
    const level = compatSettings().level;
    return bind({
      'compat.feature': { step: featureStep },
      'compat.email': (inEmail() || isCompatGuideOpen()) && (() => (isCompatGuideOpen() ? openGuide()!.go({ slug: '', tab: 'email', query: '' }) : go({ view: 'guide', slug: '', tab: 'email', query: '' }))),
      'compat.all': isCompatGuideOpen() && (() => openGuide()!.go({ slug: '', tab: 'features', query: '' })),
      'compat.level': {
        value: LEVELS.filter((l) => l[0] === level)[0]?.[1],
        step: () => ({ title: 'Warnings in code', items: () => LEVELS.map(([id, title, detail]): PaletteItem => ({ id: `level:${id}`, title, detail, icon: 'alert', checked: compatSettings().level === id, run: () => setCompatSettings({ level: id }) })) }),
      },
      'app.close': isCompatGuideOpen() && (() => leaveCompatGuide()),
    });
  };
  const offs = [
    providePlace({ id: 'compat', priority: 3, active: () => true, commands }),
    // On its page: @ goes through the features.
    providePlace({ id: 'compat-page', priority: 75, active: isCompatGuideOpen, symbols: async () => (compatData() || (await loadCompat())).features.map(row), symbolsHint: 'Go to a feature: border-radius, flex…' }),
  ];
  return () => offs.forEach((off) => off());
}
