/** Compatibility, Sending, Export. */
import { KEY_FAMILIES, familyName } from '../../compat/data';
import { CompatLevel, compatSettings, setCompatSettings, toggleCompatFamily } from '../../compat/settings';
import { CidMode, cidMode, setCidMode } from '../../exportImages';
import { OutputMode, outputMode, setOutputMode } from '../../outputMode';
import { FontMode, fontMode, setFontMode } from '../../webFonts';
import { Setting, fromPref as p, section } from './types';

export const compatibility: Setting[] = section('compatibility', {
  'Your inboxes': KEY_FAMILIES.map((fam) => ({
    id: `inbox.${fam}`,
    label: familyName(fam),
    keywords: 'compatibility inbox client family target apple mail gmail outlook yahoo samsung check',
    control: { kind: 'toggle' as const },
    def: true,
    get: () => compatSettings().families.includes(fam),
    set: (on) => compatSettings().families.includes(fam) !== !!on && toggleCompatFamily(fam),
    // At least one stays on.
    live: () => !(compatSettings().families.length === 1 && compatSettings().families[0] === fam),
  })),
  'Warnings in code': [
    {
      id: 'compatLevel',
      label: 'Show',
      aria: 'Compatibility warnings',
      hint: 'Which compatibility problems the code view and exports mark.',
      keywords: 'compatibility diagnostics warnings errors caniemail level markers',
      control: { kind: 'choice', options: [{ value: 'all', label: 'All issues' }, { value: 'errors', label: 'Errors only' }, { value: 'off', label: 'Off' }] },
      def: 'all',
      get: () => compatSettings().level,
      set: (v) => setCompatSettings({ level: v as CompatLevel }),
    },
  ],
});

export const sending: Setting[] = section('sending', {
  'Every test': [
    p('sendSubjectPrefix', { label: 'Before the subject', keywords: 'send test subject prefix tag', placeholder: '[Test]' }),
    p('sendFromName', { label: 'Sender name', hint: 'When the email doesn’t say.', keywords: 'send test from display name', placeholder: 'mahMail Test' }),
    p('sendReplyTo', { label: 'Replies go to', hint: 'When the email doesn’t say.', keywords: 'send test reply-to address', placeholder: 'you@example.com', type: 'email' }),
    p('sendTextPart', { label: 'Plain-text version', hint: 'Sent beside the HTML; spam filters expect one.', keywords: 'send test text/plain multipart alternative' }),
    p('sendPauseMs', { label: 'Pause between emails', keywords: 'send test batch delay rate limit', options: { 0: 'None', 500: '0.5 s', 1000: '1 s', 3000: '3 s' } }),
    p('sendAskOver', { label: 'Ask first over', hint: 'Emails × addresses in one send.', keywords: 'send test confirm many recipients', unit: 'messages', zero: 'Never' }),
  ],
  'Remembering addresses': [
    p('sendRemember', { label: 'Remember who I send to', keywords: 'send test recipients recent suggest privacy' }),
    p('sendRecentMax', { label: 'Addresses kept', keywords: 'send test recipients recent limit' }),
  ],
});

export const exporting: Setting[] = section('export', {
  HTML: [
    {
      id: 'outputMode',
      label: 'Output',
      aria: 'HTML output',
      hint: 'Minified runs email-comb and html-crush; Readable keeps indentation.',
      keywords: 'html export minify readable production output format',
      control: { kind: 'choice', options: [{ value: 'minified', label: 'Minified' }, { value: 'readable', label: 'Readable' }] },
      def: 'minified',
      get: outputMode,
      set: (v) => setOutputMode(v as OutputMode),
    },
    {
      id: 'cidMode',
      label: 'Project images',
      hint: 'How assets/… images are referenced in HTML and .eml files.',
      keywords: 'cid images inline mime attachments export',
      control: { kind: 'choice', options: [{ value: 'clean', label: 'cid:name' }, { value: 'rfc', label: 'cid:file@mahmail' }, { value: 'keep', label: 'Keep paths' }] },
      def: 'clean',
      get: cidMode,
      set: (v) => setCidMode(v as CidMode),
    },
    {
      id: 'fontMode',
      label: 'Web fonts',
      hint: 'Link the self-hosted fonts, embed them, or leave them out.',
      keywords: 'web fonts woff2 inline embed link base64',
      control: { kind: 'choice', options: [{ value: 'link', label: 'Link' }, { value: 'inline', label: 'Embed' }, { value: 'off', label: 'Off' }] },
      def: 'link',
      get: fontMode,
      set: (v) => setFontMode(v as FontMode),
    },
  ],
  'Clean-up': [
    p('exportHeadingWidows', { label: 'No lone last word in headings', keywords: 'export widows nbsp heading production' }),
    p('exportUnusedCss', { label: 'Remove unused CSS', keywords: 'export email-comb classes style production' }),
    p('exportOptimize', { label: 'Remove redundant tables and styles', hint: '10–20% smaller, looks the same. Tested in Classic Outlook; not yet in Gmail and Apple Mail.', keywords: 'export optimize optimise smaller size gmail clip 102 tables nested inline css compress production' }),
    p('exportEmptyMso', { label: 'Remove empty Outlook conditionals', keywords: 'export mso conditional comments production' }),
    p('exportLineBreaks', { label: 'Join lines when minifying', hint: 'Velocity’s own line breaks always stay.', keywords: 'export minify html-crush line breaks', live: () => outputMode() === 'minified' }),
    p('exportLineLimit', { label: 'Longest line', hint: 'Mail servers cut lines at 998.', keywords: 'export minify line length limit smtp', unit: 'characters', step: 10, live: () => outputMode() === 'minified' }),
  ],
  Files: [
    p('exportFileName', { label: 'File name', hint: '{name}, {project}, {date} and {time} are filled in.', keywords: 'export download filename pattern', placeholder: '{name}', mono: true }),
    p('exportEol', { label: 'Line endings', keywords: 'export lf crlf windows unix eol', options: { lf: 'LF', crlf: 'CRLF (Windows)' } }),
    p('exportBatchMinify', { label: 'Minify the zip', aria: 'Minify batch ZIP exports', hint: 'Studio’s folder export starts minified.', keywords: 'batch zip minify export studio folder' }),
  ],
  '.eml files': [
    p('exportDefaultFrom', { label: 'Sender', aria: 'Default EML From address', keywords: 'eml from sender header default', placeholder: 'sender@example.com' }),
    p('exportDefaultTo', { label: 'Recipient', keywords: 'eml to recipient header default', placeholder: 'recipient@example.com' }),
    p('exportDefaultSubject', { label: 'Default subject', aria: 'Default EML subject', hint: 'When the email’s <title> is empty.', keywords: 'eml subject title header default', placeholder: 'Subject' }),
    p('exportTextPart', { label: 'Plain-text version', aria: 'Plain-text version in .eml', keywords: 'eml text/plain multipart alternative' }),
    p('exportDraft', { label: 'Open as a draft', hint: 'Outlook opens it ready to send, not as received mail.', keywords: 'eml outlook x-unsent draft compose' }),
  ],
});
