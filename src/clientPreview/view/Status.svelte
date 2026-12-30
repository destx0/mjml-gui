<!-- One line about a draw: drawing, how much the inbox changed, or why it failed. -->
<script lang="ts">
  import Icon from '../../ui/kit/Icon.svelte';
  import type { StatusLine } from '../ui';

  let { line, class: cls = '' }: { line: StatusLine; class?: string } = $props();
  const LOOK = {
    busy: ['spinner', 'text-primary'],
    ok: ['check', 'text-success'],
    warn: ['alert', 'text-warn'],
    error: ['alert', 'text-danger'],
  } as const;
</script>

<span class={['flex min-w-0 cursor-default items-center gap-1.5 text-2xs', line.level === 'error' ? 'text-danger' : 'text-fg-2', cls]} title={line.title} data-level={line.level} data-status>
  <Icon name={LOOK[line.level][0]} size={13} class={LOOK[line.level][1]} /><span class="truncate-1">{line.text}</span>
</span>
