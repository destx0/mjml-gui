<!-- Classic Outlook: drawn by the model, or for real by Word or Outlook on a Windows PC. -->
<script lang="ts">
  import Icon from '../../ui/kit/Icon.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import { type OutlookEngine, type OutlookStatus, WORKER_HINT } from '../realOutlook';

  type Props = { engine: OutlookEngine; worker: OutlookStatus | null; onpick: (engine: OutlookEngine) => void; onrefresh: () => void };
  let { engine, worker, onpick, onrefresh }: Props = $props();

  const on = $derived(engine !== 'model' && !!worker?.engines[engine]);
  const tip = $derived(
    on
      ? `The mahMail worker is running on this PC (${engine === 'word' ? 'Word' : 'Outlook'})`
      : worker?.online
        ? 'The worker is running, but Outlook isn’t installed on this PC: use Word'
        : `The mahMail worker isn’t running on this PC. ${WORKER_HINT}`,
  );
  const ENGINES: { value: OutlookEngine; label: string; title: string }[] = [
    { value: 'model', label: 'Model', title: 'Model: instant, redrawn as you edit (approximate)' },
    { value: 'word', label: 'Word', title: 'Real render by Word, Classic Outlook’s HTML engine, on this Windows PC (about 2 s; needs the mahMail worker)' },
    { value: 'outlook', label: 'Outlook', title: 'Real render in Classic Outlook itself on this Windows PC (slower; needs the mahMail worker)' },
  ];
</script>

<div class="flex shrink-0 items-center gap-1.5" data-engine={engine}>
  <Segmented size="sm" label="Classic Outlook render" value={engine} onchange={onpick} options={ENGINES} />
  {#if engine !== 'model'}
    <span role="img" aria-label={tip} title={tip} class={on ? 'text-success' : 'text-warn'} data-worker={on ? 'on' : 'off'}><Icon name={on ? 'check' : 'alert'} size={13} /></span>
    <IconButton size="sm" icon="reset" label="Render again, skipping the server’s cache" onclick={onrefresh} data-act="refresh" />
  {/if}
</div>
