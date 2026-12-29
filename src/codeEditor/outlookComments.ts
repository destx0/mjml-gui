/**
 * Outlook's conditional comments, broken by a formatter or minifier that
 * doesn't know them, and how to put them right:
 *
 *   <center><!⏎[endif]-->              split: Outlook never sees the end
 *   <!--<![endif]-->[endif]-->         said twice: every inbox shows "[endif]-->"
 *   <!--[if !mso⏎]><!-->               split: Outlook can't read the condition
 *   <!--[endif]-->                     lost its "<!"
 *
 * Studio's tool "Fix Outlook (MSO) tags" repairs the output (tools.ts), Format repairs the code, and
 * the code view names each one with its fix. A block that is never closed is
 * only named: where it should end is a guess.
 *
 * Pure: no Monaco.
 */
import type { Diagnostic } from './diagnostics';

const TOKEN = new RegExp(
  [
    // 1, 2: `<!--[if …]>`, and what shows the block to the others (`<!-->`, `-->`).
    /(<!--(?:\s*[\r\n]\s*)?\[\s*if\b[^\]<>]*\]\s*>)(\s*<!\s*--\s*>|\s*<!--\s*-->|\s*-->)?/,
    // 3: `<!--<![endif]-->`
    /(<!--+\s*<\s*!\s*\[\s*endif\s*\]\s*--\s*>)/,
    // 4: `<!--[endif]-->`
    /(<!--\s*\[\s*endif\s*\]\s*-->)/,
    // Any other comment, whole: what it says is its own business.
    /<!--(?!\s*\[\s*if\b)[\s\S]*?-->/,
    // 5: `<![endif]-->`
    /(<\s*!\s*\[\s*endif\s*\]\s*--\s*>)/,
    // 6: `[endif]-->` with nothing before it
    /(\[\s*endif\s*\]\s*-->)/,
    // 7: another branch of an #if may open or close the same block again
    /(#\{?else)/,
  ]
    .map((r) => r.source)
    .join('|'),
  'gi',
);

const END = '<![endif]-->';

interface Break {
  start: number;
  end: number;
  message: string;
  /** What it should be; undefined: can't be told. */
  text?: string;
}

const SPLIT_END = 'Broken <![endif]-->: Outlook doesn’t see where its block ends';
const EXTRA = 'Extra [endif]-->: every inbox shows it as text';

function breaks(src: string): Break[] {
  const out: Break[] = [];
  if (!/\[\s*(?:if|endif)\b/i.test(src)) return out;
  let open: { start: number; end: number; shown: boolean } | null = null;
  /** An #else came since the last open or close. */
  let branch = false;
  const unclosed = () => open && out.push({ start: open.start, end: open.end, message: 'This Outlook block is never closed: it needs a <![endif]-->' });
  for (const m of src.matchAll(TOKEN)) {
    const [raw, head, tail = '', wrapped, lost, close, stray, other] = m;
    const start = m.index;
    const end = start + raw.length;
    const fix = (text: string, message: string) => text !== raw && out.push({ start, end, text, message });
    if (other) branch = true;
    else if (head) {
      if (!branch) unclosed();
      const says = head.replace(/^<!--\s*\[\s*if\b/i, '<!--[if').replace(/\s*[\r\n]\s*/g, ' ').replace(/\s*\]\s*>$/, ']>');
      fix(says + tail.replace(/<!\s*--\s*>$/, '<!-->'), 'Broken Outlook condition: Outlook can’t read it over two lines');
      open = { start, end, shown: !!tail };
      branch = false;
    } else if (wrapped || close) {
      if (!open && !branch) out.push({ start, end, message: 'This closes no Outlook block' });
      fix(wrapped ? wrapped.replace(/<\s*!\s*\[[\s\S]*$/, END) : END, SPLIT_END);
      if (open) branch = false;
      open = null;
    } else if (lost || stray) {
      if (open) {
        fix(open.shown ? `<!--${END}` : END, SPLIT_END);
        open = null;
        branch = false;
      } else if (stray) fix('', EXTRA);
    }
  }
  if (!branch) unclosed();
  return out;
}

/** The email with its Outlook comments whole again, and how many were broken. */
export function repairOutlookComments(src: string): { text: string; count: number } {
  let text = '';
  let at = 0;
  let count = 0;
  for (const b of breaks(src)) {
    if (b.text === undefined) continue;
    text += src.slice(at, b.start) + b.text;
    at = b.end;
    count++;
  }
  return count ? { text: text + src.slice(at), count } : { text: src, count };
}

/** Each broken one on its line, with the fix where there is one. */
export const outlookCommentDiagnostics = (src: string, isOff: (rule: string) => boolean = () => false): Diagnostic[] =>
  isOff('outlook-comment')
    ? []
    : breaks(src).map((b) => ({
        severity: 'warning',
        message: b.text === undefined ? b.message : `${b.message}. The tool “Fix Outlook (MSO) tags” repairs it in the output`,
        start: b.start,
        end: b.end,
        source: 'HTML',
        code: 'outlook-comment',
        ...(b.text === undefined ? null : { fix: { title: b.text ? `Write it as ${b.text.trim()}` : 'Remove it', text: b.text } }),
      }));
