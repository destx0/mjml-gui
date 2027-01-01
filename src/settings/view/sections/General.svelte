<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '../../../ui/kit/Button.svelte';
  import { cmdReleases } from '../../../core/contracts';
  import { APP_VERSION } from '../../../core/version';
  import TextInput from '../../../ui/kit/TextInput.svelte';
  import { canUpdateApp, checkForAppUpdate } from '../../../workspace/appUpdate';
  import { toast } from '../../../workspace/ui/kit';
  import { vscodeFolderSetting } from '../../../workspace/ui/vscode';
  import type { SectionContext } from '../../ui';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';
  import Settings from '../Settings.svelte';

  let { ctx }: { ctx: SectionContext } = $props();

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
    toast('VS Code folder path saved.', { kind: 'done' });
  };
</script>

<Settings section="general" group="Startup" {ctx} />

<Settings section="general" group="Versions" {ctx}>
  {#snippet before()}
    {#if session}
      <Row id="authorName" label="Your name" hint="On every version you save. Empty: the name in the folder’s own Git settings." keywords="git author name commits history">
        <TextInput class="w-64" bind:value={name} placeholder="Your name" aria-label="Name on versions" onchange={saveAuthor} />
      </Row>
      <Row id="authorEmail" label="Your email" hint="Stored on this computer only." keywords="git author email commits history">
        <TextInput class="w-64" type="email" bind:value={email} placeholder="you@example.com" aria-label="Email on versions" onchange={saveAuthor} />
      </Row>
    {/if}
  {/snippet}
</Settings>

{#if vscode}
  <Group title="VS Code">
    <Row id="vscodeFolder" label="Workspace folder" hint="Its full path on this computer, for Open in VS Code." keywords="vscode folder path editor external open">
      <TextInput class="w-72" mono bind:value={vscodePath} placeholder="/home/you/emails" aria-label="Workspace folder path" />
      <Button onclick={saveVscode}>Save</Button>
    </Row>
  </Group>
{/if}

<Settings section="general" group="Dates" {ctx} />
<Settings section="general" group="Messages" {ctx} />

<Group title="Updates">
  <Row id="version" label="mahMail v{APP_VERSION}" hint="What changed in this version and every one before it." keywords="release log changelog what's new version history about">
    <Button icon="release" onclick={() => void ctx.editor.runCommand(cmdReleases)}>Release log</Button>
  </Row>
  <Row label="This copy" hint={canUpdateApp() ? 'The portable copy on this PC updates in place.' : 'Hosted: always the latest version.'} keywords="update version check portable">
    {#if canUpdateApp()}
      <Button icon="import" onclick={() => void checkForAppUpdate()}>Check for updates</Button>
    {:else}
      <span class="text-xs text-fg-3">Up to date</span>
    {/if}
  </Row>
  <Row label="Install on a PC" hint="One line in a terminal, no administrator." keywords="install windows portable offline">
    <Button icon="desktop" onclick={() => void window.open('/install', '_blank', 'noopener')}>Install guide</Button>
  </Row>
</Group>
