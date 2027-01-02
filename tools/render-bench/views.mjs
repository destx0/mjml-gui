/**
 * Where every email of the benchmark is drawn. What each inbox can do is written here by hand, from
 * what is known of it, and not asked from the models: `media`: media queries count. `styles: false`: no `<style>` at all. `dark`: what
 * happens in the dark: `own` (the email's `prefers-color-scheme` rules), `ogsc` (its `[data-ogsc]`
 * ones), `forced` (the inbox changes the colours itself, no rule of the email counts).
 */
const plain = (id, width, more = {}) => ({ id, kind: 'plain', width, media: true, ...more });
const inbox = (id, client, more = {}) => ({ id, kind: 'inbox', client, media: true, ...more });

export const PLAIN = [
  plain('desktop 1000', 1000),
  plain('tablet 700', 700),
  plain('just above stacking 481', 481),
  plain('just stacked 480', 480),
  plain('phone 375', 375),
  plain('small phone 320', 320),
  plain('desktop, dark', 1000, { dark: 'own' }),
  plain('phone, dark', 375, { dark: 'own' }),
];

export const INBOXES = [
  inbox('Gmail', 'gmail'),
  inbox('Gmail, images off', 'gmail', { noPictures: true }),
  inbox('Gmail app', 'gmail-app'),
  inbox('Gmail app, dark', 'gmail-app', { dark: 'forced' }),
  inbox('Gmail app iPhone, dark', 'gmail-app.iphone', { dark: 'forced' }),
  inbox('Gmail app, other account', 'gmail-app-other', { media: false, styles: false }),
  inbox('Outlook.com', 'outlook-com'),
  inbox('Outlook.com, dark (simulated)', 'outlook-com', { dark: 'ogsc' }),
  inbox('Outlook.com, images off', 'outlook-com', { noPictures: true }),
  inbox('Yahoo', 'yahoo'),
  // A webmail's media queries see the whole window: in a narrow pane beside its list nothing stacks by them.
  inbox('Outlook.com, reading pane', 'outlook-com.pane', { media: false }),
  // (No preview has this one: where its missing box-sizing shows most.)
  inbox('Yahoo, 380px pane', 'yahoo', { width: 380, media: false }),
  inbox('iPhone Mail', 'apple-mail.iphone'),
  inbox('iPhone Mail, dark', 'apple-mail.iphone', { dark: 'own' }),
  inbox('iPhone Mail, images off', 'apple-mail.iphone', { noPictures: true }),
];

export const CANVAS = [
  { id: 'Desktop', width: 1000 },
  { id: 'Tablet', width: 700 },
  { id: 'Mobile', width: 375 },
];
