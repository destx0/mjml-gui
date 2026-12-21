/** caniemail text: `code` spans and [links](https://…), as pieces to render. */
export type RichPiece = { kind: 'text'; text: string } | { kind: 'code'; text: string } | { kind: 'link'; text: string; href: string };

export function richPieces(text: string): RichPiece[] {
  const out: RichPiece[] = [];
  String(text || '')
    .split(/`([^`]+)`/)
    .forEach((part, i) => {
      if (i % 2) return out.push({ kind: 'code', text: part });
      part.split(/\[([^\]]+)\]\((https?:[^)\s]+)\)/).forEach((bit, j, all) => {
        if (j % 3 === 1) out.push({ kind: 'link', text: bit, href: all[j + 1] });
        else if (j % 3 === 0 && bit) out.push({ kind: 'text', text: bit });
      });
    });
  return out;
}
