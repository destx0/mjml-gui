import type { Editor } from 'grapesjs';
import { RequiredPluginOptions } from '..';

const CSS = `
.mjml-import { display: grid; gap: 12px; width: min(640px, 86vw); }
.mjml-import-label { color: var(--mj-fg-2); font: 12px/16px var(--mj-font); }
.mjml-import-code {
  box-sizing: border-box; width: 100%; height: min(420px, 55vh); resize: vertical; margin: 0; padding: 10px 12px;
  border: 0; border-radius: 8px; outline: none; background: var(--mj-bg-2); color: var(--mj-fg);
  font: 12px/18px var(--mj-mono, ui-monospace, monospace); font-variant-ligatures: none; tab-size: 2;
  box-shadow: inset 0 0 0 1px var(--mj-line);
}
.mjml-import-code:focus { box-shadow: inset 0 0 0 1px var(--mj-accent); }
.mjml-import-code::placeholder { color: var(--mj-fg-3); }
.mjml-import-actions { display: flex; justify-content: flex-end; }
`;

/**
 * Import MJML (the plugin without the workspace): paste MJML, replace the
 * email. A plain text box; the code view proper is the Monaco code dock.
 */
export default (editor: Editor, opts: RequiredPluginOptions, cmdId: string) => {
  const config = editor.getConfig();
  const pfx = config.stylePrefix || '';
  const t = (label: string) => editor.I18n.t(`grapesjs-mjml.panels.import.${label}`) as string;
  let wrap: HTMLDivElement | null = null;
  let area: HTMLTextAreaElement | null = null;

  const onImport = (code: string) => {
    if (!code.trim()) return;
    // Replaces the whole email: say so (undo still works).
    if (editor.getHtml().trim() && !window.confirm('Replace the current email with the imported MJML? You can undo this.')) return;
    editor.Components.getWrapper()?.set('content', '');
    editor.setComponents(code.trim());
    editor.Modal.close();
  };

  const build = () => {
    if (!document.head.querySelector('style[data-mjml-import]')) {
      const style = document.createElement('style');
      style.setAttribute('data-mjml-import', '');
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    wrap = document.createElement('div');
    wrap.className = 'mjml-import';
    const label = t('label');
    if (label) {
      const labelEl = document.createElement('div');
      labelEl.className = 'mjml-import-label';
      labelEl.textContent = label;
      wrap.appendChild(labelEl);
    }
    area = document.createElement('textarea');
    area.className = 'mjml-import-code';
    area.spellcheck = false;
    area.placeholder = '<mjml>…</mjml>';
    area.setAttribute('aria-label', 'MJML');
    // Keep editor shortcuts (⌫ deletes the selection…) out of the text box.
    area.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onImport(area!.value);
    });
    const actions = document.createElement('div');
    actions.className = 'mjml-import-actions';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `${pfx}btn-prim ${pfx}btn-import`;
    btn.textContent = t('button');
    btn.addEventListener('click', () => onImport(area!.value));
    actions.appendChild(btn);
    wrap.append(area, actions);
  };

  editor.Commands.add(cmdId, {
    run(editor, sender: any = {}) {
      !wrap && build();
      area!.value = opts.importPlaceholder || '';
      editor.Modal.open({ title: t('title'), content: wrap! }).onceClose(() => {
        sender.set && sender.set('active', false);
        editor.stopCommand(cmdId);
      });
      setTimeout(() => area?.focus());
    },
    stop(editor) {
      editor.Modal.close();
    },
  });
};
