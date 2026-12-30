/** Email forensics in the command palette: the emails opened are its files. */
import { isCompatGuideOpen } from '../compat/guideState';
import { type PaletteItem, providePlace } from '../core/palette';
import { bind, flip } from '../palette/catalog';
import type { Bench } from './bench.svelte';

export interface ForensicsActions {
  pick: () => unknown;
  paste: () => unknown;
  studio: () => unknown;
  mah: () => unknown;
  hasProject: () => boolean;
  headers: () => unknown;
  html: () => unknown;
  close: () => unknown;
}

export function provideForensicsPlace(bench: Bench, act: ForensicsActions): () => void {
  const files = () => bench.reports.map((r, i): PaletteItem => ({ id: `mail:${i}:${r.file}`, title: r.mail.subject || r.file, detail: r.file, icon: 'mail', group: 'Emails', checked: i === bench.at, run: () => bench.select(i) }));
  const commands = () => {
    const r = bench.cur;
    const n = bench.reports.length;
    return bind({
      'mail.open': act.pick,
      'mail.paste': act.paste,
      'mail.studio': !!r?.mail.html && act.studio,
      'mail.mah': !!r?.mail.html && act.hasProject() && act.mah,
      'mail.images': !!r?.trackers.hosts.length && flip(bench.images, () => (bench.images = !bench.images)),
      'mail.marks': !!r?.mail.html && flip(bench.marks, () => (bench.marks = !bench.marks)),
      'mail.headers': !!r?.mail.headers.length && act.headers,
      'mail.html': !!r?.mail.html && act.html,
      'mail.next': n > 1 && (() => bench.select((bench.at + 1) % n)),
      'mail.remove': !!r && { detail: r.file, run: () => bench.remove(bench.at) },
      'app.close': act.close,
    });
  };
  return providePlace({ id: 'forensics', priority: 70, active: () => !isCompatGuideOpen(), commands, files });
}
