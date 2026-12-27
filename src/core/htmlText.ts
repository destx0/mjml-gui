/** Text ⇄ how HTML writes it. */

let decoder: HTMLTextAreaElement | null = null;

/** `Tom &amp; Jerry&#39;s` → `Tom & Jerry's`, whatever the entity. */
export function decodeEntities(raw: string): string {
  if (!/&/.test(raw)) return raw;
  if (typeof document === 'undefined') return raw;
  decoder = decoder || document.createElement('textarea');
  decoder.innerHTML = raw;
  return decoder.value;
}
