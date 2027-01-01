/** An email's code written anew for an agent, by Studio's own tools: made smaller, or laid out to read. */
import { beautifyHtml } from '../codeEditor/beautify';
import { repairStrayBrackets } from '../codeEditor/htmlChecks';
import { repairOutlookComments } from '../codeEditor/outlookComments';
import { type ToolId, type ToolState, TOOLS, bytesOf } from '../htmlTools/toolsInfo';
import { formatMah } from '../mah/format';
import { AskError, type EmailInput, htmlOf } from './engine';

export interface Rewritten {
  html: string;
  /** Bytes. */
  before: number;
  after: number;
  steps: { id: ToolId; before: number; after: number; changed: boolean }[];
  notes: string[];
}

export async function minify(input: EmailInput, steps: readonly string[]): Promise<Rewritten> {
  const notes: string[] = [];
  const code = await htmlOf(input, notes);
  const { runTools } = await import('../htmlTools/tools');
  const run = runTools(code, Object.fromEntries(TOOLS.map((t) => [t.id, steps.includes(t.id)])) as ToolState);
  let was = code;
  const done = run.steps.map(({ id, before, after, html }) => {
    const changed = html !== was;
    was = html;
    return { id, before, after, changed };
  });
  return { html: run.html, before: bytesOf(code), after: run.bytes, steps: done, notes };
}

/** As Studio's Format: only spaces and lines move, but for Outlook comments and extra >s that are broken. */
export async function format(input: EmailInput): Promise<Rewritten> {
  const code = input.source;
  const notes: string[] = [];
  let html: string;
  if (input.kind === 'mah') html = formatMah(code);
  else {
    const outlook = repairOutlookComments(code);
    const extra = repairStrayBrackets(outlook.text);
    const r = beautifyHtml(extra.text);
    if (!r.ok) throw new AskError(r.error);
    html = r.text;
    if (outlook.count) notes.push(`${outlook.count} broken Outlook comment${outlook.count > 1 ? 's' : ''} repaired`);
    if (extra.count) notes.push(`${extra.count} extra > removed`);
  }
  return { html, before: bytesOf(code), after: bytesOf(html), steps: [], notes };
}
