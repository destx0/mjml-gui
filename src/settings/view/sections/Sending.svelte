<script lang="ts">
  import type { SectionContext } from '../../ui';
  import Button from '../../../ui/kit/Button.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import TextInput from '../../../ui/kit/TextInput.svelte';
  import { type SendSettings, forgetAllRecipients, forgetRecipient, isEmail, recentRecipients, recipientNames, saveRecentRecipients, saveSendSettings, sendSettings, sendStatus } from '../../../sendTest';
  import { toast } from '../../../workspace/ui/kit';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';
  import Settings from '../Settings.svelte';

  let { ctx }: { ctx: SectionContext } = $props();

  type Status = { state: 'checking' | 'ok' | 'warn'; text: string };
  let status = $state<Status>({ state: 'checking', text: 'Checking…' });
  let server = $state<SendSettings | null | undefined>(undefined);
  let key = $state('');
  let from = $state('');
  let allowed = $state('');
  let saving = $state(false);

  const statusOf = (enabled: boolean, sender: string): Status => (enabled ? { state: 'ok', text: `Ready · ${sender || 'configured'}` } : { state: 'warn', text: 'Not set up' });

  void Promise.all([sendStatus().catch(() => null), sendSettings().catch(() => null)]).then(([st, s]) => {
    status = st ? statusOf(st.enabled, st.from) : { state: 'warn', text: 'Not available on this host' };
    server = s;
    from = s?.from || '';
    allowed = s?.allowed || '';
  });

  const save = async () => {
    if (!server?.writable) return;
    const values: { key?: string; from?: string; allowed?: string } = {};
    if (key.trim()) values.key = key.trim();
    if (from.trim() !== server.from) values.from = from.trim();
    const a = allowed.trim() || '*';
    if (a !== server.allowed) values.allowed = a;
    if (!Object.keys(values).length) return toast('Nothing changed.');
    saving = true;
    try {
      const saved = await saveSendSettings(values);
      server = saved;
      key = '';
      status = statusOf(saved.enabled, saved.from);
      toast(saved.enabled ? 'Sending is set up.' : 'Saved. Add a key, a sender and who may receive tests to send.', { kind: 'done' });
    } catch (err: any) {
      toast(`Couldn’t save: ${err?.message || err}`, { kind: 'error' });
    } finally {
      saving = false;
    }
  };

  let people = $state(recentRecipients());
  let names = $state(recipientNames());
  const refresh = () => ((people = recentRecipients()), (names = recipientNames()));
  let adding = $state('');
  let addError = $state('');
  const add = () => {
    const v = adding.trim();
    if (!isEmail(v)) return (addError = 'Not an email address');
    saveRecentRecipients([{ address: v }]);
    adding = '';
    addError = '';
    refresh();
  };
</script>

<Group title="Resend">
  {#snippet aside()}
    <span class="inline-flex items-center gap-1.5 text-xs {status.state === 'ok' ? 'text-success' : status.state === 'warn' ? 'text-warn' : 'text-fg-3'}">
      {status.text}
    </span>
  {/snippet}
  {#if server === undefined}
    <Row label="Server" keywords="resend api status server sending"><span class="text-sm text-fg-3">Checking…</span></Row>
  {:else if server === null}
    <Row label="Server" hint="Test sending needs the mahMail server (node serve.js)." keywords="resend api status server sending">
      <span class="text-sm text-fg-3">Not available</span>
    </Row>
  {:else}
    <Row
      id="resendKey"
      label="API key"
      hint={server.keyFromEnv ? 'Set in the server’s environment.' : server.key ? `Saved (${server.keyHint}). Paste a new one to replace it.` : 'A Resend key with Sending access.'}
      keywords="resend api key secret env">
      <TextInput
        class="w-72"
        mono
        type="password"
        autocomplete="off"
        bind:value={key}
        placeholder={server.key ? server.keyHint : 're_…'}
        disabled={!server.writable || server.keyFromEnv}
        aria-label="Resend key" />
    </Row>
    <Row id="resendSender" label="Sender" hint="An address on a domain verified in Resend." keywords="resend sender from address domain">
      <TextInput class="w-72" bind:value={from} placeholder="mahMail Test <test@your-domain.com>" disabled={!server.writable} aria-label="Sender" />
    </Row>
    <Row id="resendAllowed" label="Who may receive tests" hint="Addresses, @domains, or * for anyone." keywords="resend allowed recipients rules">
      <TextInput class="w-72" mono bind:value={allowed} placeholder="* (anyone)" disabled={!server.writable} aria-label="Allowed recipients" />
    </Row>
    <Row label={server.writable ? 'Saved in .env on this computer' : 'Read-only from here'} hint={server.writable ? 'Never committed or exported.' : 'Change these on the computer running mahMail.'} keywords="resend save env">
      <Button variant="primary" disabled={!server.writable || saving} onclick={save}>Save</Button>
    </Row>
  {/if}
</Group>

<Settings section="sending" {ctx} />

<Group title="Test recipients">
  {#snippet aside()}
    {#if people.length}
      <Button
        size="sm"
        variant="ghost"
        onclick={() => {
          forgetAllRecipients();
          refresh();
          toast('Forgot every test recipient.', { kind: 'done' });
        }}>Forget all</Button>
    {/if}
  {/snippet}
  <Row id="addRecipient" label="Add someone" hint="Offered in Studio and Send test." keywords="recipients email test address add qa">
    <div class="flex flex-col items-end gap-1">
      <div class="flex gap-2">
        <TextInput
          class="w-64"
          type="email"
          bind:value={adding}
          placeholder="qa@your-domain.com"
          aria-label="Add test recipient"
          aria-invalid={!!addError}
          oninput={() => (addError = '')}
          onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <Button onclick={add}>Add</Button>
      </div>
      {#if addError}<span class="text-xs text-danger" role="alert">{addError}</span>{/if}
    </div>
  </Row>
  {#each people as addr (addr)}
    <Row label={names[addr.toLowerCase()] || addr} hint={names[addr.toLowerCase()] ? addr : ''} keywords="saved recipients remembered forget {addr}">
      <IconButton
        icon="close"
        size="sm"
        label="Forget {addr}"
        onclick={() => {
          forgetRecipient(addr);
          refresh();
        }} />
    </Row>
  {/each}
</Group>
