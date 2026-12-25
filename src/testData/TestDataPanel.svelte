<!--
  Test data, in a project's Data tab and beside Studio's code: which case is
  shown, the values worked out for it, its own values as a tree (or JSON), and
  below them what is missing, the branches no case reaches, and import/export.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { openPalette } from '../core/palette';
  import { createDataTree } from '../templating/dataTree';
  import Button from '../ui/kit/Button.svelte';
  import Icon from '../ui/kit/Icon.svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import SearchField from '../ui/kit/SearchField.svelte';
  import { type PopoverItem, popoverMenu } from '../ui/popover';
  import type { TestDataController, Values } from './controller';
  import { isSample } from './samples';

  type Props = {
    data: TestDataController;
    /** The email drawn with this data: on, and turning it. */
    preview?: { on: boolean; toggle: () => void } | null;
  };
  let { data, preview = null }: Props = $props();

  const JSON_KEY = 'mjml-data-mode';
  const stored = () => {
    try {
      return localStorage.getItem(JSON_KEY) === 'json';
    } catch {
      return false;
    }
  };

  // The controller stays the same for as long as the panel is there.
  // svelte-ignore state_referenced_locally
  const { state: s, actions, host } = data;
  const now = $derived(s.cases[s.active]);
  const count = $derived(s.cases.length);

  /* ---------- the case ---------- */
  let caseEl = $state<HTMLElement>();
  let moreEl = $state<HTMLElement | null>();
  let renaming = $state(false);
  let fileEl = $state<HTMLInputElement>();

  const pickMenu = () => caseEl && popoverMenu(caseEl, s.cases.map((c, i) => ({ label: c.name, checked: i === s.active, run: () => actions.pick(i) })));

  async function pasteXml() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim().startsWith('<')) return void data.say('There is no XML on the clipboard: copy it first', true);
      actions.importXml(text, nameIn(text));
    } catch {
      data.say('The browser doesn’t let the page read the clipboard: use Import XML', true);
    }
  }
  /** Pasted XML has no file name: its type ("APS-B001B.xml"), else its first tag. */
  const nameIn = (text: string) =>
    `${/\btype="([^"/\\]{1,60})"/.exec(text)?.[1] || /<([A-Za-z_][\w.-]*)[\s>]/.exec(text.replace(/<\?[\s\S]*?\?>/, ''))?.[1] || 'test-data'}.xml`;

  function moreMenu() {
    if (!moreEl) return;
    const items: PopoverItem[] = [
      { label: 'Rename this case', run: () => (renaming = true) },
      ...(count > 1 ? [{ label: 'Delete this case', icon: 'trash' as const, run: () => actions.remove(s.active) }] : []),
      'sep',
      { label: 'Paste XML', icon: 'copy', run: () => void pasteXml() },
      ...(host.editXml ? [{ label: `Open ${s.source || 'the XML'}`, icon: 'code' as const, run: host.editXml }] : []),
      ...(s.derived.trim() || s.source ? [] : [{ label: 'Add calculated values…', icon: 'plus' as const, run: editDerived }]),
      { label: 'Edit values as JSON', icon: 'code', checked: json, run: () => setJson(!json) },
      ...(host.clear ? ['sep' as const, { label: 'Remove the test data', icon: 'trash' as const, run: host.clear }] : []),
    ];
    popoverMenu(moreEl, items);
  }

  function rename(input: HTMLInputElement) {
    const from = s.active;
    let done = false;
    const finish = (keep: boolean) => {
      if (done) return;
      done = true;
      renaming = false;
      if (keep) actions.rename(from, input.value);
    };
    input.focus();
    input.select();
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    };
    const onBlur = () => finish(true);
    input.addEventListener('keydown', onKey);
    input.addEventListener('blur', onBlur);
    return () => (done = true);
  }

  /* ---------- values ---------- */
  let query = $state('');
  const words = $derived(query.toLowerCase().split(/\s+/).filter(Boolean));
  const rows = $derived(s.rows.filter((r) => words.every((w) => `${r.name} ${r.value}`.toLowerCase().includes(w))));
  let editing = $state(false);
  let derivedOpen = $state(true);
  let json = $state(stored());
  let jsonError = $state('');
  let jsonText = $state('');

  const editDerived = () => {
    if (host.editDerived) return host.editDerived();
    editing = !editing;
    derivedOpen = true;
  };

  function setJson(on: boolean) {
    json = on;
    try {
      localStorage.setItem(JSON_KEY, on ? 'json' : 'tree');
    } catch {
      // remembered for this visit only
    }
  }
  /** In an XML file from elsewhere 3 comes back as "3": no reason to write over what is typed. */
  const plain = (text: string) => (host.textOnly?.() ? text.replace(/"/g, '') : text);
  /** The values as this field last wrote them: its own echo doesn't move the caret. */
  let wrote = '';
  $effect(() => {
    const text = JSON.stringify(s.values, null, 2);
    if (!json || (wrote && plain(text) === plain(wrote))) return;
    jsonText = wrote = text;
    jsonError = '';
  });
  let jsonTimer: ReturnType<typeof setTimeout>;
  function onJson() {
    clearTimeout(jsonTimer);
    jsonTimer = setTimeout(() => {
      try {
        const values = jsonText.trim() ? JSON.parse(jsonText) : {};
        if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('it must be an object { … }');
        jsonError = '';
        wrote = JSON.stringify(values, null, 2);
        actions.setValues(values);
      } catch (err) {
        jsonError = `Not valid JSON: ${err instanceof Error ? err.message : err}`;
      }
    }, 400);
  }

  // svelte-ignore state_referenced_locally
  const tree = createDataTree({
    onChange: (values) => actions.setValues(values as Values),
    used: data.used,
    startOpen: () => !s.source,
    textOnly: () => !!host.textOnly?.(),
    onFind: (name) => openPalette('%', name),
    sample: (path) => !s.source && isSample(s.values, path),
  });
  let shown = -1;
  const showValues = () => {
    const fresh = shown !== s.shown;
    shown = s.shown;
    if (fresh || JSON.stringify(tree.get()) !== JSON.stringify(s.filled)) tree.set(s.filled, fresh);
    else if (!s.source) tree.refresh();
  };
  function mountTree(node: HTMLElement) {
    node.append(tree.el);
    shown = -1;
    const later = () => tick().then(() => !tree.el.contains(document.activeElement) && showValues());
    tree.el.addEventListener('focusout', later);
    return () => tree.el.removeEventListener('focusout', later);
  }
  $effect(() => {
    void s.values;
    void s.filled;
    // Typing in it: the same values under another name wait until it is left.
    if (s.shown !== shown || !tree.el.contains(document.activeElement)) showValues();
  });
  $effect(() => {
    void s.usage;
    void s.derived;
    tree.refresh();
  });
  $effect(() => tree.filter(query));

  const onSearchKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape' && query) query = '';
    else if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      tree.el.querySelector<HTMLElement>('input')?.focus();
    }
  };

  let derivedTimer: ReturnType<typeof setTimeout>;
  const onDerived = (e: Event & { currentTarget: HTMLTextAreaElement }) => {
    const text = e.currentTarget.value;
    clearTimeout(derivedTimer);
    derivedTimer = setTimeout(() => actions.setDerived(text), 300);
  };

  let copied = $state('');
  async function copyRef(name: string) {
    await navigator.clipboard?.writeText(`$${name}`).catch(() => undefined);
    copied = name;
    setTimeout(() => copied === name && (copied = ''), 1200);
  }

  /* ---------- a file dropped on it ---------- */
  let over = $state(false);
  const xmlIn = (e: DragEvent) => Array.from(e.dataTransfer?.items ?? []).some((i) => i.kind === 'file');
  function drop(e: DragEvent) {
    const file = Array.from(e.dataTransfer?.files ?? []).find((f) => /\.xml$/i.test(f.name) || /xml$/.test(f.type));
    over = false;
    if (!file) return;
    e.preventDefault();
    e.stopPropagation();
    void actions.importFile(file);
  }
