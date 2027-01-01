/** Studio's tools as the page shows them: names, settings, defaults and results. Running them is tools.ts. */

import { decodeEntities } from '../core/htmlText';

export type ToolId = 'mso' | 'brackets' | 'velocity' | 'links' | 'chars' | 'widows' | 'inline' | 'unused' | 'names' | 'markers' | 'minify';

/** Autofix repairs mistakes; the others make a sound email smaller or safer. */
export type ToolGroup = 'Autofix' | 'Clean up';

export interface ToolInfo {
  id: ToolId;
  group: ToolGroup;
  label: string;
  title: string;
}

export const TOOLS: readonly ToolInfo[] = [
  {
    id: 'mso',
    group: 'Autofix',
    label: 'Fix Outlook (MSO) tags',
    title: 'Repair <!--[if mso]> … <![endif]--> comments another program broke: split over two lines, closed twice or missing their “<!”. Otherwise inboxes show “[endif]-->” as text. A block that is never closed is only marked in the code.',
  },
  {
    id: 'brackets',
    group: 'Autofix',
    label: 'Fix extra >',
    title: 'Remove a second > after a tag, as in </a>>: every inbox shows it as text, often right after a button. One that may be meant, such as Home</a>> between two links, is only marked in the code.',
  },
  {
    id: 'velocity',
    group: 'Autofix',
    label: 'Fix Velocity (VM)',
    title: 'Repair small Velocity mistakes with one clear fix: &amp;&amp; for &&, = for ==, curly quotes, #else if, #END, #set(a = 1), ${ name }. Your own code stays as it is: only the output is fixed. What needs a guess, such as a missing #end, is only marked in the code.',
  },
  {
    id: 'links',
    group: 'Autofix',
    label: 'Fix links',
    title: 'Write spaces, line breaks, accents and lone % signs in web addresses the way an address has them: “my plan.pdf” becomes “my%20plan.pdf”. Otherwise some inboxes cut the link there. Also for mailto: and tel: links. Velocity and placeholders such as {{link}} stay as written.',
  },
  {
    id: 'chars',
    group: 'Autofix',
    label: 'Fix characters',
    title: 'Repair broken entities (&nbsp without “;”, &Nbsp), swap entities some inboxes don’t know for numeric ones, write quotes, dashes, accents and emoji as &#x…; so no charset can garble them, and drop invisible control characters. Velocity, <style> and <script> are left as written.',
  },
  {
    id: 'widows',
    group: 'Clean up',
    label: 'No lone last word',
    title: 'Join the last two words of each heading with &nbsp; so a heading never ends with one word alone on its last line.',
  },
  {
    id: 'inline',
    group: 'Clean up',
    label: 'Inline CSS',
    title: 'Copy <style> rules into each element’s style="" (for clients that drop <style>). Media queries and :hover stay in <style>.',
  },
  {
    id: 'unused',
    group: 'Clean up',
    label: 'Remove unused CSS',
    title: 'Remove CSS rules no element uses, and class / id names no rule uses. Velocity in class="" is kept as written.',
  },
  {
    id: 'names',
    group: 'Clean up',
    label: 'Compress class names',
    title: 'Give classes the shortest names there are (hero-title becomes a), in <style> and class="" alike. Names that Velocity, [class*="…"] selectors, inboxes or sending tools may use stay as written.',
  },
  {
    id: 'markers',
    group: 'Clean up',
    label: 'Remove section markers',
    title: 'Take out the comments that mark sections: <!--@@SEC:NAME:START@@--> and <!--@@SEC:NAME:END@@-->, and #region ones. What is between them stays. Off: the @@SEC markers stay in the output.',
  },
  {
    id: 'minify',
    group: 'Clean up',
    label: 'Minify',
    title: 'Remove indentation and line breaks (kept around Velocity directives). Gmail clips emails over 102 KB.',
  },
];

/** The tools under their headings, in the order they run. */
export const TOOL_GROUPS = (['Autofix', 'Clean up'] as const).map((label) => ({ label, items: TOOLS.filter((t) => t.group === label) }));

export type ToolState = Record<ToolId, boolean>;

/**
 * Fix characters' settings (detergent's options, as Studio's Tools show them). The
 * defaults are what Fix characters has always done.
 */
export interface CharOptions {
  dashes: boolean;
  apostrophes: boolean;
  ellipsis: boolean;
  widows: boolean;
  fixEntities: boolean;
  missingSpaces: boolean;
  removeLineBreaks: boolean;
  replaceLineBreaks: boolean;
  xhtml: boolean;
  encode: boolean;
  exceptNonLatin: boolean;
}
export type CharOptionId = keyof CharOptions;

export const DEFAULT_CHARS: CharOptions = {
  dashes: true,
  apostrophes: true,
  ellipsis: true,
  widows: false,
  fixEntities: true,
  missingSpaces: false,
  removeLineBreaks: false,
  replaceLineBreaks: false,
  xhtml: false,
  encode: true,
  exceptNonLatin: false,
};

