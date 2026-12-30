<!-- What goes in a review page: its title, a word to the reviewers, test cases and inboxes. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { CLIENT_GROUPS, CLIENT_VARIANTS } from '../../clientPreview/clients';
  import TextInput from '../../ui/kit/TextInput.svelte';

  type Props = { title: string; cases: string[]; clients: string[] };
  let { title, cases, clients }: Props = $props();

  let name = $state(untrack(() => title));
  let note = $state('');
  let inCases = $state<boolean[]>(untrack(() => cases.map((_, i) => i < 6)));
  let inClients = $state<string[]>(untrack(() => clients.filter((id) => CLIENT_VARIANTS.some((v) => v.id === id))));
  let doing = $state('');
  let wrong = $state('');

  const nCases = $derived(cases.length ? inCases.filter(Boolean).length : 1);
  const pictures = $derived(nCases * inClients.reduce((n, id) => n + (CLIENT_VARIANTS.find((v) => v.id === id)?.dark ? 2 : 1), 0));

  export const busy = (text: string) => ((doing = text), (wrong = ''));
  export const fail = (text: string) => (wrong = text);
  export function choice() {
    if (doing) return null;
    const picked = cases.flatMap((_, i) => (inCases[i] ? [i] : []));
    if (!picked.length) return fail('Tick at least one test case'), null;
    return { title: name.trim() || title, note: note.trim(), cases: picked, clients: $state.snapshot(inClients) };
  }
  const toggle = (id: string, on: boolean) => (inClients = on ? [...inClients, id] : inClients.filter((c) => c !== id));
</script>

<div class="grid gap-3 text-xs" inert={!!doing} data-review-form>
  <label class="grid gap-1.5"><span class="text-fg-2">Title</span><TextInput bind:value={name} maxlength={200} /></label>
  <label class="grid gap-1.5"
    ><span class="text-fg-2">Message to the reviewers</span>
    <textarea bind:value={note} rows="1" maxlength="1000" placeholder="Please check the prices by Friday" class="field-sizing-content max-h-24 w-full resize-none rounded-md border border-line bg-field px-2.5 py-1.5 text-fg"></textarea></label>
  {#if cases.length > 1}
    <fieldset class="m-0 min-w-0 border-0 p-0">
      <legend class="mb-1.5 p-0 text-fg-2">Test data</legend>
      <div class="grid max-h-28 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto">
        {#each cases as c, i (i)}<label class="flex min-w-0 items-center gap-2"><input type="checkbox" bind:checked={inCases[i]} class="accent-(--mj-accent)" /><span class="truncate-1" title={c}>{c || 'Email'}</span></label>{/each}
      </div>
    </fieldset>
  {/if}
  <fieldset class="m-0 min-w-0 border-0 p-0">
    <legend class="mb-1.5 p-0 text-fg-2" title="As designed is always in it, for computers and phones, light and dark">Inboxes, besides as designed</legend>
    <div class="grid grid-cols-[84px_minmax(0,1fr)] gap-x-3 gap-y-1.5">
      {#each CLIENT_GROUPS as g (g)}
        <span class="text-fg-3">{g}</span>
        <div class="flex flex-wrap gap-x-4 gap-y-1">
          {#each CLIENT_VARIANTS.filter((v) => v.group === g) as v (v.id)}<label class="flex items-center gap-1.5" title={v.name}><input type="checkbox" checked={inClients.includes(v.id)} onchange={(e) => toggle(v.id, e.currentTarget.checked)} class="accent-(--mj-accent)" />{v.short}</label>{/each}
        </div>
      {/each}
    </div>
  </fieldset>
</div>
<p class={['mt-3 min-h-4 text-xs', wrong ? 'text-danger' : 'text-fg-3']} aria-live="polite" data-review-status>{wrong || doing || (pictures ? `Draws the email ${pictures === 1 ? 'once' : `${pictures} times`}` : '')}</p>
