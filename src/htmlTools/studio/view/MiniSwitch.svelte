<!-- The switch of a list; 'mixed' where it stands for several, some on. -->
<script lang="ts">
  let { on, label, title = label, onclick }: { on: boolean | 'mixed'; label: string; title?: string; onclick: () => void } = $props();
</script>

<button type="button" role="switch" aria-checked={on} aria-label={label} {title} data-ds="switch" {onclick}></button>
