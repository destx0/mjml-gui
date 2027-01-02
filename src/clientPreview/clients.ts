/**
 * The email clients the canvas can preview, as the Hyper Elements models draw
 * them (@hyper-elements/email-client-models). Widths, dark support and the
 * "approximate for HTML not built with Hyper Elements" list follow
 * @hyper-elements/email-clients (MIT): src/clients.ts, src/email-clients.ts.
 */

/** A client the models draw. */
export type ClientId = 'outlook' | 'outlook-com' | 'outlook-mac' | 'gmail' | 'gmail-app' | 'gmail-app-other' | 'apple-mail' | 'yahoo' | 'aol';

/** The models' own client: an iPhone variant draws with its own model. */
export type ModelClient = ClientId | 'apple-mail-ios' | 'gmail-app-ios';

export type Computer = 'windows' | 'mac';

export interface ClientVariant {
  /** `<client>`, `<client>.mac` or `<client>.iphone` (the hyper-elements preview ids), or our `<client>.wide` and `<client>.pane`. */
  id: string;
  client: ClientId;
  model: ModelClient;
  /** The client's family, for grouping: Outlook, Gmail, Apple Mail, Yahoo, AOL. */
  group: string;
  /** Full name, e.g. "Gmail app on iPhone". */
  name: string;
  /** Short name within its group, e.g. "iPhone app". */
  short: string;
  /** Webmail's reader: its fonts resolve the email's font stacks. */
  computer?: Computer;
  device: 'desktop' | 'phone';
  /** The width the client shows the email at (px). */
  width: number;
  /** It has a dark mode to draw. */
  dark: boolean;
  /** No model has measured that dark mode: it is ours (outlookDark.ts), and says so. */
  simulated?: boolean;
}

const v = (id: string, client: ClientId, group: string, name: string, short: string, device: 'desktop' | 'phone', width: number, dark: boolean, extra: Partial<ClientVariant> = {}): ClientVariant => ({
  id,
  client,
  model: client,
  group,
  name,
  short,
  device,
  width,
  dark,
  ...extra,
});

/** The width a webmail shows the email at in a window filling a wide screen (px). */
export const WIDESCREEN = 1440;

/** A webmail on a wide screen: the same model with more room. */
const wide = (client: ClientId, group: string, name: string, short: string, dark: boolean) => v(`${client}.wide`, client, group, name, short, 'desktop', WIDESCREEN, dark, { computer: 'windows' });

/** Outlook.com's message beside the list of messages, the usual view: narrow, though media queries still see the whole window (px). */
export const READING_PANE = 540;
/** Outlook.com darkens every email; the models draw it light. */
const OURS = { simulated: true };

/** Every preview, in menu order. */
export const CLIENT_VARIANTS: readonly ClientVariant[] = [
  v('outlook', 'outlook', 'Outlook', 'Classic Outlook (Windows)', 'Classic (Windows)', 'desktop', 820, true),
  v('outlook-com', 'outlook-com', 'Outlook', 'Outlook.com and new Outlook', 'Outlook.com (Windows)', 'desktop', 820, true, { computer: 'windows', ...OURS }),
  v('outlook-com.pane', 'outlook-com', 'Outlook', 'Outlook.com reading pane', 'Outlook.com (reading pane)', 'desktop', READING_PANE, true, { computer: 'windows', ...OURS }),
  v('outlook-com.mac', 'outlook-com', 'Outlook', 'Outlook.com on a Mac', 'Outlook.com (Mac)', 'desktop', 820, true, { computer: 'mac', ...OURS }),
  { ...wide('outlook-com', 'Outlook', 'Outlook.com on a wide screen', 'Outlook.com (widescreen)', true), ...OURS },
  v('outlook-mac', 'outlook-mac', 'Outlook', 'Outlook for Mac', 'Outlook for Mac', 'desktop', 820, true),
  v('gmail', 'gmail', 'Gmail', 'Gmail on the web (Windows)', 'Web (Windows)', 'desktop', 820, false, { computer: 'windows' }),
  v('gmail.mac', 'gmail', 'Gmail', 'Gmail on the web (Mac)', 'Web (Mac)', 'desktop', 820, false, { computer: 'mac' }),
  wide('gmail', 'Gmail', 'Gmail on the web, wide screen', 'Web (widescreen)', false),
  v('gmail-app', 'gmail-app', 'Gmail', 'Gmail app on Android', 'Android app', 'phone', 380, true),
  v('gmail-app.iphone', 'gmail-app', 'Gmail', 'Gmail app on iPhone', 'iPhone app', 'phone', 345, true, { model: 'gmail-app-ios' }),
  v('gmail-app-other', 'gmail-app-other', 'Gmail', 'Gmail app, another account', 'App, other account', 'phone', 380, false),
  v('apple-mail', 'apple-mail', 'Apple Mail', 'Apple Mail on a Mac', 'Mac', 'desktop', 820, true),
  v('apple-mail.iphone', 'apple-mail', 'Apple Mail', 'Apple Mail on iPhone', 'iPhone', 'phone', 393, true, { model: 'apple-mail-ios' }),
  v('yahoo', 'yahoo', 'Yahoo', 'Yahoo Mail (Windows)', 'Windows', 'desktop', 758, true, { computer: 'windows' }),
  v('yahoo.mac', 'yahoo', 'Yahoo', 'Yahoo Mail (Mac)', 'Mac', 'desktop', 758, true, { computer: 'mac' }),
  wide('yahoo', 'Yahoo', 'Yahoo Mail on a wide screen', 'Widescreen', true),
  v('aol', 'aol', 'AOL', 'AOL Mail (Windows)', 'Windows', 'desktop', 869, true, { computer: 'windows' }),
  v('aol.mac', 'aol', 'AOL', 'AOL Mail (Mac)', 'Mac', 'desktop', 869, true, { computer: 'mac' }),
  wide('aol', 'AOL', 'AOL Mail on a wide screen', 'Widescreen', true),
];

