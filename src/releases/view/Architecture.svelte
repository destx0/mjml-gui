<!--
  How 2.0 is put together, in three drawings: who does what (1.x against 2.0),
  how a save travels, and the two ways in. Plain boxes and lines in the theme's
  colours, so the words stay text; they stand below each other when narrow.
-->
<script lang="ts">
  import type { UiIconName } from '../../icons';
  import Icon from '../../ui/kit/Icon.svelte';
  import type { Diagram } from '../types';

  let { id, label }: { id: Diagram['id']; label: string } = $props();

  type Job = { icon: UiIconName; name: string };
  const MOVED: Job[] = [
    { icon: 'folder', name: 'Reading and saving files' },
    { icon: 'refresh', name: 'Noticing changes' },
    { icon: 'branch', name: 'Versions (Git)' },
    { icon: 'settings', name: 'Settings' },
    { icon: 'history', name: 'Outlook renders' },
  ];
  const SEEN: Job[] = [
    { icon: 'eye', name: 'Everything you see' },
    { icon: 'code', name: 'Editor and preview' },
  ];
</script>

{#snippet wire(text: string, dir: 'to' | 'from' | 'both' = 'to', main = false)}
  <div class={['wire', dir, { main }]}><span class="text-2xs">{text}</span><i aria-hidden="true"></i></div>
{/snippet}

{#snippet node(icon: UiIconName, name: string, text: string, tone = '')}
  <div class={['node', tone]}>
    <p class="flex items-center gap-2 text-md font-semibold text-fg"><Icon name={icon} size={16} />{name}</p>
    {#if text}<p class="mt-0.5 text-xs text-pretty text-fg-2">{text}</p>{/if}
  </div>
{/snippet}

{#snippet jobs(list: Job[], moved = false)}
  <ul class="mt-1.5 grid list-none gap-1 text-xs text-fg">
    {#each list as j (j.name)}<li class={['job', { moved }]}><Icon name={j.icon} size={14} />{j.name}</li>{/each}
  </ul>
{/snippet}

<div role="group" aria-label={label} data-diagram={id}>
  {#if id === 'parts'}
    <p class="mb-2 text-md font-semibold text-fg-2">1.x: the browser did everything</p>
    <div class="old">
      <div class="node">
        <p class="text-md font-semibold text-fg">Browser tab</p>
        {@render jobs(SEEN)}
        {@render jobs(MOVED, true)}
        {@render jobs([{ icon: 'palette', name: 'Compiling Sass' }])}
      </div>
      <div class="ends">
        {@render wire('gets the app', 'from')}
        {@render node('desktop', 'mahMail’s server', 'Hands out the app and sends mail.')}
        {@render wire('Chrome asks you first', 'both')}
        {@render node('folder', 'Your folder', 'Looked through for changes.')}
        {@render wire('a port some offices block', 'both')}
        {@render node('mail', 'Word or Outlook', 'Draws the real renders.')}
      </div>
    </div>

    <p class="mb-2 mt-8 text-md font-semibold text-primary">2.0: the work moved to the server on your computer</p>
    <div class="new">
      <div class="node">
        <p class="text-md font-semibold text-fg">Any browser tab</p>
        {@render jobs(SEEN)}
      </div>
      {@render wire('localhost', 'both', true)}
      <div class="node hub">
        <p class="text-md font-semibold text-fg">mahMail’s server</p>
        {@render jobs(MOVED, true)}
      </div>
      <div class="ends">
        {@render wire('', 'both', true)}
        {@render node('folder', 'Your folder', 'With a real .git inside.')}
        {@render wire('', 'both', true)}
        {@render node('data', 'mahMail’s own data', 'Settings and kept renders.')}
        {@render wire('', 'both', true)}
        {@render node('mail', 'Word or Outlook', 'Started when you pick it.')}
      </div>
    </div>
    <p class="mt-3 flex items-center gap-2 text-xs text-fg-2"><span class="job moved key" aria-hidden="true"></span>These jobs moved out of the browser. Compiling Sass is gone.</p>
  {:else if id === 'saves'}
    <p class="mb-2 text-md font-semibold text-fg">Something changes outside mahMail</p>
    <div class="chain">
      {@render node('vscode', 'VS Code, Git…', 'Saves a file.')}
      {@render wire('')}
      {@render node('folder', 'Your folder', 'Tells the server at once.')}
      {@render wire('', 'to', true)}
      {@render node('desktop', 'mahMail’s server', 'Tells every open tab.', 'hub')}
      {@render wire('', 'to', true)}
      {@render node('eye', 'Every tab', 'Shows the new version.')}
    </div>
    <p class="mb-2 mt-7 text-md font-semibold text-fg">You save in mahMail</p>
    <div class="fork">
      {@render node('code', 'Your tab', 'Sends the text, and which version it started from.')}
      {@render wire('', 'to', true)}
      {@render node('desktop', 'mahMail’s server', 'Is the file still that version?', 'hub')}
      <div class="ends">
        {@render wire('yes', 'to', true)}
        {@render node('check', 'Saved', '')}
        {@render wire('no', 'to', true)}
        {@render node('compare', 'You choose', 'Nothing is overwritten.')}
      </div>
    </div>
  {:else}
    <div class="ways">
      {@render node('desktop', 'On your computer', 'localhost')}
      {@render wire('', 'both', true)}
      {@render node('desktop', 'mahMail’s server', 'All of 2.0.', 'hub')}
      {@render wire('', 'both', true)}
      {@render node('folder', 'Your folder', 'Opened once.')}
      {@render node('external', 'The public copy', 'mahmail.pugg.in')}
      {@render wire('', 'both')}
      {@render node('lock', 'Chrome’s file access', 'Asks you, as in 1.x.')}
      {@render wire('', 'both')}
      {@render node('folder', 'Your folder', 'Opened again when Chrome asks.')}
    </div>
  {/if}
</div>

<style>
  .old, .new, .chain, .fork, .ways, .ends { display: grid; align-items: center; }
  .old { grid-template-columns: minmax(0, 250px) minmax(0, 1fr); }
  .new { grid-template-columns: minmax(0, 210px) 92px minmax(0, 250px) minmax(0, 1fr); }
  .chain { grid-template-columns: repeat(3, minmax(0, 1fr) 44px) minmax(0, 1fr); }
  .fork { grid-template-columns: minmax(0, 1fr) 44px minmax(0, 1fr) minmax(0, 1.2fr); }
  .ways { grid-template-columns: minmax(0, 1fr) 64px minmax(0, 1fr) 64px minmax(0, 1fr); row-gap: 12px; }
  .ends { grid-template-columns: minmax(64px, 1fr) minmax(0, 230px); row-gap: 12px; }
  .chain .node, .ways .node { align-self: stretch; }

  .node { min-width: 0; padding: 12px 14px; border-radius: 10px; background: var(--mj-bg-2); }
  .node.hub { background: color-mix(in srgb, var(--mj-accent) 16%, var(--mj-bg-2)); }
  .job { display: flex; align-items: center; gap: 8px; min-height: 26px; padding: 2px 8px; border-radius: 6px; }
  .job.moved { background: color-mix(in srgb, var(--mj-accent) 20%, transparent); }
  .key { min-height: 0; width: 20px; height: 12px; padding: 0; border-radius: 4px; }

  /* A line with its words above, and a head at the end or ends it goes to. */
  .wire { --ink: var(--mj-fg-2); display: grid; gap: 6px; justify-items: stretch; padding: 0 8px; color: var(--mj-fg-2); text-align: center; }
  .wire.main { --ink: var(--mj-accent); }
  .wire span:empty { display: none; }
  /* As much below the line as the words take above it: the line stays in the middle. */
  .wire:has(span:not(:empty))::after { content: ''; height: 17px; }
  .wire i { position: relative; display: block; height: 2px; border-radius: 1px; background: var(--ink); }
  .wire i::before, .wire i::after { content: ''; position: absolute; top: -3px; width: 8px; height: 8px; border: solid var(--ink); border-width: 2px 2px 0 0; }
  .wire i::after { right: 0; rotate: 45deg; }
  .wire i::before { left: 0; rotate: -135deg; }
  .wire.to i::before, .wire.from i::after { display: none; }

  @media (max-width: 760px) {
    .old, .new, .chain, .fork, .ways { grid-template-columns: minmax(0, 1fr); }
    .ways { row-gap: 0; }
    /* Each end keeps a line of its own: they are not one after the other. */
    .ends { grid-template-columns: 104px minmax(0, 1fr); margin-top: 12px; }
    :not(.ends) > .wire { grid-template-columns: 2px 1fr; align-items: center; gap: 12px; padding: 5px 0 5px 24px; text-align: left; }
    :not(.ends) > .wire span { order: 2; }
    :not(.ends) > .wire:has(span:not(:empty))::after { display: none; }
    :not(.ends) > .wire i { width: 2px; height: 28px; }
    :not(.ends) > .wire i::before, :not(.ends) > .wire i::after { left: -3px; right: auto; }
    :not(.ends) > .wire i::after { top: auto; bottom: 0; rotate: 135deg; }
    :not(.ends) > .wire i::before { top: 0; rotate: -45deg; }
    .ways .node:nth-child(6) { margin-top: 24px; }
  }
</style>
