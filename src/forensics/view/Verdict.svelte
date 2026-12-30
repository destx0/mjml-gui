<!-- pass, fail… of a check, as a word with its sign: the colour is not alone in saying it. -->
<script lang="ts">
  import Icon from '../../ui/kit/Icon.svelte';
  import type { Verdict } from '../headers';

  let { verdict, word }: { verdict: Verdict; word: string } = $props();
  const LOOK = { pass: ['check', 'text-success'], fail: ['close', 'text-danger'], soft: ['alert', 'text-warn'], none: ['minus', 'text-fg-3'] } as const;
</script>

<span class={['inline-flex flex-none items-center gap-1 font-medium', LOOK[verdict][1]]}><Icon name={LOOK[verdict][0]} size={13} />{word}</span>
