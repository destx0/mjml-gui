<!-- The report of one email: a tab at a time. -->
<script lang="ts">
  import { plural } from '../../core/dom';
  import { downloadFile } from '../../exportFiles';
  import { formatAddress } from '../../emlParse';
  import Button from '../../ui/kit/Button.svelte';
  import EmptyState from '../../ui/kit/EmptyState.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import SearchField from '../../ui/kit/SearchField.svelte';
  import type { Report } from '../analyze';
  import { type Bench, type Tab, sizeOf } from '../bench.svelte';
  import { type Hop, duration } from '../headers';
  import type { MimeNode } from '../mime';
  import type { StackKind } from '../stack';
  import Fact from './Fact.svelte';
  import Heading from './Heading.svelte';
  import Verdict from './Verdict.svelte';

  let { bench, report: r, onCopyHeaders }: { bench: Bench; report: Report; onCopyHeaders: () => void } = $props();

  const mail = $derived(r.mail);
  const { trackers: t, auth } = $derived(r);
  const guards = $derived(t.links.filter((l) => l.guard).length);
  const counted = $derived(t.links.length - guards);
  const slowest = $derived(Math.max(1, ...r.hops.map((h) => h.took ?? 0)));
  let find = $state('');
  const headers = $derived(mail.headers.filter(([k, v]) => !find.trim() || `${k}: ${v}`.toLowerCase().includes(find.trim().toLowerCase())));

  const KINDS: [StackKind, string][] = [
    ['builder', 'Built with'],
    ['sender', 'Sent through'],
    ['technique', 'How it is made'],
  ];
  const stack = $derived(KINDS.map(([kind, label]) => ({ kind, label, hits: r.stack.filter((h) => h.kind === kind) })));
  const METHOD = { spf: 'SPF', dkim: 'DKIM', dmarc: 'DMARC', arc: 'ARC' };
  const METHOD_IS = {
    spf: 'Was this server allowed to send for the domain?',
    dkim: 'Was it signed by the domain, and is it unchanged?',
    dmarc: 'Does the From address match what SPF or DKIM proved?',
    arc: 'What servers that forwarded it had found before',
  };
  const when = (d?: Date | string | null) => {
    const at = d ? new Date(d) : null;
    return at && !Number.isNaN(at.getTime()) ? at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' }) : typeof d === 'string' ? d : '';
  };
  const INSIDE = /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|::1$|f[cd])/i;
  const stepOf = (h: Hop): { text: string; warn?: boolean }[] =>
    [
      { text: h.from && `from ${h.from}${h.ip ? ` [${h.ip}]` : ''}` },
      { text: h.protocol },
      // Within one company's own network it is no matter.
      h.tls ? { text: h.tls } : { text: h.from && h.ip && !INSIDE.test(h.ip) && /^e?smtp$/i.test(h.protocol) ? 'not encrypted' : '', warn: true },
      { text: when(h.at) },
    ].filter((p) => p.text);
  const show = (id: string) => (bench.spot = { id });
  const go = (tab: Tab) => (bench.tab = tab);
  const save = (name: string, type: string, data: string) => downloadFile(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type }), name, type);
  const isMail = (a: { filename?: string; contentType: string }) => a.contentType === 'message/rfc822' || /\.(?:eml|msg)$/i.test(a.filename || '');
  const encoded = (n: MimeNode) => [n.charset, n.encoding].filter(Boolean).join(', ');
</script>