</script>

<div
  class={['ui flex h-full min-h-0 flex-col text-xs text-fg', over ? 'bg-primary-soft' : 'bg-chrome']}
  data-test-data
  role="group"
  aria-label="Test data"
  ondragover={(e) => xmlIn(e) && (e.preventDefault(), (over = true))}
  ondragleave={() => (over = false)}
  ondrop={drop}>
  <input
    bind:this={fileEl}
    type="file"
    accept=".xml,text/xml,application/xml"
    hidden
    onchange={(e) => {
      const file = e.currentTarget.files?.[0];
      e.currentTarget.value = '';
      if (file) void actions.importFile(file);
    }} />

  {#if s.empty}
    <p class="px-4 py-6 text-center text-fg-3">Open an email to give it test data.</p>
  {:else if !count}
    <div class="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center" data-start>
      <p class={s.problem ? 'text-danger' : 'text-fg-2'}>{s.problem || 'No test data yet'}</p>
      <div class="flex flex-wrap justify-center gap-1.5">
        {#if s.problem && host.editXml}<Button size="sm" onclick={host.editXml}>Open the XML</Button>{/if}
        <Button size="sm" icon="import" title="Cases from an XML data file: one for every record in it (or drop the file here)" onclick={() => fileEl?.click()}>Import XML</Button>
        <Button size="sm" icon="copy" onclick={() => void pasteXml()}>Paste XML</Button>
        {#if !s.problem}<Button size="sm" icon="plus" title="A first case with a value for everything the email reads" onclick={actions.add}>Start by hand</Button>{/if}
      </div>
      {#if s.message}<p class={s.message.error ? 'text-danger' : 'text-fg-2'} role="status">{s.message.text}</p>{/if}
    </div>
  {:else}
    <div class="flex h-9 flex-none items-center gap-0.5 border-b border-line pl-1.5 pr-1">
      {#if renaming}
        <input {@attach rename} class="h-6 min-w-0 flex-1 rounded-sm bg-field px-1.5 outline-1 outline-primary" value={now?.name} aria-label="Case name" />
      {:else}
        <button
          type="button"
          bind:this={caseEl}
          class="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-sm px-1.5 text-left hover:bg-hover"
          title={now?.title || 'Choose a case'}
          aria-haspopup="menu"
          data-case
          onclick={pickMenu}
          ondblclick={() => (renaming = true)}>
          <span class="truncate-1 font-semibold">{now?.name ?? 'No cases'}</span>
          {#if count > 1}<span class="flex-none tabular-nums text-fg-3">{s.active + 1}/{count}</span>{/if}
          <Icon name="chevron" size={11} class="text-fg-3" />
        </button>
      {/if}
      {#if count > 1}
        <IconButton size="sm" icon="arrowLeft" label="Previous case" onclick={() => actions.step(-1)} />
        <IconButton size="sm" icon="arrowLeft" label="Next case" class="[&_svg]:rotate-180" onclick={() => actions.step(1)} />
      {/if}
      <IconButton size="sm" icon="plus" label="New case (a copy of this one)" onclick={actions.add} />
      {#if preview}
        <IconButton size="sm" icon="eye" label={preview.on ? 'Hide the preview with this data' : 'Preview the email with this data'} aria-pressed={preview.on} onclick={preview.toggle} />
      {/if}
      <IconButton size="sm" icon="more" label="More" bind:el={moreEl} aria-haspopup="menu" onclick={moreMenu} />
    </div>

    {#if !json}
      <div class="flex-none px-2 pt-2">
        <SearchField bind:value={query} placeholder="Search data" aria-label="Search data" onkeydown={onSearchKey} />
      </div>
    {/if}

    <div class="flex min-h-0 flex-1 flex-col overflow-auto">
      {#if s.derived.trim() || s.source || editing}
        <section class="flex-none border-b border-line py-1" aria-label="Derived values" data-derived>
          <div class="group flex h-7 items-center gap-1 pl-1.5 pr-1">
            <button type="button" class="flex min-w-0 flex-1 items-center gap-1 text-left text-fg-2 hover:text-fg" aria-expanded={derivedOpen} title="Calculated before the email, for every case: what the Java side computes" onclick={() => (derivedOpen = !derivedOpen)}>
              <Icon name="chevron" size={11} class={derivedOpen ? '' : '-rotate-90'} />
              <span class="font-semibold">Calculated</span>
              {#if s.guesses}<span class="truncate-1 text-warn" title="Lines marked “guess” or “unknown”: set the real rule">{s.guesses} to check</span>{/if}
            </button>
            <Button size="sm" variant="ghost" aria-pressed={host.editDerived ? undefined : editing} title={host.editDerived ? 'Open derived.vm in the code editor' : 'Velocity #set lines, run before the email for every case'} onclick={editDerived}>{editing ? 'Done' : 'Edit'}</Button>
          </div>
          {#if derivedOpen}
            {#if editing}
              <textarea
                class="mx-2 mb-1 block h-40 w-[calc(100%-16px)] resize-y rounded-sm bg-code p-2 font-mono text-2xs text-fg outline-none focus:outline-1 focus:outline-primary"
                spellcheck="false"
                wrap="off"
                aria-label="Lines that calculate values"
                placeholder={'#set($fullName = "$firstName $lastName")'}
                value={s.derived}
                onkeydown={(e) => e.stopPropagation()}
                oninput={onDerived}></textarea>
            {/if}
            {#if s.derivedError}<p class="px-3 pb-1 text-danger" role="alert">{s.derivedError}</p>{/if}
            {#each rows as r (r.name)}
              <div class="flex min-h-6 items-center gap-2 pl-6 pr-3 hover:bg-hover">
                <button type="button" class="truncate-1 w-[38%] flex-none text-left text-fg-2 hover:text-primary" title={`Copy $${r.name}${r.overrides ? ' (over the value the XML gives)' : ''}`} onclick={() => copyRef(r.name)}>{copied === r.name ? 'Copied' : r.name}</button>
                <span class={['truncate-1 min-w-0 flex-1', !r.value && 'text-fg-3']} title={r.full}>{r.value || 'empty'}</span>
              </div>
            {/each}
          {/if}
        </section>
      {/if}

      {#if json}
        <textarea
          class="min-h-24 flex-1 resize-none bg-code p-3 font-mono text-2xs outline-none"
          spellcheck="false"
          aria-label="Test data (JSON)"
          bind:value={jsonText}
          onkeydown={(e) => e.stopPropagation()}
          oninput={onJson}></textarea>
        {#if jsonError}<p class="flex-none px-3 py-1.5 text-danger" role="alert">{jsonError}</p>{/if}
      {:else}
        <div class="contents" {@attach mountTree}></div>
      {/if}
    </div>

    {#if s.missing.length}
      <div class="flex min-h-8 flex-none items-center gap-2 border-t border-line pl-3 pr-1.5 text-fg-2" data-missing>
        <span class="truncate-1 min-w-0 flex-1" title={`The email reads these and no value gives them:\n${s.missing.join('\n')}`}><b class="font-semibold text-warn">{s.missing.length} not set</b> {s.missing.slice(0, 3).join(', ')}{s.missing.length > 3 ? '…' : ''}</span>
        <Button size="sm" variant="ghost" title="Draft a line that works out each one" onclick={actions.fill}>Add</Button>
      </div>
    {/if}
    {#if s.cover}
      <div class="flex min-h-8 flex-none items-center gap-2 border-t border-line pl-3 pr-1.5 text-fg-2" data-cover>
        <span
          class="truncate-1 min-w-0 flex-1"
          title={s.cover.missed.length ? `No case reaches:\n${s.cover.missed.slice(0, 12).join('\n')}${s.cover.missed.length > 12 ? '\n…' : ''}` : 'Every #if, #elseif and #else is reached by at least one case'}>
          {#if s.cover.missed.length}<b class="font-semibold text-warn">{s.cover.total - s.cover.missed.length} of {s.cover.total}</b> branches reached{:else}All {s.cover.total} branches reached{/if}
        </span>
        {#if s.cover.missed.length}
          <Button size="sm" variant="ghost" disabled={!!s.busy} title="Add cases that reach the branches none does" onclick={actions.cover}>{s.busy === 'cover' ? 'Working…' : 'Add cases'}</Button>
        {/if}
      </div>
    {/if}
    {#if s.message}
      <p class={['flex-none border-t border-line px-3 py-1.5', s.message.error ? 'text-danger' : 'text-fg-2']} role="status">{s.message.text}</p>
    {/if}
    <div class="flex h-9 flex-none items-center gap-0.5 border-t border-line px-1.5">
      <Button size="sm" variant="ghost" icon="import" title="Cases from an XML data file: one for every record in it (or drop the file here)" onclick={() => fileEl?.click()}>Import XML</Button>
      <span class="flex-1"></span>
      <Button size="sm" variant="ghost" icon="mail" disabled={!now || !!s.busy} title="Download the email with this case’s data as a .eml file (opens in Outlook, Apple Mail…)" onclick={() => actions.exportEml(s.active)}>.eml</Button>
      {#if count > 1}
        <Button size="sm" variant="ghost" disabled={!!s.busy} title={`Download the email with every case’s data: ${count} .eml files in a zip`} onclick={() => actions.exportEml(null)}>{s.busy === 'eml' ? 'Working…' : 'All'}</Button>
      {/if}
    </div>
  {/if}
</div>
