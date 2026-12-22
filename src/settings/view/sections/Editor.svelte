<script lang="ts">
  import type { SectionContext } from '../../ui';
  import { fromStore } from '../../../ui/kit/store';
  import { appPreferences, codeFont } from '../../preferences';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';
  import Settings from '../Settings.svelte';

  let { ctx }: { ctx: SectionContext } = $props();

  const prefs = fromStore(appPreferences.get, appPreferences.subscribe);
  const p = $derived(prefs.current);

  const sample = $derived.by(() => {
    const ind = p.editorInsertSpaces ? ' '.repeat(p.editorTabSize) : '\t';
    return [`<table role="presentation" width="600">`, `${ind}#if($lead.Vip)`, `${ind}${ind}<tr><td style="padding: 16px;">Hello, $lead.FirstName!</td></tr>`, `${ind}#end`, `</table>`];
  });
</script>

<Group title="How it looks">
  <Row label="Sample" keywords="preview sample code monaco" stack bare>
    <pre
      class="w-full overflow-x-auto rounded-lg bg-code px-4 py-3 text-fg-2 shadow-[inset_0_0_0_1px_var(--mj-line)]"
      style="font-family:{codeFont(p)};font-size:{p.editorFontSize}px;font-weight:{p.editorFontWeight};letter-spacing:{p.editorLetterSpacing}px;tab-size:{p.editorTabSize};line-height:{Math.round(p.editorFontSize * p.editorLineHeight)}px;white-space:{p.editorWordWrap ? 'pre-wrap' : 'pre'};font-variant-ligatures:{p.editorLigatures
        ? 'normal'
        : 'none'}">{#each sample as line, i}{#if p.editorLineNumbers !== 'off'}<span class="select-none text-fg-3 opacity-60">{String(p.editorLineNumbers === 'relative' ? Math.abs(i - 2) || 3 : i + 1).padStart(2, ' ')}  </span>{/if}{line}{'\n'}{/each}</pre>
  </Row>
</Group>

<Settings section="editor" {ctx} />
