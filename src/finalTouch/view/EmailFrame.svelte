<!-- The email as a browser draws it. Nothing in it runs, and its links go nowhere. -->
<script lang="ts">
  let { html, title }: { html: string; title: string } = $props();
  let frame = $state<HTMLIFrameElement>();

  function onload() {
    const doc = frame?.contentDocument;
    if (!doc) return;
    const stop = (e: Event) => (e.target as Element | null)?.closest?.('a, area') && e.preventDefault();
    doc.addEventListener('click', stop, true);
    doc.addEventListener('auxclick', stop, true);
    doc.addEventListener('submit', (e) => e.preventDefault(), true);
    // Esc and the app's shortcuts work from in here too.
    doc.addEventListener('keydown', (e) => {
      const copy = new KeyboardEvent('keydown', { key: e.key, code: e.code, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey, bubbles: true, cancelable: true });
      if (!frame?.dispatchEvent(copy)) e.preventDefault();
    });
  }
</script>

<iframe bind:this={frame} {title} sandbox="allow-same-origin" srcdoc={html} referrerpolicy="no-referrer" class="absolute inset-0 size-full bg-white" {onload}></iframe>
