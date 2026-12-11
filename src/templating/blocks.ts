/** Elements panel: "Logic" blocks from the active template language's snippets. */
import type { Editor } from 'grapesjs';
import { getTemplateLanguage } from '.';
import { markerDef } from './component';
import { LOGIC_TAGS } from './logic';
import { logicDef } from './logicBlocks';
import type { TemplateLanguage } from './types';

/**
 * A snippet's content: `#if` … `#else` … `#end` and `#foreach` … `#end` as a
 * container (moves and deletes whole), anything else as markers.
 */
export function snippetContent(lang: TemplateLanguage, markers: string[]): any[] {
  const infos = markers.map((m) => lang.describe(m));
  const first = infos[0];
  const lastAt = markers.length - 1;
  const nestable =
    markers.length >= 2 &&
    first.role === 'open' &&
    (first.family === 'if' || first.family === 'loop') &&
    infos[lastAt].role === 'close' &&
    infos.slice(1, -1).every((i) => i.role === 'branch' && first.family === 'if');
  if (!nestable) return markers.map(markerDef);
  const branches = markers.slice(1, -1).map((m, i) => logicDef(infos[i + 1].keyword === '#else' ? LOGIC_TAGS.else : LOGIC_TAGS.elseif, m));
  const end = markers[lastAt] !== lang.wrap.condition[1] ? markers[lastAt] : '';
  return [logicDef(first.family === 'if' ? LOGIC_TAGS.if : LOGIC_TAGS.each, markers[0], branches, end)];
}

const svg = (body: string) =>
  `<svg class="mj-block-icon" viewBox="0 0 48 48" style="fill:none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const A = 'fill="currentColor" fill-opacity=".2" stroke="none"';
const bar = (y: number, w = 30) => `<rect x="9" y="${y}" width="${w}" height="5" rx="1.5" ${A}/><rect x="9" y="${y}" width="${w}" height="5" rx="1.5"/>`;
const block = (y: number, h: number) => `<rect x="14" y="${y}" width="25" height="${h}" rx="2" stroke-dasharray="3 3" stroke-opacity=".55"/>`;

const MEDIA: Record<string, string> = {
  if: svg(`${bar(8, 18)}${block(16, 14)}${bar(34, 10)}`),
  'if-else': svg(`${bar(6, 18)}${block(13, 8)}${bar(23, 12)}${block(30, 6)}${bar(38, 10)}`),
  foreach: svg(`${bar(8, 22)}${block(16, 14)}${bar(34, 10)}<path d="M41 18v10" stroke-opacity=".6"/><path d="m38.5 25.5 2.5 2.5 2.5-2.5" stroke-opacity=".6"/>`),
  set: svg(`${bar(14)}<path d="M15 28h18M15 33h18" stroke-opacity=".55"/>`),
  comment: svg(`<path d="M12 16h24M12 22h18M12 28h21" stroke-dasharray="2 3"/><path d="M9 11v24" stroke-opacity=".45"/>`),
  output: svg(`<path d="M20 15c-3 0-4 1.5-4 4v2.5c0 1.5-1 2.5-3 2.5 2 0 3 1 3 2.5V29c0 2.5 1 4 4 4M28 15c3 0 4 1.5 4 4v2.5c0 1.5 1 2.5 3 2.5-2 0-3 1-3 2.5V29c0 2.5-1 4-4 4"/>`),
};

export default function loadTemplateBlocks(editor: Editor) {
  const lang = getTemplateLanguage(editor);
  if (!lang) return;
  lang.snippets.forEach((snippet) => {
    editor.Blocks.add(`tpl-${snippet.id}`, {
      label: snippet.label,
      category: { id: 'logic', label: 'Logic', order: 90 } as any,
      media: MEDIA[snippet.id] || MEDIA.output,
      content: snippetContent(lang, snippet.markers) as any,
      attributes: { title: snippet.markers.join(' … ') },
    } as any);
  });
  // Dropped: select the first marker and put the cursor in its code.
  editor.on('block:drag:stop', (cmp: any, block: any) => {
    if (!String(block?.id || '').startsWith('tpl-') || !cmp) return;
    const first = Array.isArray(cmp) ? cmp[0] : cmp;
    first && setTimeout(() => {
      editor.select(first);
      editor.trigger('template:marker:edit', first);
    });
  });
}
