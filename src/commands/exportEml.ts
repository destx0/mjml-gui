import type { Editor } from 'grapesjs';
import type { RequiredPluginOptions } from '../types';
import { warnUnapplied } from '../codeEditor/unapplied';
import { cmdExportCases, cmdExportEml, cmdGetHtml } from '../core/contracts';
import { zipStore } from '../core/zip';
import { buildEml, downloadEml, EML_DEFAULTS } from '../eml';
import { packImages } from '../clientPreview/packImages';
import { cidMode, emailWithImages } from '../exportImages';
import { downloadFile, downloadName, safeFileName } from '../exportFiles';
import { appPreferences } from '../settings/preferences';
import { headText } from '../inspector/emailSettings';
import { templateSource } from '../mah/editor';
import { getTemplateDataStore, getTemplateLanguage } from '../templating';
import { hasTemplates, renderTemplateOutput } from '../templating/renderExport';
import { parseScenarios, Scenarios, withDerived } from '../templating/scenarios';
import { scaffoldData } from '../templating/velocity';
import { loadProduction } from '../loadProduction';

export { cmdExportEml };

/**
 * Compile the canvas to HTML and download it as a `.eml` file: the HTML as
 * it goes out (production.ts) plus a plain-text part made from it.
 * Template syntax (e.g. Velocity) is rendered using the
 * email's active sample data or placeholder/default values so the `.eml`
 * previews cleanly in mail clients.
 * Returns the EML source (or a Promise when template rendering or image
 * embedding is async).
 */
export default (editor: Editor, opts: RequiredPluginOptions) => {
  const { Commands } = editor;

  /** Pictures with no file, which go as placeholders, named once it is made. */
  const warnMissing = (lost: Set<string>) => {
    if (!lost.size) return;
    const names = Array.from(lost, (n) => (/^assets\//.test(n) ? n : `cid:${n}`));
    const text = `${names.length} image${names.length === 1 ? ' isn’t' : 's aren’t'} in the project, so the .eml has placeholders for: ${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''}`;
    editor.log(text, { ns: cmdExportEml, level: 'warning' });
    void import('../workspace/ui/kit').then(({ toast }) => toast(text, { kind: 'error', ms: 8000 }));
  };

  /** The email as it goes out; `data`: drawn with one case's data. */
  async function emlOf(lost: Set<string>, data?: Record<string, any>): Promise<string> {
    const result = (await Commands.run(cmdGetHtml)) ?? {};
    (result.errors ?? []).forEach((error: any) => {
      editor.log(error.formattedMessage ?? String(error), {
        ns: cmdExportEml,
        level: 'warning',
        // @ts-ignore
        error,
      });
    });
    const emlOpts = opts.eml ?? {};
    const prefs = appPreferences.get();
    const rawHtml = result.html ?? '';
    const rawSubject = emlOpts.subject ?? (headText(editor, 'title') || prefs.exportDefaultSubject || EML_DEFAULTS.subject);
    const rendered = hasTemplates(editor, rawHtml, rawSubject) ? await renderTemplateOutput(editor, rawHtml, rawSubject, data) : { html: rawHtml, subject: rawSubject };
    const { plainText, productionHtml } = await loadProduction();
    const own = await emailWithImages(productionHtml(rendered.html), editor);
    const { missing } = own;
    // `cid:` images with no file get the canvas's placeholder, as a test send does.
    const { html, inline: parts } = cidMode() === 'keep' ? { html: own.html, inline: own.parts } : await packImages(own.html, own.parts);
    missing.forEach((name) => lost.add(name));
    const headers = {
      from: emlOpts.from ?? (prefs.exportDefaultFrom || EML_DEFAULTS.from),
      to: emlOpts.to ?? (prefs.exportDefaultTo || EML_DEFAULTS.to),
      subject: rendered.subject,
      text: prefs.exportTextPart ? plainText(html) : undefined,
      draft: prefs.exportDraft,
    };
    return parts.length ? buildEml(html, headers, new Date(), parts) : buildEml(html, headers);
  }

  /** Downloads the email with the case on screen (or stand-in values); resolves to the .eml's text. */
  Commands.add(cmdExportEml, async () => {
    warnUnapplied(editor);
    const lost = new Set<string>();
    const eml = await emlOf(lost);
    warnMissing(lost);
    try {
      downloadEml(eml, opts.eml?.filename ?? `${downloadName(editor)}.eml`);
    } catch {
      // No download API (jsdom, blocked popup): the caller still gets the EML.
    }
    return eml;
  });

  /** One .eml for each case, several in a zip; resolves to their names. */
  Commands.add(cmdExportCases, {
    async run(_ed: Editor, _sender: unknown, { names, scenarios }: { names?: string[]; scenarios?: Scenarios } = {}) {
      warnUnapplied(editor);
      const all = scenarios ?? parseScenarios(await getTemplateDataStore(editor).load().catch(() => null));
      const list = (all?.list ?? []).filter((s) => !names || names.includes(s.name));
      if (!all || !list.length) throw new Error('This email has no test data');
      const paths = getTemplateLanguage(editor)?.variables(templateSource(editor)) ?? [];
      const stem = downloadName(editor);
      const taken = new Set<string>();
      const lost = new Set<string>();
      const files: { name: string; eml: string }[] = [];
      for (const { name, data } of list) {
        const base = `${stem}-${safeFileName(name)}`;
        let file = base;
        for (let n = 2; taken.has(file.toLowerCase()); n++) file = `${base} (${n})`;
        taken.add(file.toLowerCase());
        files.push({ name: `${file}.eml`, eml: await emlOf(lost, scaffoldData(paths, withDerived(all, data))) });
      }
      warnMissing(lost);
      if (files.length === 1) downloadEml(files[0].eml, files[0].name);
      else {
        const enc = new TextEncoder();
        const zip = zipStore(files.map((f) => ({ name: f.name, data: enc.encode(f.eml) })));
        downloadFile(new Blob([zip], { type: 'application/zip' }), `${stem}-cases.zip`, 'application/zip');
      }
      return files.map((f) => f.name);
    },
  });
};