/** What dark mode comes to in this inbox, for a label. */
export const darkWord = (variant: ClientVariant): string => (variant.dark ? (variant.simulated ? 'Simulated dark' : 'Dark') : variant.client === 'gmail' ? 'Stays light' : 'Light (dark not modeled)');
export const DARK_TIP = 'Dark mode. Outlook.com’s is simulated, Gmail on the web leaves emails light.';
export const IMAGES_TIP = 'Images off, as many inboxes show an email at first: its alt text and the room its images take';
/** Why an inbox is drawn light in dark mode. */
export const whyLight = (variant: ClientVariant): string =>
  variant.client === 'gmail' ? `${variant.name} leaves emails light in its dark theme` : `${variant.name}’s dark mode isn’t modeled: it draws light`;

export const CLIENT_GROUPS: readonly string[] = Array.from(new Set(CLIENT_VARIANTS.map((c) => c.group)));

export const DEFAULT_VARIANT = 'outlook';

export const variantById = (id: string | null | undefined): ClientVariant | undefined => CLIENT_VARIANTS.find((c) => c.id === id);

/**
 * Previews whose models are approximate for HTML not built with Hyper Elements
 * (under 95% in their benchmark, or not measured on such email).
 */
const APPROXIMATE_FOR_HTML: readonly string[] = [
  'outlook', 'outlook.dark', 'gmail-app', 'gmail-app.dark', 'gmail-app.iphone.dark', 'apple-mail.dark', 'gmail-app-other', 'gmail.mac', 'outlook-com.mac', 'apple-mail.iphone', 'apple-mail.iphone.dark',
  'gmail-app.iphone', 'yahoo', 'yahoo.mac', 'yahoo.dark', 'yahoo.mac.dark', 'aol', 'aol.mac', 'aol.dark', 'aol.mac.dark', 'outlook-mac', 'outlook-mac.dark',
];

/** Whether a preview of `variant` (in dark when `dark` and measured) is approximate. */
export const isApproximate = (variant: ClientVariant, dark: boolean) => {
  const id = variant.id.replace(/\.(wide|pane)$/, '');
  if (dark && variant.simulated) return true;
  return APPROXIMATE_FOR_HTML.includes(dark && variant.dark ? `${id}.dark` : id);
};

/** A webmail font file a client draws its own text with, even where the email doesn't name its family. */
export const CLIENT_FILES: Partial<Record<ModelClient, readonly string[]>> = { aol: ['Roboto-Variable.woff2', 'OpenSans-Italic-Variable.woff2'] };

/** Stand-ins for families an email picks itself: loaded only where it names them. */
export const NAMED_ONLY: Readonly<Record<string, readonly string[]>> = {
  Lato: ['Lato-Regular.woff2', 'Lato-Bold.woff2', 'Lato-Italic.woff2', 'Lato-BoldItalic.woff2'],
  Montserrat: ['Montserrat-Variable.woff2', 'Montserrat-Italic-Variable.woff2'],
  'Open Sans': ['OpenSans-Variable.woff2', 'OpenSans-Italic-Variable.woff2'],
  Poppins: ['Poppins-Regular.woff2', 'Poppins-SemiBold.woff2', 'Poppins-Bold.woff2', 'Poppins-Italic.woff2', 'Poppins-BoldItalic.woff2'],
  'Nunito Sans': ['NunitoSans-Variable.woff2', 'NunitoSans-Italic-Variable.woff2'],
};

const ENTITIES: Record<string, string> = { quot: '"', apos: "'", '#39': "'", '#x27': "'", amp: '&' };

/** The NAMED_ONLY families `html` never names: their files and faces are left out. */
export function unnamedFamilies(html: string): { files: Set<string>; families: string[] } {
  const named = new Set<string>();
  const re = /font-family\s*:\s*((?:&[a-z#0-9]+;|[^;}<>])+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const decoded = m[1].replace(/&([a-z#0-9]+);/gi, (entity, name: string) => ENTITIES[name.toLowerCase()] ?? entity);
    for (const family of decoded.split(',').map((f) => f.trim().replace(/^["']+|["']+$/g, '').toLowerCase())) {
      for (const known of Object.keys(NAMED_ONLY)) if (family === known.toLowerCase()) named.add(known);
    }
  }
  const families = Object.keys(NAMED_ONLY).filter((family) => !named.has(family));
  return { files: new Set(families.flatMap((family) => NAMED_ONLY[family])), families };
}
