/** A raw message as coloured pieces, with the headers a send changes and long base64 runs folded. */

export interface HeaderChange {
  name: string;
  /** New value; undefined removes the header. */
  value?: string;
}

export interface SourcePiece {
  /** `key`: a header's name. `dim`: a part boundary. `del` / `add`: a header this send removes / writes. `fold`: base64 left out. */
  kind: 'text' | 'key' | 'dim' | 'del' | 'add' | 'fold';
  text: string;
}

const B64_LINE = /^[A-Za-z0-9+/]{24,}={0,2}$/;
const FOLD_AFTER = 3;

export function sourcePieces(text: string, changes: HeaderChange[] = []): SourcePiece[] {
  const out: SourcePiece[] = [];
  let plain: string[] = [];
  const flush = () => {
    plain.length && out.push({ kind: 'text', text: plain.join('') });
    plain = [];
  };
  const put = (kind: SourcePiece['kind'], value: string) => {
    if (kind === 'text') return void plain.push(value);
    flush();
    out.push({ kind, text: value });
  };
  const nl = () => put('text', '\n');
  const headerLine = (line: string) => {
    const i = line.indexOf(':');
    if (i > 0 && !/\s/.test(line.slice(0, i))) {
      put('key', line.slice(0, i + 1));
      put('text', line.slice(i + 1));
    } else put('text', line);
  };

  const lines = text.split(/\r?\n/);
  let i = 0;
  // Top-level headers, continuation lines grouped with their header.
  const head: string[][] = [];
  for (; i < lines.length && lines[i] !== ''; i++) {
    if (/^[ \t]/.test(lines[i]) && head.length) head[head.length - 1].push(lines[i]);
    else head.push([lines[i]]);
  }
  const pending = new Map(changes.map((c) => [c.name.toLowerCase(), c]));
  const add = (name: string, value: string) => (put('add', `${name}: ${value}`), nl());
  head.forEach((group) => {
    const name = group[0].slice(0, Math.max(0, group[0].indexOf(':'))).trim();
    const change = pending.get(name.toLowerCase());
    if (!change) return group.forEach((line) => (headerLine(line), nl()));
    pending.delete(name.toLowerCase());
    put('del', group.join('\n'));
    nl();
    change.value !== undefined && add(name, change.value);
  });
  pending.forEach((c) => c.value !== undefined && add(c.name, c.value));

  // Body: boundaries dim, part headers highlighted, base64 runs folded.
  let inPartHead = false;
  while (i < lines.length) {
    const line = lines[i];
    if (/^--\S+$/.test(line)) {
      put('dim', line);
      nl();
      inPartHead = !line.endsWith('--') || line.length < 5;
      i++;
      continue;
    }
    if (inPartHead) {
      if (line === '') inPartHead = false;
      headerLine(line);
      nl();
      i++;
      continue;
    }
    if (B64_LINE.test(line)) {
      let j = i;
      while (j < lines.length && B64_LINE.test(lines[j])) j++;
      lines.slice(i, Math.min(j, i + FOLD_AFTER)).forEach((l) => (put('text', l), nl()));
      if (j - i > FOLD_AFTER) {
        put('fold', lines.slice(i + FOLD_AFTER, j).join('\n'));
        nl();
      }
      i = j;
      continue;
    }
    put('text', line);
    i < lines.length - 1 && nl();
    i++;
  }
  flush();
  return out;
}
