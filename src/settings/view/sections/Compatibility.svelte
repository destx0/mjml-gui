<script lang="ts">
  import Button from '../../../ui/kit/Button.svelte';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import Switch from '../../../ui/kit/Switch.svelte';
  import { fromStore } from '../../../ui/kit/store';
  import { KEY_FAMILIES, familyName } from '../../../compat/data';
  import { type CompatLevel, compatSettings, onCompatSettings, setCompatSettings, toggleCompatFamily } from '../../../compat/settings';
  import { cmdCompatGuide } from '../../../core/contracts';
  import type { SectionContext } from '../../ui';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';

  let { ctx }: { ctx: SectionContext } = $props();

  const settings = fromStore(compatSettings, (fn) => onCompatSettings(() => fn()));
  const families = $derived(new Set(settings.current.families));
</script>

<Group title="Your inboxes">
  {#snippet aside()}
    <span class="text-xs text-fg-3 tabular">{families.size} of {KEY_FAMILIES.length}</span>
  {/snippet}
  {#each KEY_FAMILIES as fam (fam)}
    <Row label={familyName(fam)} keywords="compatibility inbox client family target apple mail gmail outlook yahoo samsung">
      <Switch
        label={familyName(fam)}
        checked={families.has(fam)}
        disabled={families.has(fam) && families.size === 1}
        onchange={() => toggleCompatFamily(fam)} />
    </Row>
  {/each}
</Group>

<Group title="Warnings in code">
  <Row label="Show" hint="Which compatibility problems the code view and exports mark." keywords="compatibility diagnostics warnings errors caniemail level markers">
    <Segmented
      label="Compatibility warnings"
      options={[
        { value: 'all', label: 'All issues' },
        { value: 'errors', label: 'Errors only' },
        { value: 'off', label: 'Off' },
      ]}
      value={settings.current.level}
      onchange={(level: CompatLevel) => setCompatSettings({ level })} />
  </Row>
  <Row label="Feature reference" hint="Every HTML and CSS feature, per inbox." keywords="compatibility guide caniemail reference lookup">
    <Button
      icon="mail"
      onclick={() => {
        ctx.close();
        ctx.editor.runCommand(cmdCompatGuide);
      }}>Open Compatibility</Button>
  </Row>
</Group>
