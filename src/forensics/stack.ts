/** What an email was made with and sent by, from the traces each tool leaves. */
import type { Mail } from './mime';
import { Trackers, hostOf } from './trackers';

export type StackKind = 'builder' | 'sender' | 'technique';

export interface StackHit {
  id: string;
  label: string;
  kind: StackKind;
  /** The trace, as it stands in the email. */
  proof: string;
  /** What it means, for techniques. */
  about?: string;
}

/** A trace: in the HTML, or in the headers as `name: value` lines. */
type Rule = { id: string; label: string; kind: StackKind; html?: RegExp; head?: RegExp; about?: string };

const RULES: Rule[] = [
  /* Made with */
  { id: 'mahmail', label: 'mahMail', kind: 'builder', html: /class="[^"]*\bmah-[a-z][^"]*"/i },
  { id: 'mjml', label: 'MJML', kind: 'builder', html: /\bmj-(?:column-(?:per|px)-[\d-]+|outlook-group-fix|full-width-mobile|sm-column[\w-]*)/i },
  { id: 'stripo', label: 'Stripo', kind: 'builder', html: /class="[^"]*\b(?:es-(?:wrapper|content|header|footer|p\d+|m-|button|left|right)[\w-]*|esd-[\w-]+)/i },
  { id: 'klaviyo-editor', label: 'Klaviyo editor', kind: 'builder', html: /class="[^"]*\b(?:kl-(?:row|column|text|image|button|header|split|table)[\w-]*|klaviyo-[\w-]+)/i },
  { id: 'mailchimp-editor', label: 'Mailchimp editor', kind: 'builder', html: /\bmc:(?:edit|repeatable|variant)=|class="[^"]*\bmcn(?:Text|Image|Button|Caption|Boxed|Divider|Follow|PreviewText)\w*|class="[^"]*\bmce(?:Text|Layout|Block|Pad|Width|Spacing)\w*/i },
  { id: 'hubspot-editor', label: 'HubSpot editor', kind: 'builder', html: /\bhs_cos_wrapper\w*|class="[^"]*\bhse-(?:body|column|section|size|border|image)[\w-]*/i },
  { id: 'sfmc-editor', label: 'Salesforce Content Builder', kind: 'builder', html: /class="[^"]*\bstylingblock-content-(?:wrapper|margin-cell)|data-type="slot"|class="[^"]*\bcamarker-inner/i },
  { id: 'beefree', label: 'Beefree', kind: 'builder', html: /class="[^"]*\b(?:nl-container|bee-(?:row|col|block|page)[\w-]*|row-content stack)/i },
  { id: 'unlayer', label: 'Unlayer', kind: 'builder', html: /class="[^"]*\bu-(?:row|col|row-container)[\w-]*|id="u_(?:body|content|row|column)[\w]*/i },
  { id: 'react-email', label: 'React Email', kind: 'builder', html: /__react-email-preview|data-id="react-email|<!--\$-->[\s\S]*<!--\/\$-->/i },
  { id: 'foundation', label: 'Foundation for Emails', kind: 'builder', html: /class="[^"]*\bfloat-center\b[^"]*"[\s\S]*class="[^"]*\bcolumns\b/i },
  { id: 'mosaico', label: 'Mosaico', kind: 'builder', html: /class="[^"]*\b(?:vb-(?:outer|row|content|container)|mobile-full[\s"])/ },
  { id: 'topol', label: 'Topol', kind: 'builder', html: /class="[^"]*\btopol[\w-]*|topol\.io/i },
  { id: 'dyspatch', label: 'Dyspatch', kind: 'builder', html: /dyspatch/i },
  { id: 'cerberus', label: 'Cerberus', kind: 'builder', html: /What it does:|class="[^"]*\bemail-container\b/i },
  { id: 'maizzle', label: 'Maizzle or Tailwind', kind: 'builder', html: /class="[^"]*\bsm-(?:w-full|px-\d+|py-\d+|block|inline-block|leading-\d+|h-\d+)/i },
  { id: 'gem', label: 'Dreamweaver', kind: 'builder', html: /Dreamweaver|<!-- #BeginTemplate/i },
  { id: 'word', label: 'Microsoft Word or Outlook', kind: 'builder', html: /class=["']?Mso(?:Normal|ListParagraph|Hyperlink)|<meta[^>]+name=["']?Generator["']?[^>]+Microsoft (?:Word|Exchange)/i },
  { id: 'gmail-compose', label: 'Written in Gmail', kind: 'builder', html: /class="gmail_(?:quote|default|signature|attr)/i },
  { id: 'apple-compose', label: 'Written in Apple Mail', kind: 'builder', html: /class="Apple-(?:Mail|interchange|converted)/i },
  { id: 'liquid', label: 'Liquid or Handlebars left in', kind: 'builder', html: /\{%-?\s*(?:if|for|assign|endif)|\{\{[#/]?(?:if|each)\b/ },

  /* Sent by */
  { id: 'mailchimp', label: 'Mailchimp', kind: 'sender', head: /^x-(?:mc-user|campaign|campaignid):.*mailchimp.*|^x-mc-user:.*|^x-mailer:.*mailchimp.*/im },
  { id: 'mandrill', label: 'Mandrill', kind: 'sender', head: /^x-mandrill-user:.*|^received:.*mandrillapp\.com.*/im },
  { id: 'klaviyo', label: 'Klaviyo', kind: 'sender', head: /^x-kmail-[\w-]+:.*|^x-klaviyo[\w-]*:.*|^(?:return-path|list-unsubscribe):.*klaviyo.*/im },
  { id: 'sendgrid', label: 'SendGrid', kind: 'sender', head: /^x-sg-(?:eid|id):.*|^received:.*sendgrid\.net.*/im },
  { id: 'hubspot', label: 'HubSpot', kind: 'sender', head: /^x-hs-[\w-]+:.*|^x-hubspot-[\w-]+:.*|^x-report-abuse-to:.*hubspot.*/im },
  { id: 'sfmc', label: 'Salesforce Marketing Cloud', kind: 'sender', head: /^x-sfmc-[\w-]+:.*|^received:.*(?:exacttarget|exct)\.(?:com|net).*|^x-job:.*_.*/im },
  { id: 'salesforce', label: 'Salesforce', kind: 'sender', head: /^x-sfdc-[\w-]+:.*/im },
  { id: 'marketo', label: 'Marketo', kind: 'sender', head: /^x-(?:marketoid|mktarchive|mktmaildkim):.*|^x-mailfrom:.*mktomail.*/im },
  { id: 'ses', label: 'Amazon SES', kind: 'sender', head: /^x-ses-outgoing:.*|^received:.*amazonses\.com.*|^feedback-id:.*:amazonses.*/im },
  { id: 'mailgun', label: 'Mailgun', kind: 'sender', head: /^x-mailgun-[\w-]+:.*/im },
  { id: 'postmark', label: 'Postmark', kind: 'sender', head: /^x-pm-[\w-]+:.*|^received:.*mtasv\.net.*/im },
  { id: 'sparkpost', label: 'SparkPost', kind: 'sender', head: /^x-msys-(?:api|[\w-]+):.*|^received:.*sparkpostmail.*/im },
  { id: 'mailjet', label: 'Mailjet', kind: 'sender', head: /^x-mj-[\w-]+:.*|^x-mailjet[\w-]*:.*/im },
  { id: 'brevo', label: 'Brevo', kind: 'sender', head: /^x-(?:sib-id|mailin-[\w-]+):.*/im },
  { id: 'campaign-monitor', label: 'Campaign Monitor', kind: 'sender', head: /^x-cmail[\w-]*:.*|^x-mailer:.*createsend.*|^received:.*(?:cmail\d+|createsend)\.com.*/im },
  { id: 'constant-contact', label: 'Constant Contact', kind: 'sender', head: /^x-(?:roving|ccm)-[\w-]+:.*|^x-mailer:.*roving.*/im },
  { id: 'activecampaign', label: 'ActiveCampaign', kind: 'sender', head: /^x-(?:ac|acelle)-[\w-]+:.*|^x-mid:.*acems.*|^received:.*(?:acems\d*|emsd\d)\.com.*/im },
  { id: 'braze', label: 'Braze', kind: 'sender', head: /^x-(?:braze|appboy)[\w-]*:.*/im },
  { id: 'iterable', label: 'Iterable', kind: 'sender', head: /^x-iterable[\w-]*:.*|^feedback-id:.*:iterable.*/im },
  { id: 'customerio', label: 'Customer.io', kind: 'sender', head: /^x-(?:cio|customerio)[\w-]*:.*|^(?:return-path|list-unsubscribe):.*customeriomail.*/im },
  { id: 'eloqua', label: 'Oracle Eloqua', kind: 'sender', head: /^x-elq[\w-]*:.*|^x-eloqua[\w-]*:.*/im },
  { id: 'adobe', label: 'Adobe Campaign', kind: 'sender', head: /^x-mailer:.*nlserver.*/im },
  { id: 'mailerlite', label: 'MailerLite', kind: 'sender', head: /^x-(?:mailerlite|mlsend)[\w-]*:.*|^received:.*mlsend.*/im },
  { id: 'beehiiv', label: 'beehiiv', kind: 'sender', head: /^x-beehiiv[\w-]*:.*/im },
  { id: 'substack', label: 'Substack', kind: 'sender', head: /^list-(?:id|unsubscribe|post):.*substack\.com.*/im },
  { id: 'zendesk', label: 'Zendesk', kind: 'sender', head: /^x-mailer:.*zendesk.*|^x-zendesk[\w-]*:.*/im },
  { id: 'phpmailer', label: 'PHPMailer', kind: 'sender', head: /^x-mailer:.*phpmailer.*/im },
  { id: 'exchange', label: 'Microsoft 365 or Exchange', kind: 'sender', head: /^received: from [^\s]+\.(?:prod\.outlook\.com|prod\.exchangelabs\.com)[^\n]* with mapi.*/im },
  { id: 'google', label: 'Gmail or Google Workspace', kind: 'sender', head: /^x-google-smtp-source:.*|^x-gm-message-state:.*/im },

  /* How */
  { id: 'ghost', label: 'Ghost tables', kind: 'technique', html: /<!--\[if\s[^\]]*mso[^\]]*\]>(?:(?!<!\[endif\])[\s\S])*?<(?:table|td|tr)\b/i, about: 'Tables only classic Outlook reads, to hold the columns it can’t draw otherwise' },
  { id: 'vml', label: 'VML', kind: 'technique', html: /<v:(?:rect|roundrect|oval|image|fill|shape)\b[^>]*/i, about: 'Buttons or background images drawn for classic Outlook' },
  { id: 'dark', label: 'Dark mode', kind: 'technique', html: /@media[^{]*prefers-color-scheme\s*:\s*dark[^{]*/i, about: 'Its own colours when the inbox is dark' },
  { id: 'ogsc', label: 'Dark mode for Outlook.com', kind: 'technique', html: /\[data-ogs[cb]\]/i },
  { id: 'media', label: 'Phone layout', kind: 'technique', html: /@media[^{]*max-(?:device-)?width[^{]*/i, about: 'Another layout on narrow screens' },
  { id: 'fonts', label: 'Web fonts', kind: 'technique', html: /@font-face\s*\{[^}]*src\s*:|@import[^;]*fonts[^;]*|<link[^>]+fonts\.googleapis[^>]*/i },
  { id: 'interactive', label: 'Interactive without scripts', kind: 'technique', html: /:checked\s*[~+]/i, about: 'Tabs or menus made with hidden checkboxes' },
  { id: 'schema', label: 'Schema.org markup', kind: 'technique', html: /application\/ld\+json|itemtype=["']https?:\/\/schema\.org[^"']*/i, about: 'Gmail shows deals, orders or tickets from it' },
  { id: 'gmail-hack', label: 'Gmail-only styles', kind: 'technique', html: /u\s*\+\s*(?:#|\.)[\w-]+/i },
  { id: 'image-only', label: 'Sliced image', kind: 'technique' },
  { id: 'amp', label: 'AMP for Email', kind: 'technique', about: 'A second, interactive version for Gmail and Yahoo' },
];

const short = (s: string, max = 90) => {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};

export function findStack(mail: Mail, trackers: Trackers): StackHit[] {
  const head = mail.headers.map(([k, v]) => `${k.toLowerCase()}: ${v.replace(/\s+/g, ' ')}`).join('\n');
  const { html } = mail;
  const out: StackHit[] = [];
  for (const { id, label, kind, html: inHtml, head: inHead, about } of RULES) {
    let proof = (inHead && inHead.exec(head)?.[0]) || (inHtml && html && inHtml.exec(html)?.[0]) || '';
    if (id === 'amp' && (mail.amp !== undefined || /<html[^>]*(?:⚡4email|amp4email)/i.test(html))) proof = 'text/x-amp-html';
    if (id === 'image-only') {
      const pictures = (html.match(/<img\b/gi) || []).length - trackers.pixels.length;
      const words = html.replace(/<(style|title|script)\b[\s\S]*?<\/\1>/gi, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>|&\w+;/g, ' ').match(/[A-Za-z]{2,}/g)?.length ?? 0;
      if (pictures >= 3 && words < pictures * 5) proof = `${pictures} images, ${words} words`;
    }
    if (proof) out.push({ id, label, kind, proof: short(proof.replace(/^[^<]*?(class="[^"]*)$/i, '$1')), ...(about ? { about } : {}) });
  }
  // A counter's name says who sent it, when the headers don't.
  if (!out.some((h) => h.kind === 'sender')) {
    const hit = [...trackers.pixels, ...trackers.links.filter((l) => !l.guard)].find((t) => t.vendor && !/Litmus|Email on Acid|Google|Meta|DoubleClick|LinkedIn/.test(t.vendor));
    if (hit) out.push({ id: `via-${hit.vendor}`, label: hit.vendor!, kind: 'sender', proof: hostOf(hit.url) });
  }
  return out;
}
