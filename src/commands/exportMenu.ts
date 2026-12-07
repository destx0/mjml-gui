import type { Component, Editor } from 'grapesjs';
import { RequiredPluginOptions } from '..';
import { cmdGetMjml, cmdGetMjmlToHtml } from '.';
import { cmdExportEml } from './exportEml';
import { downloadFile, getExportName } from '../exportFiles';
import { toCidImages } from '../exportImages';
import { uiIcon, UiIconName } from '../icons';
import { headText } from '../inspector/emailSettings';
import { getTemplateLanguage } from '../templating';
import { isMarker, markerBlocks } from '../templating/component';
import { compatData, familyName } from '../compat/data';
import { groupIssues } from '../compat/diagnose';
import { emailIssues } from '../compat/guide';
import { cmdCompatGuide } from '../compat/monaco';
import { compatSettings } from '../compat/settings';

export const cmdExportMenu = 'mjml-export-menu';
export const cmdDownloadMjml = 'mjml-download-mjml';
export const cmdDownloadHtml = 'mjml-download-html';
export const cmdCopyHtml = 'mjml-copy-html';

/** The compiled HTML as exported: project images become `cid:` references. */
export const exportHtml = (editor: Editor): string => toCidImages((editor.Commands.run(cmdGetMjmlToHtml) ?? {}).html ?? '').html;

export interface ExportCheck {
  level: 'warn' | 'info';
  text: string;
  /** Why it matters / how to fix (tooltip). */
  detail?: string;
  /** Component to select from the check. */
  target?: Component;
  /** Button instead of "Show". */
  action?: { label: string; run: () => void };
}

/** Things worth fixing before an email goes out. */
export function exportChecks(editor: Editor): ExportCheck[] {
  const checks: ExportCheck[] = [];
  const wrapper = editor.getWrapper();
  if (!wrapper) return checks;

  if (getTemplateLanguage(editor)) {
    const { unmatched } = markerBlocks(editor);
    if (unmatched.size) {
      const first = Array.from(unmatched)[0];
      checks.push({ level: 'warn', text: `${unmatched.size} unmatched Velocity directive${unmatched.size === 1 ? '' : 's'}`, detail: `No matching #if/#foreach or #end: ${String(first.get('code')).slice(0, 60)}`, target: first });
    }
  }

  let mjml = '';
  let html = '';
  try {
    mjml = String(editor.Commands.run(cmdGetMjml) || '');
    html = (editor.Commands.run(cmdGetMjmlToHtml) ?? {}).html ?? '';
  } catch {
    // Nothing to compile yet (empty editor).
  }
  const noDefault = new Set<string>();
  mjml.replace(/\{\{\s*(lead|company)\.([^}:]+?)\s*\}\}/g, (m) => (noDefault.add(m), m));
  if (noDefault.size) {
    const list = Array.from(noDefault);
    checks.push({ level: 'warn', text: `${list.length} Marketo token${list.length === 1 ? '' : 's'} without a default`, detail: `${list.join('\n')}\nAn empty field prints nothing. Add :default=…` });
  }

  let noAlt = 0;
  let firstNoAlt: Component | undefined;
  let emptyLinks = 0;
  let firstEmptyLink: Component | undefined;
  wrapper.onAll((cmp) => {
    if (isMarker(cmp)) return;
    const type = String(cmp.get('type'));
    const attrs = cmp.getAttributes();
    if (type === 'mj-image' && !String(attrs.alt || '').trim()) {
      noAlt++;
      firstNoAlt = firstNoAlt || cmp;
    }
    if ((type === 'mj-button' || (type === 'mj-image' && 'href' in attrs)) && /^\s*#?\s*$/.test(String(attrs.href ?? ''))) {
      emptyLinks++;
      firstEmptyLink = firstEmptyLink || cmp;
    }
  });
  emptyLinks && checks.push({ level: 'warn', text: `${emptyLinks} link${emptyLinks === 1 ? '' : 's'} to nowhere`, detail: 'Buttons or linked images with an empty or “#” link.', target: firstEmptyLink });
  noAlt && checks.push({ level: 'info', text: `${noAlt} image${noAlt === 1 ? '' : 's'} without alt text`, detail: 'Many inboxes show alt text while images are blocked.', target: firstNoAlt });
  !headText(editor, 'mj-preview') && checks.push({ level: 'info', text: 'No preview text', detail: 'Inboxes show the first words of the email instead. Set it in Design with nothing selected.' });

  if (compatData() && compatSettings().level !== 'off') {
    const groups = groupIssues(emailIssues(editor).filter((i) => i.severity !== 'hint'));
    const errors = groups.filter((g) => g.severity === 'error');
    if (groups.length) {
      const clients = compatSettings().families.map(familyName).join(', ');
      checks.push({
        level: errors.length ? 'warn' : 'info',
        text: errors.length
          ? `${errors.length} feature${errors.length === 1 ? ' that fails' : 's that fail'} in many inboxes`
          : `${groups.length} feature${groups.length === 1 ? ' that needs' : 's that need'} a fallback in some inboxes`,
        detail: `${groups.map((g) => g.feature.title).slice(0, 8).join(', ')}${groups.length > 8 ? '…' : ''}\nChecked for ${clients}.`,
        action: { label: 'Details', run: () => editor.runCommand(cmdCompatGuide, { tab: 'email' }) },
      });
    }
  }

  const { images } = toCidImages(html);
  images.length &&
    checks.push({
      level: 'info',
      text: `${images.length} image${images.length === 1 ? '' : 's'} as cid: links`,
      detail: `Embedded in the email file. For pasted HTML, upload ${images.length === 1 ? 'it' : 'them'} and replace the cid: links.`,
    });
  return checks;
}

