<script lang="ts">
  import type { SectionContext } from '../../ui';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import Switch from '../../../ui/kit/Switch.svelte';
  import TextInput from '../../../ui/kit/TextInput.svelte';
  import { fromStore } from '../../../ui/kit/store';
  import { type CidMode, cidMode, setCidMode } from '../../../exportImages';
  import { type OutputMode, outputMode, setOutputMode } from '../../../production';
  import { type FontMode, fontMode, setFontMode } from '../../../webFonts';
  import { appPreferences } from '../../preferences';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';

  let { ctx: _ctx }: { ctx: SectionContext } = $props();

  const prefs = fromStore(appPreferences.get, appPreferences.subscribe);
  let output = $state<OutputMode>(outputMode());
  let cid = $state<CidMode>(cidMode());
  let fonts = $state<FontMode>(fontMode());
  let from = $state(appPreferences.get().exportDefaultFrom);
  let subject = $state(appPreferences.get().exportDefaultSubject);
</script>

<Group title="HTML">
  <Row label="Output" hint="Minified runs email-comb and html-crush; Readable keeps indentation." keywords="html export minify readable production output format">
    <Segmented
      label="HTML output"
      options={[
        { value: 'minified', label: 'Minified' },
        { value: 'readable', label: 'Readable' },
      ]}
      value={output}
      onchange={(m) => (setOutputMode(m), (output = m))} />
  </Row>
  <Row label="Project images" hint="How assets/… images are referenced in HTML and .eml files." keywords="cid images inline mime attachments export">
    <Segmented
      label="Project images"
      options={[
        { value: 'clean', label: 'cid:name' },
        { value: 'rfc', label: 'cid:file@mahmail' },
        { value: 'keep', label: 'Keep paths' },
      ]}
      value={cid}
      onchange={(m) => (setCidMode(m), (cid = m))} />
  </Row>
  <Row label="Web fonts" hint="Link the self-hosted fonts, embed them, or leave them out." keywords="web fonts woff2 inline embed link base64">
    <Segmented
      label="Web fonts"
      options={[
        { value: 'link', label: 'Link' },
        { value: 'inline', label: 'Embed' },
        { value: 'off', label: 'Off' },
      ]}
      value={fonts}
      onchange={(m) => (setFontMode(m), (fonts = m))} />
  </Row>
</Group>

<Group title=".eml files">
  <Row label="Default sender" hint="When an email has none." keywords="eml from sender header default">
    <TextInput class="w-64" bind:value={from} placeholder="sender@example.com" aria-label="Default EML From address" onchange={() => appPreferences.set({ exportDefaultFrom: from.trim() })} />
  </Row>
  <Row label="Default subject" hint="When the email’s <title> is empty." keywords="eml subject title header default">
    <TextInput class="w-64" bind:value={subject} placeholder="Subject" aria-label="Default EML subject" onchange={() => appPreferences.set({ exportDefaultSubject: subject.trim() })} />
  </Row>
</Group>

<Group title="Batch export">
  <Row label="Minify the zip" hint="Studio’s folder export starts minified." keywords="batch zip minify export studio folder">
    <Switch label="Minify batch ZIP exports" checked={prefs.current.exportBatchMinify} onchange={(on) => appPreferences.set({ exportBatchMinify: on })} />
  </Row>
</Group>
