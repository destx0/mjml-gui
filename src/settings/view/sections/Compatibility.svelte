<script lang="ts">
  import Button from '../../../ui/kit/Button.svelte';
  import { fromStore } from '../../../ui/kit/store';
  import { KEY_FAMILIES } from '../../../compat/data';
  import { openLintRules } from '../../../compat/lintRules';
  import { compatSettings, onCompatSettings } from '../../../compat/settings';
  import { cmdCompatGuide } from '../../../core/contracts';
  import type { SectionContext } from '../../ui';
  import Row from '../Row.svelte';
  import Settings from '../Settings.svelte';

  let { ctx }: { ctx: SectionContext } = $props();

  const settings = fromStore(compatSettings, (fn) => onCompatSettings(() => fn()));
  const project = $derived(ctx.session?.state.project);
</script>

<Settings section="compatibility" group="Your inboxes" {ctx}>
  {#snippet aside()}
    <span class="text-xs text-fg-3 tabular">{settings.current.families.length} of {KEY_FAMILIES.length}</span>
  {/snippet}
</Settings>

<Settings section="compatibility" group="Warnings in code" {ctx}>
  {#snippet after()}
    {#if project}
      <Row id="lintRules" label="Checks of this project" hint="Turn rules off, or add your own." keywords="lint rules custom checks quality accessibility links images project">
        <Button onclick={() => void openLintRules(ctx.editor)}>Edit checks</Button>
      </Row>
    {/if}
    <Row label="Feature reference" hint="Every HTML and CSS feature, per inbox." keywords="compatibility guide caniemail reference lookup">
      <Button
        icon="mail"
        onclick={() => {
          ctx.close();
          ctx.editor.runCommand(cmdCompatGuide);
        }}>Open Compatibility</Button>
    </Row>
  {/snippet}
</Settings>
