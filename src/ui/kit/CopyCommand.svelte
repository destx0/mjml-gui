<!-- A command to paste, with its Copy button (works on http too: the offline copy). `large`: the one to use. -->
<script lang="ts">
  import Button from './Button.svelte';

  let { command, large = false }: { command: string; large?: boolean } = $props();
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

<div class="flex items-start gap-2 rounded-lg bg-code py-2 pl-4 pr-2 {large ? 'py-3 ring-1 ring-primary/30' : ''}">
  <pre class="min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap break-all py-1 font-mono text-fg {large ? 'text-md' : 'text-sm'}">{command}</pre>
  <Button variant={large ? 'primary' : 'secondary'} size="sm" icon={done ? 'check' : 'copy'} title="Copy the command" onclick={copy} class="mj-done mt-0.5 w-[78px]">{done ? 'Copied' : 'Copy'}</Button>
</div>
