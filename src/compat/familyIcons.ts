/**
 * The real, full-colour icon of every client family caniemail tracks, bundled
 * so the page works offline. Outlook, Gmail and Yahoo are the emulators' own
 * logos; the others are the app icons (stores, dashboardicons.com, Simple
 * Icons), 96px so they stay sharp at up to 32px on dense screens.
 */
import { clientGroupIcon } from '../clientPreview/clientIcons';
import aol from './icons/aol.webp';
import appleMail from './icons/apple-mail.webp';
import fastmail from './icons/fastmail.webp';
import freeFr from './icons/free-fr.webp';
import gmx from './icons/gmx.webp';
import hey from './icons/hey.webp';
import ionos from './icons/ionos-1and1.webp';
import laposte from './icons/laposte.webp';
import mailRu from './icons/mail-ru.webp';
import orange from './icons/orange.webp';
import protonmail from './icons/protonmail.webp';
import rainloop from './icons/rainloop.webp';
import samsung from './icons/samsung-email.webp';
import sfr from './icons/sfr.webp';
import tOnline from './icons/t-online-de.webp';
import thunderbird from './icons/thunderbird.webp';
import webDe from './icons/web-de.webp';
import wpPl from './icons/wp-pl.webp';

const IMAGES: Record<string, string> = {
  aol,
  'apple-mail': appleMail,
  fastmail,
  'free-fr': freeFr,
  gmx,
  hey,
  'ionos-1and1': ionos,
  laposte,
  'mail-ru': mailRu,
  orange,
  protonmail,
  rainloop,
  'samsung-email': samsung,
  sfr,
  't-online-de': tOnline,
  thunderbird,
  'web-de': webDe,
  'wp-pl': wpPl,
};
const EMULATOR_GROUP: Record<string, string> = { outlook: 'Outlook', gmail: 'Gmail', yahoo: 'Yahoo' };
const image = (url: string) => `<img src="${url}" alt="" aria-hidden="true" draggable="false">`;

/** A client family's icon as HTML, or '' for a family without one. */
export function familyIcon(family: string): string {
  if (EMULATOR_GROUP[family]) return clientGroupIcon(EMULATOR_GROUP[family], 'family-icon');
  return IMAGES[family] ? image(IMAGES[family]) : '';
}
