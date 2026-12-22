<!--
  The Classic Outlook worker: whether it runs, each engine tried for real,
  how it runs, and what to do by hand when it doesn't start.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '../../../ui/kit/Button.svelte';
  import CopyCommand from '../../../ui/kit/CopyCommand.svelte';
  import { fromStore } from '../../../ui/kit/store';
  import { WORKER_DOWNLOAD, fetchOutlookStatus, isAbort, requestRealOutlook, workerUrl, type OutlookStatus, type RealMode } from '../../../clientPreview/realOutlook';
  import { WORKER_ADVICE, isLocalPage, lastWorkerHost, onWorkerHost, runWorker, stopWorkerDirectly, workerCommands, workerHost, workerOptions, type WorkerAction } from '../../../clientPreview/workerHost';
  import type { SectionContext } from '../../ui';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';
  import Settings from '../Settings.svelte';

  let { ctx }: { ctx: SectionContext } = $props();

  const store = fromStore(() => ({ host: lastWorkerHost(), options: workerOptions() }), onWorkerHost);
  const host = $derived(store.current.host);
  const cmd = $derived(workerCommands(store.current.options));

  let status = $state.raw<OutlookStatus | null>(null);
  let busy = $state<'' | WorkerAction | 'check'>('');
  let error = $state('');
  let gone = false;

  /** What the server started it with, to say when a change waits for a restart. */
  let startedWith = $state('');
  const optionsText = $derived(JSON.stringify({ ...store.current.options, auto: true }));

  async function check() {
    busy ||= 'check';
    const h = await workerHost();
    if (!h || h.state === 'running' || h.state === 'external') status = await fetchOutlookStatus(true);
    else status = { online: false, engines: { word: false, outlook: false } };
    if (status.online && !startedWith) startedWith = optionsText;
    if (!status.online) startedWith = '';
    if (busy === 'check') busy = '';
  }

  async function act(action: WorkerAction) {
    busy = action;
    error = '';
    try {
      if (host) {
        if (action !== 'stop') startedWith = '';
        await runWorker(action);
        // Up, or known not to be: the first start builds its helpers and takes a while.
        for (let i = 0; i < 180 && !gone; i++) {
          const h = await workerHost();
          if (!h || h.state !== 'starting') break;
          await new Promise((r) => setTimeout(r, 1000));
        }
      } else if (!(await stopWorkerDirectly())) error = 'It didn’t stop from here. Use the command below.';
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    busy = '';
    await check();
  }

  onMount(() => {
    // Only this PC's own server is asked unprompted: from another address the browser would ask for permission.
    if (isLocalPage()) void workerHost().then((h) => h && check());
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !busy && (host || status?.online)) void check();
    }, 10e3);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  });

  const online = $derived(!!status?.online);
  const line = $derived.by(() => {
    if (busy === 'stop') return 'Stopping…';
    if (busy === 'window') return 'Opening its window…';
    if (busy === 'start' || busy === 'restart' || host?.state === 'starting') return 'Starting… The first time takes up to a minute.';
    if (error) return error;
    if (online) return [`Running at ${workerUrl()}`, status?.version && `version ${status.version}`, host?.state === 'external' && 'started by hand', status?.waiting && `${status.waiting} waiting`].filter(Boolean).join(' · ');
    if (host?.state === 'failed' && host.reason) return host.reason.line;
    if (host?.state === 'running' || host?.state === 'external') return 'It runs, but this page can’t reach it. Reload, or check the address below.';
    if (busy === 'check') return 'Checking…';
    return status || host ? 'Not running' : 'Not checked yet';
  });
  const bad = $derived(!!error || (!online && !busy && (host?.state === 'failed' || (!!status && !host))));
  const advice = $derived(!busy && !online && host?.state === 'failed' && host.reason ? WORKER_ADVICE[host.reason.id] : '');
  const waits = $derived(online && !!host && !!startedWith && startedWith !== optionsText);

  /* ---------------- trying an engine ---------------- */
  const SAMPLE =
    '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0"><table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;font-family:Segoe UI,Arial,sans-serif"><tr><td style="padding:24px;font-size:22px;font-weight:bold;color:#2d353b">It works</td></tr><tr><td style="padding:0 24px 24px;font-size:14px;color:#4f5b58">Drawn on this PC for mahMail.</td></tr></table></body></html>';
  type Tried = { state: 'busy' | 'ok' | 'bad'; text: string; url?: string };
  let tried = $state.raw<Partial<Record<RealMode, Tried>>>({});
  const forget = (mode: RealMode) => tried[mode]?.url && URL.revokeObjectURL(tried[mode]!.url!);

  async function tryEngine(mode: RealMode) {
    forget(mode);
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 90e3);
    tried = { ...tried, [mode]: { state: 'busy', text: 'Drawing a sample…' } };
    try {
      const r = await requestRealOutlook({ html: SAMPLE, inline: [] }, { mode, width: 480, fresh: true }, stop.signal);
      tried = { ...tried, [mode]: { state: 'ok', text: `Drew a sample in ${(r.ms / 1000).toFixed(1)} s${r.fallback ? ', printed instead of captured' : ''}`, url: r.url } };
    } catch (err) {
      const text = isAbort(err)
        ? `No picture after 90 s. Look for a ${mode === 'word' ? 'Word' : 'Outlook'} window that asks something, close it and try again.`
        : err instanceof Error
          ? err.message
          : String(err);
      tried = { ...tried, [mode]: { state: 'bad', text } };
    }
    clearTimeout(timer);
    void check();
  }
  onMount(() => () => (forget('word'), forget('outlook')));

  const engines: { mode: RealMode; label: string; what: string }[] = [
    { mode: 'word', label: 'Word', what: 'Classic Outlook’s HTML engine. Hidden, about 2 s.' },
    { mode: 'outlook', label: 'Outlook', what: 'The app itself, one at a time. Needs a mail profile.' },
  ];
  const engineLine = (mode: RealMode, what: string) => {
    const t = tried[mode];
    if (t) return t.text;
    if (!online) return what;
    if (!status!.engines[mode]) return mode === 'outlook' && !store.current.options.outlook ? 'Turned off below' : 'Not installed on that PC';
    return status!.errors?.[mode] || what;
  };