const MENU_CSS = `
.mjml-export-modal .gjs-mdl-dialog { max-width: 560px; }
.mjml-export { font: 12px/18px var(--mj-font, sans-serif); color: var(--mj-fg); }
.mjml-export-checks { display: grid; gap: 6px; margin: 0 0 12px; }
.mjml-export-check { display: grid; grid-template-columns: 16px 1fr auto; align-items: start; gap: 8px; cursor: default; padding: 8px 10px; border-radius: 6px; background: var(--mj-bg-2); color: var(--mj-fg-2); }
.mjml-export-check svg { width: 15px; height: 15px; margin-top: 1px; }
.mjml-export-check[data-level="warn"] svg { color: var(--mj-override, #e69875); }
.mjml-export-check[data-level="info"] svg { color: var(--mj-fg-3); }
.mjml-export-check button { border: 0; background: none; padding: 0; color: var(--mj-accent); cursor: pointer; font: inherit; }
.mjml-export-ok { display: flex; align-items: center; gap: 8px; margin: 0 0 12px; color: var(--mj-fg-2); }
.mjml-export-ok svg { width: 15px; height: 15px; color: var(--mj-accent); }
.mjml-export-row { display: flex; align-items: center; gap: 12px; padding: 12px 2px; border-top: 1px solid var(--mj-line, rgba(255,255,255,.08)); }
.mjml-export-info { flex: 1; min-width: 0; }
.mjml-export-title { font-weight: 600; color: var(--mj-fg); }
.mjml-export-desc { color: var(--mj-fg-3); font-size: 11px; }
.mjml-export-btn {
  display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 0; border-radius: 6px; cursor: pointer;
  background: var(--mj-bg-2); color: var(--mj-fg); font: 500 11px var(--mj-font, sans-serif);
}
.mjml-export-btn:hover { background: var(--mj-bg-3, var(--mj-hover)); }
.mjml-export-btn.is-primary { background: var(--mj-accent); color: var(--mj-accent-fg); }
.mjml-export-btn.is-primary:hover { background: var(--mj-accent-2, var(--mj-accent)); }
.mjml-export-btn svg { width: 14px; height: 14px; }
`;

/**
 * Export: checks first (things to fix before sending), then the email as
 * HTML (copy to paste into an ESP, or download), MJML source, or a .eml
 * file with images embedded.
 */
