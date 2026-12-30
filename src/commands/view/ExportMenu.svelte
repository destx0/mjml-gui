<!--
  Export: copying the HTML leads (that is what most people come for), then what
  to fix, then one row a file. What is set once and rarely changed is folded.
-->
<script lang="ts">
  import type { Editor } from 'grapesjs';
  import { tick, untrack } from 'svelte';
  import { emailUrls } from '../../compat/urlCheck';
  import { lintConfig } from '../../compat/lintConfig';
  import { openLintRules } from '../../compat/lintRules';
  import { cmdExportCases, cmdExportEml, cmdGetHtml, cmdSendPanel, cmdShareReview } from '../../core/contracts';
  import { plural } from '../../core/dom';
  import { type CidMode, cidMode, setCidMode } from '../../exportImages';
  import { headText } from '../../inspector/emailSettings';
  import { type OutputMode, outputMode, setOutputMode } from '../../outputMode';
  import { sendStatus } from '../../sendTest';
  import { getTemplateDataStore } from '../../templating';
  import { hasTemplates, loadRenderData, renderWithData } from '../../templating/renderExport';
  import { parseScenarios } from '../../templating/scenarios';
  import Button from '../../ui/kit/Button.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import { type FontMode, fontMode, getWebFonts, inlineFontBytes, setFontMode, usedFaces } from '../../webFonts';
  import { projectImages, urlChecks } from '../exportChecks';
  import { asExported, cmdDownloadHtml, cmdDownloadSource, cmdDownloadVm, exportHtml, exportHtmlRendered } from '../exportOutput';
  import type { ExportCheck } from '../imageChecks';
  import Checks from './Checks.svelte';
  import ExportRow from './ExportRow.svelte';

  type Props = { editor: Editor; checks: ExportCheck[]; /** The compiled email, as it was when this opened. */ html: string; /** Opens the links right away. */ checkUrls: boolean };
  let props: Props = $props();
  // A window over one email, as it was when it opened.
  const { editor, checks, html, checkUrls } = untrack(() => props);
  const { Commands } = editor;
  const t = (key: string, params?: Record<string, string>) => editor.I18n.t(`grapesjs-mjml.panels.exportMenu.${key}`, params && { params }) as string;

  const FONTS: { value: FontMode; label: string; title: string }[] = [
    { value: 'link', label: 'Link', title: 'An @font-face block linking the font files by their HTTPS URLs (a few hundred bytes)' },
    { value: 'inline', label: 'Embed', title: 'The font files inside the email as base64. Large: Gmail clips emails over 102 KB and drops <style> over 16 KB' },
    { value: 'off', label: 'Off', title: 'No web fonts: every inbox shows the fallback stack' },
  ];
  const OUTPUT: { value: OutputMode; label: string; title: string }[] = [
    { value: 'minified', label: 'Minified', title: 'Indentation and line breaks removed (kept around Velocity directives). Smaller: Gmail clips emails over 102 KB' },
    { value: 'readable', label: 'Readable', title: 'Indented like the code view. Unused CSS is removed either way' },
  ];
  const CIDS: { value: CidMode; label: string; title: string }[] = [
    { value: 'clean', label: 'cid:logo', title: 'Content-ID from the file name: cid:logo (what most sending tools expect)' },
    { value: 'rfc', label: 'cid:…@mahmail', title: 'Content-ID as an address (RFC 2392): cid:logo.png@mahmail' },
    { value: 'keep', label: 'Keep paths', title: 'No cid: links, images stay assets/… (upload them and host the files yourself)' },
  ];

  const hasVm = hasTemplates(editor, html, headText(editor, 'title'));
  const images = projectImages(html);
  const families = [...new Set(usedFaces(html, getWebFonts(editor)).map((f) => f.font.family))];
  const urls = emailUrls(html).urls.length;
  const { off, custom } = lintConfig(editor);
  const rules = [off.length && `${off.length} off`, custom.length && `${custom.length} custom`].filter(Boolean).join(', ');

  /* Copy, with Velocity kept or its values filled in. The data is read ahead, so that copying is still part of the click. */
  let velocity = $state<'with' | 'without'>('with');
  let data: Record<string, any> | undefined;
  if (hasVm) void loadRenderData(editor, html).then((d) => (data = d));
  const output = async (): Promise<string> => {
    if (velocity === 'with' || !hasVm) return exportHtml(editor);
    if (!data) return exportHtmlRendered(editor);
    return asExported(renderWithData(editor, ((await Commands.run(cmdGetHtml)) ?? {}).html ?? '', data));
  };
  let copied = $state('');
  let copiedTimer = 0;
  $effect(() => () => clearTimeout(copiedTimer));
  async function copy() {
    try {
      await navigator.clipboard.writeText(await output());
      copied = t('copied');
    } catch {
      copied = "Couldn't copy";
    }
    clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => (copied = ''), 1500);
  }

  let from = $state('');
  let cases = $state(0);
  void sendStatus().then((s) => s.enabled && (from = s.from || 'the server'));
  void getTemplateDataStore(editor)
    .load()
    .catch(() => null)
    .then((saved) => (cases = parseScenarios(saved)?.list.length ?? 0));

  const go = (cmd: string) => {
    editor.Modal.close();
    Commands.run(cmd);
  };
  let busy = $state('');
  function download(cmd: string, opts?: Record<string, unknown>) {
    busy = cmd;
    void Promise.resolve(Commands.run(cmd, opts)).finally(() => editor.Modal.close());
  }

  /** A browser can't start an app: the .eml is downloaded for Windows to open, and the row says with which. */
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const onWindows = /^win/i.test(nav.userAgentData?.platform || nav.platform || '') || /Windows NT/i.test(nav.userAgent);
  const OUTLOOKS = onWindows ? [{ label: t('outlookNew'), app: 'Outlook (new)' }, { label: t('outlookClassic'), app: 'Outlook (classic)' }] : [];
  let openWith = $state('');

  let options = $state(checkUrls);
  let fold: HTMLButtonElement;
  async function toggleOptions() {
    options = !options;
    await tick();
    options && fold.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }
  let outputAs = $state(outputMode());
  let cidAs = $state(cidMode());
  let fontAs = $state(fontMode());
  let fontKb = $state(0);
  $effect(() => {
    if (fontAs === 'inline' && families.length) void inlineFontBytes(editor, html).then((bytes) => (fontKb = Math.round(bytes / 1024)));
  });
  const heavy = $derived(fontAs === 'inline' && fontKb > 0);

  /* Links and pictures are opened only when asked. */
  let opening = $state(false);
  let found = $state<{ text: string; state: '' | 'ok' | 'error'; checks: ExportCheck[] }>({ text: plural(urls, 'web address', 'web addresses'), state: '', checks: [] });
  async function openLinks() {
    opening = true;
    found = { text: 'Opening them…', state: '', checks: [] };
    try {
      const { checks: dead, summary } = await urlChecks(editor, html, (n, all) => (found.text = `Opening them… ${n} of ${all}`));
      found = { text: summary, state: dead.some((c) => c.level === 'warn') ? 'error' : 'ok', checks: dead };
    } catch (err) {
      found = { text: err instanceof Error ? err.message : String(err), state: 'error', checks: [] };
    }
    opening = false;
  }
  if (checkUrls && urls) void openLinks();
