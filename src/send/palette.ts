/** Send test in the command palette: its emails are the files, its buttons the commands. */
import { isCompatGuideOpen } from '../compat/guideState';
import { PaletteItem, providePlace } from '../core/palette';
import { bind } from '../palette/catalog';
import { askStep } from '../palette/steps';

export interface SendActions {
  emails: () => { id: string; name: string; detail?: string; open: boolean; show: () => unknown; toggle: () => unknown; ticked: boolean }[];
  /** `ready`: Send would do something. */
  ready: () => boolean;
  send: () => unknown;
  add: () => unknown;
  folder: { pick: () => unknown; rescan: () => unknown; close: () => unknown; name: () => string | null };
  /** Addresses remembered, and the ones chosen. */
  people: () => { address: string; name: string }[];
  to: () => string[];
  addTo: (typed: string) => unknown;
  removeTo: (address: string) => unknown;
  tickAll: () => unknown;
  tickNone: () => unknown;
  view: { now: () => 'source' | 'preview'; set: (v: 'source' | 'preview') => unknown };
  close: () => unknown;
}

export function provideSendPlace(act: SendActions): () => void {
  const files = () =>
    act.emails().map(
      (e): PaletteItem => ({
        id: `eml:${e.id}`,
        title: e.name,
        detail: e.detail,
        icon: 'mail',
        group: 'Emails to send',
        checked: e.open,
        run: e.show,
        actions: () => [
          { id: 'show', title: 'Show it', icon: 'mail', run: e.show },
          { id: 'tick', title: e.ticked ? 'Untick it' : 'Tick it to send', icon: 'check', run: e.toggle },
        ],
      }),
    );
  const commands = () => {
    const to = act.to();
    const has = (a: string) => to.some((t) => t.toLowerCase() === a.toLowerCase());
    const folder = act.folder.name();
    return bind({
      'send.go': act.ready() && { detail: to.length ? `to ${to.join(', ')}` : undefined, run: act.send },
      'send.to': {
        value: to.length ? `${to.length} chosen` : 'Nobody yet',
        step: () =>
          askStep({
            title: 'Send to',
            placeholder: 'An address, or pick below',
            verb: 'Add',
            check: (t) => (/@[^\s@]+\.[^\s@]+/.test(t) ? '' : 'A whole email address'),
            run: act.addTo,
            extra: act
              .people()
              .concat(to.filter((a) => !act.people().some((p) => p.address.toLowerCase() === a.toLowerCase())).map((address) => ({ address, name: '' })))
              .map((p): PaletteItem => ({ id: `to:${p.address}`, title: p.name || p.address, detail: p.name ? p.address : undefined, icon: 'mail', checked: has(p.address), value: has(p.address) ? 'On' : undefined, keep: true, run: () => (has(p.address) ? act.removeTo(p.address) : act.addTo(p.address)) })),
          }),
      },
      'send.add': act.add,
      'send.folder': act.folder.pick,
      'send.refresh': !!folder && { detail: folder, run: act.folder.rescan },
      'send.closeFolder': !!folder && { detail: folder, run: act.folder.close },
      'send.all': act.emails().length > 1 && act.tickAll,
      'send.none': act.emails().some((e) => e.ticked) && act.tickNone,
      'send.view': {
        value: act.view.now() === 'preview' ? 'Preview' : 'Source',
        step: () => ({
          title: 'Show the message as',
          items: () => (['preview', 'source'] as const).map((v): PaletteItem => ({ id: `view:${v}`, title: v === 'source' ? 'Source' : 'Preview', icon: v === 'source' ? 'code' : 'eye', checked: act.view.now() === v, run: () => act.view.set(v) })),
        }),
      },
      'send.close': act.close,
    });
  };
  return providePlace({ id: 'send', priority: 80, active: () => !isCompatGuideOpen(), commands, files });
}