export default (editor: Editor, _opts: RequiredPluginOptions) => {
  const { Commands } = editor;
  const t = (key: string) => editor.I18n.t(`grapesjs-mjml.panels.exportMenu.${key}`) as string;

  Commands.add(cmdDownloadMjml, () => {
    const mjml = Commands.run(cmdGetMjml);
    try {
      downloadFile(mjml, `${getExportName(editor)}.mjml`, 'application/xml');
    } catch {
      // No download API (jsdom, blocked popup) — caller still gets the content.
    }
    return mjml;
  });

  Commands.add(cmdDownloadHtml, () => {
    const html = exportHtml(editor);
    try {
      downloadFile(html, `${getExportName(editor)}.html`, 'text/html');
    } catch {
      // No download API — caller still gets the content.
    }
    return html;
  });

  Commands.add(cmdCopyHtml, () => {
    const html = exportHtml(editor);
    navigator.clipboard?.writeText?.(html);
    return html;
  });

  const ensureCss = () => {
    if (document.head.querySelector('style[data-mjml-export]')) return;
    const style = document.createElement('style');
    style.setAttribute('data-mjml-export', '');
    style.textContent = MENU_CSS;
    document.head.appendChild(style);
  };

  const button = (label: string, icon: UiIconName, primary: boolean, run: (btn: HTMLButtonElement) => void) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `mjml-export-btn${primary ? ' is-primary' : ''}`;
    btn.innerHTML = `${uiIcon(icon)}<span></span>`;
    (btn.lastChild as HTMLElement).textContent = label;
    btn.addEventListener('click', () => run(btn));
    return btn;
  };

  const row = (title: string, desc: string, ...buttons: HTMLButtonElement[]) => {
    const el = document.createElement('div');
    el.className = 'mjml-export-row';
    const info = document.createElement('div');
    info.className = 'mjml-export-info';
    info.innerHTML = '<div class="mjml-export-title"></div><div class="mjml-export-desc"></div>';
    (info.firstChild as HTMLElement).textContent = title;
    (info.lastChild as HTMLElement).textContent = desc;
    el.append(info, ...buttons);
    return el;
  };

  const download = (cmd: string) => (btn: HTMLButtonElement) => {
    const out = Commands.run(cmd);
    btn.disabled = true;
    Promise.resolve(out).finally(() => editor.Modal.close());
  };

  Commands.add(cmdExportMenu, {
    run(_ed: unknown, sender: any = {}) {
      ensureCss();
      const wrap = document.createElement('div');
      wrap.className = 'mjml-export';

      const checks = exportChecks(editor);
      if (checks.length) {
        const list = document.createElement('div');
        list.className = 'mjml-export-checks';
        checks.forEach((check) => {
          const item = document.createElement('div');
          item.className = 'mjml-export-check';
          item.dataset.level = check.level;
          check.detail && (item.title = check.detail);
          item.innerHTML = `${uiIcon(check.level === 'warn' ? 'alert' : 'info')}<span></span>`;
          const text = item.lastChild as HTMLElement;
          text.textContent = check.text;
          if (check.action) {
            const act = document.createElement('button');
            act.type = 'button';
            act.textContent = check.action.label;
            act.addEventListener('click', () => {
              editor.Modal.close();
              check.action!.run();
            });
            item.appendChild(act);
          } else if (check.target) {
            const show = document.createElement('button');
            show.type = 'button';
            show.textContent = 'Show';
            show.addEventListener('click', () => {
              editor.Modal.close();
              editor.select(check.target!);
              check.target!.view?.el?.scrollIntoView?.({ block: 'center' });
            });
            item.appendChild(show);
          }
          list.appendChild(item);
        });
        wrap.appendChild(list);
      } else {
        const ok = document.createElement('div');
        ok.className = 'mjml-export-ok';
        ok.innerHTML = `${uiIcon('check')}<span>No issues found.</span>`;
        wrap.appendChild(ok);
      }

      wrap.append(
        row(
          t('htmlTitle'),
          t('htmlDesc'),
          button(t('copy'), 'copy', true, (btn) => {
            const label = btn.lastChild as HTMLElement;
            const show = (text: string) => {
              label.textContent = text;
              setTimeout(() => (label.textContent = t('copy')), 1500);
            };
            // Say "Copied" only once the clipboard took it.
            Promise.resolve()
              .then(() => navigator.clipboard.writeText(exportHtml(editor)))
              .then(() => show(t('copied')), () => show("Couldn't copy"));
          }),
          button(t('download'), 'export', false, download(cmdDownloadHtml)),
        ),
        row(t('emlTitle'), t('emlDesc'), button(t('download'), 'export', false, download(cmdExportEml))),
        row(t('mjmlTitle'), t('mjmlDesc'), button(t('download'), 'export', false, download(cmdDownloadMjml))),
      );
      editor.Modal.open({ title: t('title'), content: wrap, attributes: { class: 'mjml-export-modal' } }).onceClose(() => {
        sender.set && sender.set('active', false);
        editor.stopCommand(cmdExportMenu);
      });
    },
    stop() {
      editor.Modal.close();
    },
  });
};