</script>

{#snippet file(cmd: string, opts?: () => Record<string, unknown> | undefined)}
  <Button icon="export" disabled={busy === cmd} onclick={() => download(cmd, opts?.())}>{t('download')}</Button>
{/snippet}

<div class="flex flex-col gap-3" data-export>
  <div class="flex flex-wrap gap-2">
    <Button variant="primary" icon="copy" class="h-(--ds-ctl-lg) flex-1" title={t('copyHtmlTip')} data-copy onclick={copy}><span aria-live="polite">{copied || t('copyHtml')}</span></Button>
    {#if from}
      <Button icon="mail" class="h-(--ds-ctl-lg)" title={`${hasVm ? t('sendDescRendered') : t('sendDesc')}\nFrom ${from}`} data-send-test onclick={() => go(cmdSendPanel)}>{t('sendOpen')}</Button>
    {/if}
    {#if hasVm}
      <Segmented
        label="Velocity in the HTML"
        stretch
        value={velocity}
        onchange={(v) => (velocity = v)}
        options={[{ value: 'with', label: t('htmlWithScript'), title: t('htmlWithScriptTip') }, { value: 'without', label: t('htmlWithoutScript'), title: t('htmlWithoutScriptTip') }]} />
    {/if}
  </div>

  <div data-export-status>
    {#if checks.length}
      <Checks {editor} {checks} shown={3} />
    {:else}
      <p class="flex items-center gap-2 text-2xs text-fg-2"><Icon name="check" size={15} class="text-primary" />No issues found</p>
    {/if}
  </div>

  <div class="border-t border-line pt-2" data-export-files>
    <ExportRow row="html" name={t('htmlTitle')} detail={velocity === 'with' ? t('htmlDesc') : t('htmlDescRendered')}>
      {@render file(cmdDownloadHtml, () => (velocity === 'with' ? undefined : { withScript: false, data }))}
    </ExportRow>
    <ExportRow row="eml" name={t('emlTitle')} detail={openWith ? t('outlookDone', { app: openWith }) : hasVm ? t('emlDescRendered') : t('emlDesc')} state={openWith ? 'ok' : ''}>
      {#each OUTLOOKS as o (o.app)}
        <Button icon="mail" title={t('outlookTip', { app: o.app })} onclick={() => ((openWith = o.app), Commands.run(cmdExportEml))}>{o.label}</Button>
      {/each}
      {#if cases > 1}
        <Button icon="export" disabled={busy === cmdExportCases} title="Once with each test case’s data: a zip of .eml files" data-cases onclick={() => download(cmdExportCases)}>{cases} cases</Button>
      {/if}
      {@render file(cmdExportEml)}
    </ExportRow>
    <ExportRow row="vm" name={t('vmTitle')} detail={t('vmDesc')}>{@render file(cmdDownloadVm)}</ExportRow>
    <ExportRow row="review" name="Review page" detail="They comment and approve, no login" tip="One file to send: they click the email to comment, and approve it or ask for changes">
      <Button icon="external" onclick={() => go(cmdShareReview)}>Make one…</Button>
    </ExportRow>
    <ExportRow row="mah" name={t('mahTitle')} detail={t('mahDesc')}>{@render file(cmdDownloadSource)}</ExportRow>
  </div>

  <div class="border-t border-line pt-2">
    <button bind:this={fold} type="button" class="group flex w-full items-center py-1 text-xs font-medium text-fg-2 hover:text-fg" aria-expanded={options} data-options onclick={toggleOptions}>
      <span class="flex-1">Options</span>
      <Icon name="chevron" size={14} class="-rotate-90 transition-transform duration-150 group-aria-expanded:rotate-0 motion-reduce:transition-none" />
    </button>
    {#if options}
      <div data-export-options>
        <ExportRow row="output" name="Output" detail="Unused CSS removed" tip="Every export and test send: CSS rules and class names nothing uses are removed, long headings never end on a word alone, and the text version is made from the HTML.">
          <Segmented label="Output" value={outputAs} onchange={(v) => (setOutputMode(v), (outputAs = v))} options={OUTPUT} />
        </ExportRow>
        {#if images.length}
          <ExportRow row="images" name="Images" detail={plural(images.length, 'project image')}>
            <Segmented label="Image links" value={cidAs} onchange={(v) => (setCidMode(v), (cidAs = v))} options={CIDS} />
          </ExportRow>
        {/if}
        {#if families.length}
          <ExportRow row="fonts" name="Web fonts" detail={heavy ? `+${fontKb} KB: Gmail clips emails over 102 KB and ignores web fonts anyway` : families.join(', ')} state={heavy ? 'error' : ''}>
            <Segmented label="Web fonts" value={fontAs} onchange={(v) => (setFontMode(v), (fontAs = v))} options={FONTS} />
          </ExportRow>
        {/if}
        {#if urls}
          <ExportRow
            row="urls"
            name="Links and images"
            detail={found.text}
            state={found.state}
            tip="Opens every link and image once, from the mahMail server, and lists the dead ones. Needs internet. Unsubscribe links and links with template code are left out.">
            <Button icon="link" disabled={opening} onclick={openLinks}>Check</Button>
          </ExportRow>
          {#if found.checks.length}<Checks {editor} checks={found.checks} />{/if}
        {/if}
        <button type="button" class="py-1.5 text-2xs text-fg-3 hover:text-fg" title="Which checks run in this project, and its own rules" data-rules onclick={() => openLintRules(editor)}>Check rules{rules && ` (${rules})`}</button>
      </div>
    {/if}
  </div>
</div>