export interface CharOptionInfo {
  id: CharOptionId;
  label: string;
  title: string;
  /** Shown under this one, and only does something while it's on. */
  under?: CharOptionId;
  /** Does nothing while this one is on. */
  overridden?: CharOptionId;
}

/** In groups, in the order shown. */
export const CHAR_GROUPS: readonly { label: string; items: readonly CharOptionInfo[] }[] = [
  {
    label: 'Typography',
    items: [
      { id: 'dashes', label: 'Dashes', title: 'Hyphens between numbers become en dashes (1–5), spaced hyphens become em dashes ( — ).' },
      { id: 'apostrophes', label: 'Apostrophes', title: 'Straight quotes and apostrophes become curly ones: “quoted”, it’s.' },
      { id: 'ellipsis', label: 'Ellipsis', title: 'Three dots become one ellipsis character (…).' },
      { id: 'widows', label: 'Widow words', title: 'Join the last two words of every paragraph with &nbsp; (No lone last word does it for headings only).' },
    ],
  },
  {
    label: 'Against errors',
    items: [
      { id: 'fixEntities', label: 'Fix broken entities', title: 'Repair entities missing their “;” or written in the wrong case (&nbsp, &Nbsp) and swap ones some inboxes don’t know for numeric ones.' },
      { id: 'missingSpaces', label: 'Add missing spaces', title: 'Add the space missing after a full stop or comma between words (“end.Next” → “end. Next”).' },
    ],
  },
  {
    label: 'Line breaks',
    items: [
      { id: 'removeLineBreaks', label: 'Remove them', title: 'Line breaks inside text become spaces. Breaks between tags are Minify’s to remove.' },
      { id: 'replaceLineBreaks', label: 'Replace with <br>', title: 'Line breaks inside text become <br> tags, so the text breaks where the source does.', overridden: 'removeLineBreaks' },
      { id: 'xhtml', label: 'Use XHTML', title: 'Write those as <br/> instead of <br>.', under: 'replaceLineBreaks' },
    ],
  },
  {
    label: 'Encoding',
    items: [
      { id: 'encode', label: 'Encode special characters', title: 'Write quotes, dashes, accents and emoji as entities (&#x2019;) so no charset can garble them. Invisible control characters are dropped either way.' },
      { id: 'exceptNonLatin', label: 'Except non-Latin', title: 'Leave Cyrillic, Greek, Arabic, Chinese and other non-Latin letters as they are (only Latin accents, punctuation and symbols are encoded).', under: 'encode' },
    ],
  },
];

/** Whether an option does anything with the others as they are. */
export const charOptionLive = (info: CharOptionInfo, o: CharOptions) => (!info.under || o[info.under]) && (!info.overridden || !o[info.overridden]);

/**
 * Outlook tags, extra >s and links are repaired by default; Velocity only when asked, since a
 * condition decides who reads what. The rest is on unless it costs more than it gives, matching the editor's export
 * (production.ts): characters fixed, no lone heading word, unused CSS out,
 * minified. Inline CSS stays off: .mah output is inlined already, and
 * inlining again adds ~20% for clients that read <style> anyway. Compress
 * class names is off too: the output's names then read like the source's.
 * Remove section markers is off: whoever reads the output may look for them.
 */
export const DEFAULT_TOOLS: ToolState = { mso: true, brackets: true, velocity: false, links: true, chars: true, widows: true, inline: false, unused: true, names: false, markers: false, minify: true };

const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
export const bytesOf = (s: string) => (encoder ? encoder.encode(s).length : s.length);

export interface ToolStep {
  id: ToolId;
  /** Bytes before and after this tool. */
  before: number;
  after: number;
  /** The email after this tool (the one before is the previous step's, or the input). */
  html: string;
}

export interface ToolRun {
  html: string;
  bytes: number;
  steps: ToolStep[];
}

export interface ToolProgress {
  id: ToolId;
  index: number;
  total: number;
}

/** "−4.1 KB", "+6.8 KB", "+24 B", "0 B". */
export function deltaText(step: Pick<ToolStep, 'before' | 'after'> & Partial<ToolStep>): string {
  const d = step.after - step.before;
  if (d === 0) return '0 B';
  const sign = d < 0 ? '−' : '+';
  const abs = Math.abs(d);
  if (abs < 1000) return `${sign}${abs} B`;
  const kb = abs / 1000;
  return `${sign}${kb >= 10 ? kb.toFixed(0) : kb.toFixed(1)} KB`;
}

/** The email's subject for a send: its `<title>`, else the file name. */
export function titleOf(html: string, fallback: string): string {
  const m = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html);
  const t = decodeEntities(m?.[1] || '').replace(/\s+/g, ' ').trim();
  return t || fallback.replace(/\.(html?|vm)$/i, '');
}
