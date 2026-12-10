/**
 * Layers show what's in each row, not only its type: "Text  Hi {{lead…",
 * "Image  logo.png", "Section  Gold members get…". In a long email every row
 * would otherwise read "Section". The summary is a dim span next to the
 * name, so renaming (double-click) still edits the name only.
 */
import type { Component, Editor } from 'grapesjs';

const MAX = 48;
const clean = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

const textOf = (cmp: Component) => {
  try {
    return clean(cmp.getInnerHTML?.() || '');
  } catch {
    return '';
  }
};

/** Short description of a component's content ('' when nothing useful). */
export function layerSummary(cmp: Component): string {
  const type = String(cmp.get('type') || '');
  const attrs = cmp.getAttributes?.() || {};
  let out = '';
  if (type === 'mah-row' && !cmp.get('custom-name')) {
    const n = cmp.components().length;
    out = `${n} ${n === 1 ? 'col' : 'cols'}`;
  } else if (type === 'mj-text' || type === 'mj-button' || type === 'mj-navbar-link' || type === 'mj-social-element') out = textOf(cmp);
  else if (type === 'mj-image' || type === 'mj-carousel-image') out = String(attrs.alt || '') || String(attrs.src || cmp.get('src') || '').split(/[/?#]/).filter(Boolean).pop() || '';
  else if (['mj-section', 'mj-wrapper', 'mj-hero', 'mj-group', 'mj-column'].includes(type) && !cmp.get('custom-name')) {
    // The first text inside, or the first image's alt/file.
    let first: Component | undefined;
    cmp.onAll((c) => {
      if (first || c === cmp) return;
      const t = String(c.get('type'));
      if ((t === 'mj-text' || t === 'mj-button') && textOf(c)) first = c;
    });
    if (first) out = textOf(first);
    else {
      const img = cmp.findType('mj-image')[0] as Component | undefined;
      img && (out = layerSummary(img));
    }
  }
  return out.length > MAX ? `${out.slice(0, MAX - 1)}…` : out;
}

export default function mountLayerSummaries(editor: Editor, host: HTMLElement) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let alive = true;

  const paint = () => {
    timer = null;
    if (!alive || !editor.Components) return;
    observer.disconnect();
    editor.getWrapper()?.onAll((cmp) => {
      const layerEl = (cmp as any).viewLayer?.el as HTMLElement | undefined;
      const inner = layerEl?.querySelector(':scope > .gjs-layer-title-c .gjs-layer-title-inn');
      if (!inner) return;
      const text = layerSummary(cmp);
      let span = inner.querySelector(':scope > .mjl-sum') as HTMLElement | null;
      if (!text) return span?.remove();
      if (!span) {
        span = document.createElement('span');
        span.className = 'mjl-sum';
        inner.appendChild(span);
      }
      if (span.textContent !== text) span.textContent = text;
      span.title = text;
    });
    observer.observe(host, { childList: true, subtree: true });
  };
  const schedule = () => {
    if (alive && !timer) timer = setTimeout(paint, 150);
  };
  // Rows render lazily (opening a section) and re-render on renames.
  const observer = new MutationObserver(schedule);
  observer.observe(host, { childList: true, subtree: true });
  editor.on('component:update component:add component:remove load', schedule);
  editor.on('destroy', () => {
    alive = false;
    observer.disconnect();
    timer && clearTimeout(timer);
  });
  schedule();
}
