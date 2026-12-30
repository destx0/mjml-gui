<!-- A command to paste, with its Copy button (works on http too: the offline copy). `large`: the one to use. `prose`: a long text, in its own scroller. -->
<script lang="ts">
  import Button from './Button.svelte';

  let { command, large = false, prose = false }: { command: string; large?: boolean; prose?: boolean } = $props();
  let done = $state(false);
  let timer = 0;

  function copy() {
    const ok = () => {
      done = true;
      clearTimeout(timer);
      timer = window.setTimeout(() => (done = false), 1600);
    };
    if (navigator.clipboard && window.isSecureContext) {
      void navigator.clipboard.writeText(command).then(ok);
      return;
    }
    const area = document.createElement('textarea');
    area.value = command;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
    ok();
  }
</script>

<div class="flex items-start gap-2 rounded-md bg-code pl-4 pr-2 {large ? 'ds-frame py-3' : 'py-2'}">
  <pre class="min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap py-1 font-mono text-fg {prose ? 'max-h-72 overflow-y-auto break-words' : 'break-all'} {large ? 'text-md' : 'text-xs'}">{command}</pre>
  <Button variant={large ? 'primary' : 'secondary'} size="sm" icon={done ? 'check' : 'copy'} title={prose ? 'Copy the text' : 'Copy the command'} onclick={copy} class="mj-done mt-0.5 w-20">{done ? 'Copied' : 'Copy'}</Button>
</div>