</script>

<Group title="Classic Outlook">
  <Settings section="emulators" group="Classic Outlook" bare {ctx} />
  <Row id="outlookWorker" label="Windows worker" hint={line} tip="Real renders come from a script on this Windows PC that drives Word and Outlook. Nothing to install, and it never sends mail." keywords="outlook word worker status start stop restart run server classic windows node">
    {#if host}
      {#if online || host.state === 'running' || host.state === 'external'}
        <Button disabled={!!busy} onclick={() => act('stop')}>Stop</Button>
        <Button variant={waits ? 'primary' : 'secondary'} disabled={!!busy} title={waits ? 'Uses the settings you changed below' : undefined} onclick={() => act('restart')}>Restart</Button>
      {:else}
        <Button disabled={!!busy && busy !== 'check'} onclick={() => act('window')} title="Like a double-click on outlook-worker.cmd: its messages stay on screen">In its own window</Button>
        <Button variant="primary" disabled={!!busy && busy !== 'check'} onclick={() => act('start')}>Start</Button>
      {/if}
    {:else}
      {#if online && status?.canStop}<Button disabled={!!busy} onclick={() => act('stop')}>Stop</Button>{/if}
      <Button disabled={!!busy} onclick={check}>Check</Button>
    {/if}
  </Row>
  {#if advice || (bad && !host)}
    <p class="flex gap-2 pb-3 text-sm text-warn" role="status">{advice || 'Start it on this PC with one of the ways below, then check again. Running already? Allow this site to reach your local network (the icon in the address bar).'}</p>
  {/if}
  {#each engines as e (e.mode)}
    <Row label={e.label} hint={engineLine(e.mode, e.what)} keywords="outlook worker engine hook test try sample render classic {e.mode}" id="worker.{e.mode}">
      {#if tried[e.mode]?.url}<a href={tried[e.mode]!.url} target="_blank" rel="noopener" title="Open the picture"><img src={tried[e.mode]!.url} alt="The sample as {e.label} drew it" class="h-9 rounded-sm shadow-[0_0_0_1px_var(--mj-line-2)]" /></a>{/if}
      <Button disabled={tried[e.mode]?.state === 'busy' || (online && !status!.engines[e.mode])} onclick={() => tryEngine(e.mode)}>{tried[e.mode] ? 'Try again' : 'Try it'}</Button>
    </Row>
  {/each}
</Group>

<Settings section="emulators" group="Windows worker" title="How the worker runs" {ctx}>
  {#snippet aside()}
    {#if waits}<Button variant="primary" disabled={!!busy} onclick={() => act('restart')}>Restart to use these</Button>{/if}
  {/snippet}
</Settings>

<Group title="When it doesn’t start">
  <Row stack id="workerByHand" label="1. Run it yourself" hint="Paste in PowerShell or the Command Prompt on the PC with Office. mahMail finds it by itself." keywords="outlook worker command powershell manual backup script by hand separate server">
    <CopyCommand command={cmd.paste} large />
  </Row>
  <Row stack label="2. Or run the file" hint={host ? 'Double-click outlook-worker.cmd in mahMail’s folder, or:' : 'Download it, then double-click. Windows may ask: More info, Run anyway.'} keywords="outlook worker download bat file manual backup">
    <div class="flex w-full items-center gap-2">
      <div class="min-w-0 flex-1"><CopyCommand command={host ? `& "${host.launcher}"` : cmd.file} /></div>
      <a class="text-sm text-primary hover:underline" href={WORKER_DOWNLOAD} download>Download</a>
    </div>
  </Row>
  <Row stack label="3. Stop one that hangs" hint={host ? 'Stop above does this. By hand, in PowerShell:' : 'In PowerShell. Then start it again.'} keywords="outlook worker kill port taken existing stop process">
    <CopyCommand command={cmd.stop} />
  </Row>
  <Row stack label="4. Check Word alone" hint="Draws a sample and opens the picture, without mahMail. Beside the downloaded file:" keywords="outlook worker selftest self test word">
    <CopyCommand command={cmd.selfTest} />
  </Row>
  <Row stack label="5. Use another PC with Office" hint="Run the worker there, then bring its port here:" keywords="outlook worker laptop remote ssh tunnel another computer">
    <CopyCommand command={cmd.tunnel} />
  </Row>
  {#if host}
    <Row stack label="6. mahMail without its worker" hint="For when you always run it yourself. The switch above does the same." keywords="outlook worker no-worker node serve">
      <CopyCommand command={cmd.without} />
    </Row>
    {#if host.log.length}
      <Row stack label="What it printed" keywords="outlook worker log output error messages">
        <pre class="max-h-56 w-full overflow-auto rounded-lg bg-code px-4 py-3 font-mono text-xs text-fg-2 select-text">{host.log.join('\n')}</pre>
      </Row>
    {/if}
  {/if}
</Group>
