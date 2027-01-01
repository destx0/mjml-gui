<!-- The open email: its subject (editable for this send), and its source or how it looks. -->
<script lang="ts">
  import { esc, plural } from '../../core/dom';
  import { previewHtml } from '../../emlParse';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import type { Sender } from '../sender.svelte';

  let { sender }: { sender: Sender } = $props();

  const item = $derived(sender.selected);
  const c = $derived(item.compiled);
  /** The subject while it's being typed. */
  let draft = $state<string | null>(null);
  let subject = $state<HTMLTextAreaElement>();

  const size = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
  const meta = $derived.by(() => {
    const parts = c ? c.inline.length + c.attachments.length : 0;
    if (item.isDesign) return parts ? `${plural(parts, 'image')} embedded` : '';
    return `${size(item.size)}${c?.attachments.length ? `, ${plural(c.attachments.length, 'attachment')}` : ''}`;
  });
  const page = $derived(
    sender.view !== 'preview' || !c ? '' : c.html ? previewHtml(c.html, c.inline) : `<pre style="margin:0;padding:24px;white-space:pre-wrap;font:13px/1.6 ui-monospace,monospace;color:#222">${esc(c.text)}</pre>`,
  );

  /** The email is in its frame: until then the frame is a white sheet. */
  let drawn = $state(false);

  /** Folded base64 opened, by its place in the source of this email. */
  let unfolded = $state.raw<{ of: unknown; at: number[] }>({ of: null, at: [] });
  const isOpen = (n: number) => unfolded.of === item && unfolded.at.includes(n);
  const unfold = (n: number) => (unfolded = { of: item, at: unfolded.of === item ? [...unfolded.at, n] : [n] });
  const lines = (text: string) => text.split('\n').length;

  /** Take what's typed; also before a send. */
  export function commitSubject() {
    if (draft === null) return;
    sender.setSubject(item, draft);
    draft = null;
  }
  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !(e.ctrlKey || e.metaKey)) (e.preventDefault(), subject?.blur());
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    draft = null;
    subject?.blur();
  }
</script>

<div class="flex min-h-11 flex-none items-start gap-2 border-b border-line py-2 pl-4 pr-2.5">
  <textarea
    bind:this={subject}
    bind:value={() => draft ?? item.subjectLine, (v) => (draft = v.replace(/\s*\n\s*/g, ' '))}
    rows="1"
    spellcheck="false"
    aria-label="Subject"
    placeholder="No subject"
    title={item.changed ? `Was: ${item.original || 'no subject'}` : 'Click to change the subject for this send'}
    class={['field-sizing-content min-w-0 flex-1 resize-none rounded-sm px-1 py-0.5 text-md font-semibold tracking-tight hover:bg-hover focus:bg-field', item.changed && 'text-override']}
    data-subject-field
    data-changed={item.changed || undefined}
    {onkeydown}
    onblur={commitSubject}></textarea>
  {#if item.changed}<IconButton icon="reset" class="text-override" label={`Back to “${item.original || 'no subject'}”`} onclick={() => sender.setSubject(item, undefined)} />{/if}
  <span class="mr-1 flex-none self-center text-2xs text-fg-3 max-[640px]:hidden">{meta}</span>
  <Segmented
    label="View"
    value={sender.view}
    options={[
      { value: 'preview', label: 'Preview' },
      { value: 'source', label: 'Source' },
    ]}
    onchange={(v) => (sender.view = v)} />
</div>
<div class="relative min-h-0 flex-1 bg-canvas">
  {#if !c}
    <p class="grid h-full place-items-center text-fg-3 [animation:mj-fade_.2s_ease-out_.3s_both]">{item.error || 'Compiling…'}</p>
  {:else if sender.view === 'preview'}
    <iframe class={['absolute inset-0 size-full border-0 bg-white transition-opacity duration-(--mj-slow)', !drawn && 'opacity-0']} onload={() => (drawn = true)} sandbox="allow-same-origin" title="Email preview" srcdoc={page}></iframe>
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (scrolled with the keyboard) -->
    <pre class="absolute inset-0 overflow-auto whitespace-pre-wrap px-5 pb-6 pt-3.5 text-2xs leading-[1.7] text-fg-2 [overflow-wrap:anywhere]" tabindex="0" aria-label="Email source" data-source>{#each sender.source as p, n}{#if p.kind === 'fold' && !isOpen(n)}<button type="button" class="-ml-1.5 rounded-sm px-1.5 text-fg-3 hover:bg-hover hover:text-fg" onclick={() => unfold(n)}>… {plural(lines(p.text), 'more line')} of base64</button>{:else if p.kind === 'key'}<span class="text-primary">{p.text}</span>{:else if p.kind === 'dim'}<span class="text-fg-3">{p.text}</span>{:else if p.kind === 'del'}<del class="text-fg-3">{p.text}</del>{:else if p.kind === 'add'}<ins class="text-override no-underline">{p.text}</ins>{:else}{p.text}{/if}{/each}</pre>
  {/if}
</div>
