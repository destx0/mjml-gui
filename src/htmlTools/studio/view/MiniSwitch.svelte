<!-- The small switch of a dense list; 'mixed' where it stands for several, some on. -->
<script lang="ts">
  let { on, label, title = label, onclick }: { on: boolean | 'mixed'; label: string; title?: string; onclick: () => void } = $props();
</script>

<button
  type="button"
  role="switch"
  aria-checked={on}
  aria-label={label}
  {title}
  class={['relative h-3.5 w-6 flex-none rounded-full transition-colors', on === 'mixed' ? 'bg-primary-soft-2' : on ? 'bg-primary' : 'bg-raised-2']}
  {onclick}>
  <span
    class={[
      'absolute left-0.5 top-0.5 size-2.5 rounded-full transition-transform',
      on === 'mixed' ? 'translate-x-[5px] bg-primary' : on ? 'translate-x-2.5 bg-primary-foreground' : 'bg-fg-2',
    ]}></span>
</button>