{#snippet jump(tab: Tab, name: string, title: string, body: import('svelte').Snippet)}
  <button type="button" {title} data-ds="row" class="flex min-h-(--ds-ctl) w-full items-center gap-3 px-2 py-1 text-left" onclick={() => go(tab)}>
    <span class="w-19 flex-none text-fg-3">{name}</span>
    <span class="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 text-fg">{@render body()}</span>
    <Icon name="chevron" size={13} class="flex-none -rotate-90 text-fg-3" />
  </button>
{/snippet}

{#snippet proved()}
  {#each auth.results as a, i (i)}<Verdict verdict={a.verdict} word={METHOD[a.method]} />{:else}<span class="text-fg-3">{mail.kind === 'msg' && !mail.headers.length ? 'Not in the file' : 'No server wrote down a check'}</span>{/each}
{/snippet}
{#snippet watched()}
  {#if t.pixels.length || t.links.length}
    {#if t.pixels.length}<span class="text-danger">{plural(t.pixels.length, 'hidden pixel')}</span>{/if}
    {#if counted}<span class="text-warn">{counted} of {plural(t.linkCount, 'link')} counted</span>{/if}
    {#if guards}<span>{plural(guards, 'link')} rewritten by the inbox</span>{/if}
  {:else}<span>None found</span>{/if}
{/snippet}
{#snippet way()}
  {#if r.hops.length}<span>{plural(r.hops.length, 'server')}</span>{#if r.took !== null}<span class="tabular">{duration(r.took)}</span>{/if}{:else}<span class="text-fg-3">Not in the file</span>{/if}
{/snippet}
{#snippet made()}
  <span>{sizeOf(r.size)}</span>{#if mail.attachments.length}<span>{plural(mail.attachments.length, 'attachment')}</span>{/if}{#if mail.inline.length}<span>{plural(mail.inline.length, 'image')} inside</span>{/if}
{/snippet}

{#snippet part(n: MimeNode, depth: number)}
  <li>
    <div class="flex items-baseline gap-2 py-1" style:padding-left="{depth * 16}px">
      <span class="font-mono text-2xs text-fg">{n.type}</span>
      {#if n.filename || n.cid}<span class="truncate-1 min-w-0 flex-1 text-fg-2" title={[n.filename, n.cid && `cid:${n.cid}`].filter(Boolean).join('\n')}>{n.filename || `cid:${n.cid}`}</span>{:else}<span class="flex-1"></span>{/if}
      {#if encoded(n)}<span class="flex-none text-2xs text-fg-3">{encoded(n)}</span>{/if}
      <span class="tabular w-14 flex-none text-right text-2xs text-fg-3">{sizeOf(n.size)}</span>
    </div>
    {#if n.children.length}<ul>{#each n.children as c, i (i)}{@render part(c, depth + 1)}{/each}</ul>{/if}
  </li>
{/snippet}

<div class="min-h-0 flex-1 overflow-y-auto p-4 text-xs" data-report-tab={bench.tab}>
  {#if bench.tab === 'summary'}
    <h2 class="mb-2 text-md font-semibold text-balance break-words text-fg">{mail.subject || 'No subject'}</h2>
    <dl>
      <Fact name="From">{mail.from ? formatAddress(mail.from) : 'Not in the file'}</Fact>
      <Fact name="To">{mail.to.map(formatAddress).join(', ') || 'Not in the file'}</Fact>
      {#if mail.cc.length}<Fact name="Cc">{mail.cc.map(formatAddress).join(', ')}</Fact>{/if}
      {#if mail.date}<Fact name="Written">{when(mail.date)}</Fact>{/if}
    </dl>
    <div class="-mx-2 mt-3 border-y border-line-2 py-1">
      {@render jump('auth', 'Sender', 'SPF, DKIM, DMARC and ARC', proved)}
      {@render jump('trackers', 'Trackers', 'Hidden pixels and counted links', watched)}
      {@render jump('route', 'Route', 'The servers it went through', way)}
      {@render jump('parts', 'Parts', 'MIME structure and attachments', made)}
    </div>
    {#if r.notes.length}
      <Heading text="Worth a look" />
      <ul class="grid gap-1.5">
        {#each r.notes as n, i (i)}
          <li class="flex items-start gap-2" title={n.detail}><Icon name={n.level === 'warn' ? 'alert' : 'info'} size={14} class={['mt-px flex-none', n.level === 'warn' ? 'text-warn' : 'text-fg-3'].join(' ')} /><span class="min-w-0 break-words text-fg-2">{n.text}</span></li>
        {/each}
      </ul>
    {/if}
    {#each stack as { kind, label, hits } (kind)}
      {#if hits.length}
        <Heading text={label} />
        <ul class="grid gap-1" data-stack={kind}>
          {#each hits as h (h.id)}
            <li class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-baseline gap-3" title={[h.about, h.proof].filter(Boolean).join('\n\n')}>
              <span class="text-fg">{h.label}</span><span class="truncate-1 font-mono text-2xs text-fg-3">{h.proof}</span>
            </li>
          {/each}
        </ul>
      {/if}
    {/each}
  {:else if bench.tab === 'trackers'}
    {#if !t.pixels.length && !t.links.length}
      <EmptyState scene="shield" small title="No trackers found" text={mail.html ? 'No hidden pixels, and every link goes straight to its page.' : 'This email is text only.'} />
    {/if}
    {#if t.pixels.length}
      <Heading text="Hidden pixels" count={t.pixels.length} />
      <ul class="-mx-2">
        {#each t.pixels as p, i (i)}
          <li>
            <button type="button" data-ds="row" data-tracker="p{i}" aria-pressed={bench.spot?.id === `p${i}`} class="grid w-full gap-0.5 px-2 py-1.5 text-left" title={`${p.url}\n\nShow it in the email`} onclick={() => show(`p${i}`)}>
              <span class="flex items-baseline gap-2"><span class="truncate-1 font-medium text-danger">{p.vendor || p.host}</span><span class="flex-none text-fg-3">{p.why}</span></span>
              {#if p.vendor}<span class="truncate-1 text-2xs text-fg-3">{p.host}</span>{/if}
              {#if p.names}<span class="text-2xs text-fg-2">Names you: {p.names}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if t.links.length}
      <Heading text="Counted links" count={`${t.links.length} of ${t.linkCount}`} />
      <ul class="-mx-2">
        {#each t.links as l, i (i)}
          <li>
            <button type="button" data-ds="row" data-tracker="l{i}" aria-pressed={bench.spot?.id === `l${i}`} class="grid w-full gap-0.5 px-2 py-1.5 text-left" title={`${l.url}\n\nShow it in the email`} onclick={() => show(`l${i}`)}>
              <span class="flex items-baseline gap-2"><span class="truncate-1 min-w-0 flex-1 text-fg">{l.text || 'No text'}</span><span class="truncate-1 max-w-[45%] flex-none text-fg-3">{l.vendor || l.host}{l.guard ? ', added by the inbox' : ''}</span></span>
              <span class="truncate-1 text-2xs text-fg-2">{l.to ? `→ ${l.to}` : 'Only the counter knows where it goes'}</span>
              {#if l.names}<span class="text-2xs text-fg-2">Names you: {l.names}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if t.tags.length}
      <Heading text="Campaign tags" count={t.tags.length} />
      <ul class="grid gap-1">
        {#each t.tags as g (g.name + g.value)}<li class="flex gap-2 font-mono text-2xs"><span class="flex-none text-fg-3">{g.name}</span><span class="truncate-1 min-w-0 flex-1 text-fg" title={g.value}>{g.value}</span><span class="tabular flex-none text-fg-3" title={plural(g.count, 'link')}>{g.count}</span></li>{/each}
      </ul>
    {/if}
    {#if t.hosts.length}
      <Heading text="Pictures come from" count={t.hosts.length} />
      <ul class="grid gap-1">
        {#each t.hosts as h (h.host)}<li class="flex gap-2"><span class="truncate-1 min-w-0 flex-1 text-fg-2">{h.host}</span><span class="tabular text-fg-3">{h.count}</span></li>{/each}
      </ul>
    {/if}
  {:else if bench.tab === 'auth'}
    {#if !auth.results.length && !auth.signatures.length && !auth.arc.length}
      <EmptyState scene="badge" small title="Nothing to go by" text={mail.kind === 'msg' ? 'Outlook saved this one without the headers it came with.' : 'No receiving server wrote down what it checked.'} />
    {:else}
      {#if auth.results.length}
        <div class="flex items-baseline justify-between gap-3" title="What the receiving server wrote in the headers. Checking it again would need the sender’s DNS.">
          <Heading text="What the server found" /><span class="truncate-1 text-fg-3">{auth.checkedBy}</span>
        </div>
        <ul class="grid gap-2">
          {#each auth.results as a, i (i)}
            <li class="grid grid-cols-[52px_84px_minmax(0,1fr)] items-baseline gap-2" title={[METHOD_IS[a.method], a.detail].filter(Boolean).join('\n\n')} data-auth={a.method}>
              <b class="font-semibold text-fg">{METHOD[a.method]}</b>
              <Verdict verdict={a.verdict} word={a.result} />
              <span class="min-w-0 break-words text-fg-2">{a.domain}{#if a.aligned !== undefined && a.method !== 'dmarc'}<span class={a.aligned ? 'text-fg-3' : 'text-warn'}>{a.domain ? ', ' : ''}{a.aligned ? 'same as From' : 'not the From domain'}</span>{/if}</span>
            </li>
          {/each}
          {#if !auth.dmarc.said}
            <li class="grid grid-cols-[52px_84px_minmax(0,1fr)] items-baseline gap-2" title={METHOD_IS.dmarc} data-auth="dmarc">
              <b class="font-semibold text-fg">DMARC</b><Verdict verdict={auth.dmarc.verdict} word={auth.dmarc.verdict === 'pass' ? 'would pass' : auth.dmarc.verdict === 'fail' ? 'would fail' : 'unknown'} /><span class="text-fg-3">No server said: worked out from SPF and DKIM</span>
            </li>
          {/if}
        </ul>
        {#if auth.dmarc.policy}<p class="mt-2 text-fg-3">When DMARC fails the domain asks for: <span class="text-fg">{auth.dmarc.policy}</span></p>{/if}
      {/if}
      {#each auth.signatures as s, i (i)}
        <Heading text={`Signed by ${s.domain || 'an unnamed domain'}`} />
        <dl>
          <Fact name="Body" title={`Worked out here from the file, without DNS.\nSome programs change an email a little when they save it.`}
            >{#if r.intact[i] === null}<span class="text-fg-3">Can’t tell from this file</span>{:else if r.intact[i]}<Verdict verdict="pass" word="unchanged since it was signed" />{:else}<Verdict verdict="soft" word="changed since it was signed" />{/if}</Fact>
          <Fact name="Key" title={`${s.selector}._domainkey.${s.domain}`}>{s.selector}, {s.algorithm}</Fact>
          <Fact name="From domain">{s.aligned ? 'The same' : 'Another one'}</Fact>
          {#if s.expires}<Fact name="Expires">{when(s.expires)}</Fact>{/if}
          <Fact name="Covers" title={s.signed.join(', ')}><span class="line-clamp-2 text-fg-2">{s.signed.join(', ')}</span></Fact>
        </dl>
      {/each}
      {#if auth.arc.length}
        <Heading text="Forwarded by (ARC)" count={auth.arc.length} />
        <ol class="grid gap-1.5">
          {#each auth.arc as a (a.instance)}<li class="grid grid-cols-[16px_minmax(0,1fr)_auto] gap-2" title={a.results}><span class="tabular text-fg-3">{a.instance}</span><span class="truncate-1 text-fg">{a.domain}</span><Verdict verdict={a.chain === 'pass' ? 'pass' : a.chain === 'fail' ? 'fail' : 'none'} word={a.chain === 'none' ? 'first' : a.chain} /></li>{/each}
        </ol>
      {/if}
    {/if}
  {:else if bench.tab === 'route'}
    {#if !r.hops.length}
      <EmptyState scene="route" small title="No route in this file" text="It was never sent, or it was saved without its headers." />
    {:else}
      <Heading text={r.took === null ? 'From the sender to the inbox' : `${duration(r.took)} from the sender to the inbox`} />
      <ol>
        {#each r.hops as h, i (i)}
          <li class="grid gap-1 border-b border-line-2 py-2.5 last:border-0" title={h.raw}>
            <div class="flex items-baseline gap-2">
              <span class="tabular w-4 flex-none text-fg-3">{i + 1}</span>
              <span class="min-w-0 flex-1 font-medium break-words text-fg">{h.by || 'A server without a name'}</span>
              {#if h.took !== undefined}<span class={['tabular flex-none', h.took >= 60 ? 'text-warn' : 'text-fg-2']}>{h.took < 0 ? 'clock is behind' : duration(h.took)}</span>{/if}
            </div>
            {#if h.took !== undefined && h.took > 0}<div class="ml-6 h-1 overflow-hidden rounded-full bg-field"><div class={['h-full rounded-full', h.took >= 60 ? 'bg-warn' : 'bg-primary']} style:width="{Math.max(1, (h.took / slowest) * 100)}%"></div></div>{/if}
            <div class="ml-6 text-2xs break-words text-fg-3">
              {#each stepOf(h) as part, n (n)}{#if n}{' · '}{/if}<span class={part.warn ? 'text-warn' : ''}>{part.text}</span>{/each}
            </div>
          </li>
        {/each}
      </ol>
    {/if}
  {:else if bench.tab === 'parts'}
    <Heading text={mail.kind === 'msg' ? 'What Outlook saved' : 'MIME structure'} />
    <ul data-tree>{@render part(mail.tree, 0)}</ul>
    {#if mail.amp !== undefined}<p class="mt-2 text-fg-2">It has an AMP version for Gmail and Yahoo.</p>{/if}
    {#if mail.attachments.length}
      <Heading text="Attachments" count={mail.attachments.length} />
      <ul class="-mx-2">
        {#each mail.attachments as a, i (i)}
          <li class="flex items-center gap-2 px-2 py-0.5">
            <Icon name={isMail(a) ? 'mail' : 'pin'} size={14} class="flex-none text-fg-3" />
            <span class="truncate-1 min-w-0 flex-1 text-fg" title={a.contentType}>{a.filename || a.contentType}</span>
            <span class="tabular text-2xs text-fg-3">{sizeOf(Math.floor((a.data.length * 3) / 4))}</span>
            {#if isMail(a)}<Button variant="ghost" size="sm" title="Open this email here" onclick={() => bench.openAttached(a.filename || 'Attached email', a.data)}>Open</Button>{/if}
            <IconButton size="sm" icon="import" label={`Download ${a.filename || 'it'}`} onclick={() => save(a.filename || 'attachment', a.contentType, a.data)} />
          </li>
        {/each}
      </ul>
    {/if}
    {#if mail.inline.length}
      <Heading text="Images inside" count={mail.inline.length} />
      <ul class="-mx-2">
        {#each mail.inline as a, i (i)}
          <li class="flex items-center gap-2 px-2 py-0.5">
            <img src={`data:${a.contentType};base64,${a.data}`} alt="" class="size-6 flex-none rounded-sm bg-field object-contain" />
            <span class="truncate-1 min-w-0 flex-1 text-fg" title={`cid:${a.cid}`}>{a.filename || a.cid}</span>
            <span class="tabular text-2xs text-fg-3">{sizeOf(Math.floor((a.data.length * 3) / 4))}</span>
            <IconButton size="sm" icon="import" label={`Download ${a.filename || 'it'}`} onclick={() => save(a.filename || a.cid || 'image', a.contentType, a.data)} />
          </li>
        {/each}
      </ul>
    {/if}
  {:else}
    {#if !mail.headers.length}
      <EmptyState scene="blank" small title="No headers in this file" text="Outlook keeps none for a draft or a message sent inside the company." />
    {:else}
      <div class="mb-3 flex gap-2"><SearchField bind:value={find} placeholder="Find in {plural(mail.headers.length, 'header')}" aria-label="Find in the headers" /><IconButton icon="copy" label="Copy the headers" onclick={onCopyHeaders} /></div>
      <dl class="grid gap-2">
        {#each headers as [k, v], i (i)}<div><dt class="text-2xs text-fg-3">{k}</dt><dd class="font-mono text-2xs break-all whitespace-pre-wrap text-fg">{v}</dd></div>{:else}<p class="text-fg-3">No header has “{find}”.</p>{/each}
      </dl>
    {/if}
  {/if}
</div>
