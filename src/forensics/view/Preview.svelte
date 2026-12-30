<!-- The email itself, cut off from the web, with its trackers marked. -->
<script lang="ts">
  import { esc } from '../../core/dom';
  import { previewHtml } from '../../emlParse';
  import Button from '../../ui/kit/Button.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import type { Report } from '../analyze';
  import type { Bench } from '../bench.svelte';
  import { markedHtml } from '../marked';
  import { isWeb } from '../trackers';

  let { bench, report }: { bench: Bench; report: Report } = $props();

  let frame = $state<HTMLIFrameElement>();
  let loads = $state(0);
  const html = $derived(
    report.mail.html
      ? previewHtml(markedHtml(report.mail.html, report.trackers, { images: bench.images, marks: bench.marks }), report.mail.inline)
      : `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><pre style="margin:0;padding:24px;white-space:pre-wrap;font:13px/1.6 ui-monospace,monospace;color:#222">${esc(report.mail.text || 'This email has no text.')}</pre>`,
  );
  const remote = $derived(report.trackers.hosts.length > 0 || /url\(\s*["']?https?:/i.test(report.mail.html) || /\sbackground\s*=\s*["']?https?:/i.test(report.mail.html));
  const trackers = $derived(report.trackers.pixels.length + report.trackers.links.length);

  // Links go nowhere: a click shows the link's row in the report instead.
  function onload() {
    loads++;
    const doc = frame?.contentDocument;
    if (!doc) return;
    const stop = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.('a, area, [data-mah-t]');
      if (!el) return;
      e.preventDefault();
      const id = (e.target as Element).closest('[data-mah-t]')?.getAttribute('data-mah-t');
      if (id) (bench.tab = 'trackers'), (bench.spot = { id });
      else if (isWeb(el.getAttribute('href') || '')) bench.message = { text: `This link goes to ${el.getAttribute('href')}` };
    };
    doc.addEventListener('click', stop, true);
    doc.addEventListener('auxclick', stop, true);
    doc.addEventListener('submit', (e) => e.preventDefault(), true);
    // Esc and the app's shortcuts work from in here too.
    doc.addEventListener('keydown', (e) => {
      const copy = new KeyboardEvent('keydown', { key: e.key, code: e.code, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey, bubbles: true, cancelable: true });
      if (!frame?.dispatchEvent(copy)) e.preventDefault();
    });
  }

  $effect(() => {
    void loads;
    const doc = frame?.contentDocument;
    if (!doc) return;
    doc.querySelectorAll('[data-mah-on]').forEach((el) => el.removeAttribute('data-mah-on'));
    const id = bench.spot?.id;
    const el = id && doc.querySelector(`[data-mah-t="${id}"]`);
    if (!el) return;
    el.setAttribute('data-mah-on', '');
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
</script>

<section class="flex min-w-0 flex-1 flex-col bg-ground" aria-label="Preview">
  <div class="flex h-10 flex-none items-center gap-2 border-b border-line-2 bg-chrome px-3">
    <Segmented
      size="sm"
      label="Width"
      value={bench.phone ? 'phone' : 'desktop'}
      options={[
        { value: 'desktop', label: 'Desktop', icon: 'desktop' },
        { value: 'phone', label: 'Phone', icon: 'mobile' },
      ]}
      onchange={(v) => (bench.phone = v === 'phone')} />
    <span class="flex-1"></span>
    {#if trackers}<Button variant="ghost" size="sm" icon="eye" aria-pressed={bench.marks} title="Mark hidden pixels and counted links in the email" onclick={() => (bench.marks = !bench.marks)}>Trackers</Button>{/if}
    {#if remote}<Button variant="ghost" size="sm" icon="tImage" aria-pressed={bench.images} title={bench.images ? 'Block the pictures from the web again' : 'Nothing is loaded from the web until you ask. Tracking pixels never are.'} onclick={() => (bench.images = !bench.images)}>{bench.images ? 'Images loaded' : 'Load images'}</Button>{/if}
  </div>
  <div class={['flex min-h-0 flex-1 justify-center overflow-hidden', bench.phone && 'pt-4']}>
    <iframe bind:this={frame} title="The email" sandbox="allow-same-origin" srcdoc={html} referrerpolicy="no-referrer" class="h-full bg-white" style:width={bench.phone ? '390px' : '100%'} {onload}></iframe>
  </div>
</section>
