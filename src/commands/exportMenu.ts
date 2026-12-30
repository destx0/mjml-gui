/**
 * Export: copy the email for a sending tool, or download it as a file, with
 * what to fix first in between. The window is view/ExportMenu.svelte.
 */
import type { Editor } from 'grapesjs';
import type { RequiredPluginOptions } from '../types';
import { cmdExportMenu, cmdGetHtml } from '../core/contracts';
import { mountComponent } from '../ui/kit/mount';
import { exportChecks } from './exportChecks';
import { addOutputCommands } from './exportOutput';

export { cmdExportMenu };
export { deliveryChecks, exportChecks, qualityChecks, urlChecks } from './exportChecks';
export { cmdCopyHtml, cmdDownloadHtml, cmdDownloadSource, cmdDownloadVm, exportHtml, exportHtmlRendered } from './exportOutput';
export { type ExportCheck, imageChecks } from './imageChecks';

/** The compiled email, Velocity and all; '' for an empty editor. */
const compiled = async (editor: Editor): Promise<string> => {
  try {
    return ((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '';
  } catch {
    return '';
  }
};

export default (editor: Editor, _opts: RequiredPluginOptions) => {
  addOutputCommands(editor);

  editor.Commands.add(cmdExportMenu, {
    async run(_ed: unknown, sender: { set?: (key: string, value: unknown) => void } = {}, opts: { checkUrls?: boolean } = {}) {
      const [{ default: ExportMenu }, checks] = await Promise.all([import('./view/ExportMenu.svelte'), exportChecks(editor)]);
      const host = document.createElement('div');
      host.className = 'ui';
      const view = mountComponent(ExportMenu, { editor, checks, html: await compiled(editor), checkUrls: !!opts?.checkUrls }, host);
      const title = editor.I18n.t('grapesjs-mjml.panels.exportMenu.title') as string;
      editor.Modal.open({ title, content: host, attributes: { class: 'mjml-export-modal' } }).onceClose(() => {
        view.destroy();
        sender.set?.('active', false);
        editor.stopCommand(cmdExportMenu);
      });
    },
    stop() {
      editor.Modal.close();
    },
  });
};
