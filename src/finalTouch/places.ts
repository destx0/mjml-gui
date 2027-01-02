/** What a tool did, as places in the code: how many it repaired, and where. */
import { type DiffRange, diffForSplit } from '../codeEditor/splitDiff';
import { TOOLS, type ToolId, type ToolRun, deltaText } from '../htmlTools/toolsInfo';

const AUTOFIX = new Set(TOOLS.filter((t) => t.group === 'Autofix').map((t) => t.id));

/** Beside each tool: "2 fixed" for a repair, "−4.1 KB" for the others; nothing where it changed nothing. */
export function stepTexts(input: string, run: ToolRun): Partial<Record<ToolId, string>> {
  const out: Partial<Record<ToolId, string>> = {};
  let before = input;
  for (const step of run.steps) {
    if (step.html !== before) {
      const d = AUTOFIX.has(step.id) ? diffForSplit(before, step.html) : null;
      const n = d ? Math.max(d.removed.length, d.added.length) : 0;
      out[step.id] = n ? `${n} fixed` : deltaText(step);
    }
    before = step.html;
  }
  return out;
}

export interface Places {
  input: DiffRange[];
  output: DiffRange[];
}

/**
 * Where one tool worked: in the input what it alone changes, in the output what
 * is different without it (the other tools move the code about in between).
 */
export function placesOf(texts: { input: string; alone: string; without: string; output: string }): Places {
  return {
    input: diffForSplit(texts.input, texts.alone)?.removed ?? [],
    output: diffForSplit(texts.without, texts.output)?.added ?? [],
  };
}
