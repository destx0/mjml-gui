<!-- Files of a version or of the changes, each with what happened to it. -->
<script lang="ts">
  import { LETTER, LETTER_CLASS, LETTER_TITLE } from './types';

  type Props = { files: { path: string; state?: string; /** In short, after its name. */ note?: string }[]; active?: string; label: string; onpick: (path: string) => void; class?: string };
  let { files, active, label, onpick, class: cls = '' }: Props = $props();
</script>

<ul class={['list-none', cls]} aria-label={label}>
  {#each files as f (f.path)}
    <li>
      <button
        type="button"
        data-ds="row"
        class={['flex w-full items-center gap-1.5 px-2 text-left', f.path === active ? 'font-medium' : 'text-fg-2 hover:text-fg']}
        title={f.state ? `${f.path}\n${LETTER_TITLE[f.state]}` : f.path}
        aria-current={f.path === active ? 'true' : undefined}
        data-file={f.path}
        onclick={() => onpick(f.path)}>
        {#if f.state}<span class={['w-3 flex-none text-center font-mono text-2xs font-semibold', LETTER_CLASS[f.state]]}>{LETTER[f.state]}</span>{/if}
        <!-- The name matters most: a long path is cut at its start. -->
        <span class="truncate-1 min-w-0 flex-1 font-mono text-2xs [direction:rtl]"><bdi>{f.path}</bdi></span>
        {#if f.note}<span class="truncate-1 max-w-[45%] flex-none text-2xs text-fg-3">{f.note}</span>{/if}
      </button>
    </li>
  {/each}
</ul>
