/**
 * VM comments in MJML source (`<!--[vm #if(…)]-->`) and the blocks they
 * form: #if → #elseif/#else → #end, #foreach → #end. Pure (no Monaco) so the
 * code view's highlighting, folding and checks share one tested reading.
 */

export type VmRole = 'open' | 'mid' | 'close' | 'line';

export interface VmDirective {
  /** Offsets of the whole comment, `<!--[vm` … `]-->`. */
  start: number;
  end: number;
  /** The Velocity code inside, trimmed. */
  code: string;
  /** Leading directive name (`if`, `foreach`, `end`…), `##` for a note, `$` for output. */
  keyword: string;
  role: VmRole;
}

export interface VmBlock {
  /** Indexes into `directives`. */
  open: number;
  mids: number[];
  /** null: never closed. */
  close: number | null;
}

export interface VmScan {
  directives: VmDirective[];
  blocks: VmBlock[];
  /** #else / #elseif / #end with no block to belong to. */
  stray: number[];
}

const VM_RE = /<!--\[vm\s([\s\S]*?)\]-->/g;
const OPENERS = new Set(['if', 'foreach', 'macro', 'define']);
const MIDS = new Set(['elseif', 'else']);
/** Strings out of the way before counting directives. */
const stripStrings = (code: string) => code.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');

function classify(code: string): Pick<VmDirective, 'keyword' | 'role'> {
  if (code.startsWith('##') || code.startsWith('#*')) return { keyword: '##', role: 'line' };
  const lead = /^#\{?([a-zA-Z]+)\}?/.exec(code);
  if (!lead) return { keyword: code.startsWith('$') ? '$' : '', role: 'line' };
  const keyword = lead[1];
  const bare = stripStrings(code);
  const opens = (bare.match(/#\{?(?:if|foreach|macro|define)\b/g) || []).length;
  const ends = (bare.match(/#\{?end\b\}?/g) || []).length;
  // `#if(…)…#end` in one comment is complete on its own.
  if (opens && opens === ends) return { keyword, role: 'line' };
  if (OPENERS.has(keyword)) return { keyword, role: 'open' };
  if (MIDS.has(keyword)) return { keyword, role: 'mid' };
  if (keyword === 'end') return { keyword, role: 'close' };
  return { keyword, role: 'line' };
}

export function scanVm(src: string): VmScan {
  const directives: VmDirective[] = [];
  const blocks: VmBlock[] = [];
  const stray: number[] = [];
  const stack: VmBlock[] = [];
  const re = new RegExp(VM_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const code = m[1].trim();
    const index = directives.length;
    const d: VmDirective = { start: m.index, end: m.index + m[0].length, code, ...classify(code) };
    directives.push(d);
    if (d.role === 'open') {
      const block = { open: index, mids: [], close: null };
      blocks.push(block);
      stack.push(block);
    } else if (d.role === 'mid') {
      const top = stack[stack.length - 1];
      // #else / #elseif only belong to an #if.
      top && directives[top.open].keyword === 'if' ? top.mids.push(index) : stray.push(index);
    } else if (d.role === 'close') {
      const top = stack.pop();
      top ? (top.close = index) : stray.push(index);
    }
  }
  return { directives, blocks, stray };
}

/** The block a directive opens, continues or closes. */
export function blockOf(scan: VmScan, index: number): VmBlock | null {
  return scan.blocks.find((b) => b.open === index || b.close === index || b.mids.includes(index)) || null;
}

/** Short label for a block's opener (end-of-block hints): `#if($lead.Tier == "Gold")`. */
export const blockLabel = (code: string, max = 48) => {
  const first = code.split('\n')[0].trim();
  return first.length > max ? `${first.slice(0, max - 1)}…` : first;
};
