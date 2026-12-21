<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '../../../ui/kit/Button.svelte';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import TextInput from '../../../ui/kit/TextInput.svelte';
  import { fromStore } from '../../../ui/kit/store';
  import { canUpdateApp, checkForAppUpdate } from '../../../workspace/appUpdate';
  import { toast } from '../../../workspace/ui/kit';
  import { vscodeFolderSetting } from '../../../workspace/ui/vscode';
  import { type StartupPage, appPreferences } from '../../preferences';
  import type { SectionContext } from '../../ui';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';

  let { ctx }: { ctx: SectionContext } = $props();

  const prefs = fromStore(appPreferences.get, appPreferences.subscribe);
  const session = $derived(ctx.session);

  let name = $state('');
  let email = $state('');
  const saveAuthor = () => void session?.setAuthor({ name: name.trim(), email: email.trim() });

  let vscode = $state<{ value: string; save: (path: string) => Promise<void> } | null>(null);
  let vscodePath = $state('');
  $effect(() => {
    const s = session;
    if (!s) return;
    const author = untrack(() => s.getAuthor());
    name = author.name;
    email = author.email;
    void vscodeFolderSetting(s).then((field) => {
      vscode = field;
      vscodePath = field?.value || '';
    });
  });
  const saveVscode = async () => {
    await vscode?.save(vscodePath);
    toast('VS Code folder path saved.');
  };
</script>

<Group title="Startup">
  <Row label="Opening mahMail" hint="What the bare address (/) shows." keywords="home startup landing default route root page">
    <Segmented
      label="Opening mahMail"
      options={[
        { value: 'studio', label: 'Studio' },
        { value: 'projects', label: 'Projects' },
      ]}
      value={prefs.current.startupPage}
      onchange={(v: StartupPage) => appPreferences.set({ startupPage: v })} />
  </Row>
</Group>

{#if session}
  <Group title="Versions">
    <Row label="Your name" hint="Written into the versions you save (git)." keywords="git author name commits history">
      <TextInput class="w-64" bind:value={name} placeholder="Your name" aria-label="Name on versions" onchange={saveAuthor} />
    </Row>
    <Row label="Your email" hint="Stored in this browser only." keywords="git author email commits history">
      <TextInput class="w-64" type="email" bind:value={email} placeholder="you@example.com" aria-label="Email on versions" onchange={saveAuthor} />
    </Row>
  </Group>
{/if}

{#if vscode}
  <Group title="VS Code">
    <Row label="Workspace folder" hint="Its full path on this computer, for Open in VS Code." keywords="vscode folder path editor external open">
      <TextInput class="w-72" mono bind:value={vscodePath} placeholder="/home/you/emails" aria-label="Workspace folder path" />
      <Button onclick={saveVscode}>Save</Button>
    </Row>
  </Group>
{/if}

<Group title="Updates">
  <Row label="This copy" hint={canUpdateApp() ? 'The portable copy on this PC updates in place.' : 'Hosted: always the latest version.'} keywords="update version check portable">
    {#if canUpdateApp()}
      <Button icon="import" onclick={() => void checkForAppUpdate()}>Check for updates</Button>
    {:else}
      <span class="text-sm text-fg-3">Up to date</span>
    {/if}
  </Row>
  <Row label="Install on a PC" hint="One line in PowerShell, no administrator." keywords="install windows portable offline">
    <Button icon="desktop" onclick={() => void window.open('/install', '_blank', 'noopener')}>Install guide</Button>
  </Row>
</Group>
