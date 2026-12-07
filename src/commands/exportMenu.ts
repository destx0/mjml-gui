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
import { hasTemplates, loadRenderData, renderTemplateOutput, renderWithData } from '../templating/renderExport';
import { compatData, familyName } from '../compat/data';
import { groupIssues } from '../compat/diagnose';
import { emailIssues } from '../compat/guide';
import { cmdCompatGuide } from '../compat/monaco';
import { compatSettings } from '../compat/settings';
import { forgetRecipient, isEmail, lastRecipients, recentRecipients, rememberRecipients, sendStatus, sendTestEmail } from '../sendTest';

export const cmdExportMenu = 'mjml-export-menu';
export const cmdDownloadMjml = 'mjml-download-mjml';
export const cmdDownloadHtml = 'mjml-download-html';
export const cmdCopyHtml = 'mjml-copy-html';

/** The compiled HTML as exported: project images become `cid:` references. */
export const exportHtml = (editor: Editor): string => toCidImages((editor.Commands.run(cmdGetMjmlToHtml) ?? {}).html ?? '').html;

/** Compiled HTML with VM/template syntax rendered using active sample data or placeholder values. */
export async function exportHtmlRendered(editor: Editor, preloadedData?: Record<string, any>): Promise<string> {
  const rawHtml = (editor.Commands.run(cmdGetMjmlToHtml) ?? {}).html ?? '';
  const { html } = await renderTemplateOutput(editor, rawHtml, undefined, preloadedData);
  return toCidImages(html).html;
}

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
.mjml-export-btn:disabled { opacity: .6; cursor: default; }
.mjml-export-btn[aria-disabled="true"] { opacity: .5; cursor: not-allowed; }
.mjml-export-send { padding: 12px 2px; border-top: 1px solid var(--mj-line, rgba(255,255,255,.08)); }
.mjml-export-send > .mjml-export-row { padding: 0 0 8px; border-top: 0; }
.mjml-export-group { padding: 12px 2px; border-top: 1px solid var(--mj-line, rgba(255,255,255,.08)); }
.mjml-export-group > .mjml-export-row { padding: 0; border-top: 0; }
.mjml-export-seg { display: inline-flex; margin-top: 8px; padding: 2px; border-radius: 7px; background: var(--mj-bg-2); }
.mjml-export-seg button {
  height: 22px; padding: 0 9px; border: 0; border-radius: 5px; background: none; color: var(--mj-fg-3);
  font: 500 11px/1 var(--mj-font, sans-serif); cursor: pointer;
}
.mjml-export-seg button:hover { color: var(--mj-fg); }
.mjml-export-seg button.is-on { background: var(--mj-bg-3, var(--mj-hover)); color: var(--mj-fg); }
.mjml-export-to {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 32px; padding: 4px; cursor: text;
  border: 1px solid transparent; border-radius: 6px; background: var(--mj-bg-2);
}
.mjml-export-to:focus-within { border-color: var(--mj-accent); }
.mjml-export-to input {
  flex: 1; min-width: 160px; height: 22px; padding: 0 4px; border: 0; outline: 0; background: none;
  color: var(--mj-fg); font: 12px var(--mj-font, sans-serif);
}
.mjml-export-chip {
  display: inline-flex; align-items: center; gap: 2px; max-width: 100%; height: 22px; padding: 0 2px 0 8px; border-radius: 11px;
  background: var(--mj-bg-3, var(--mj-hover)); color: var(--mj-fg); font-size: 11px; white-space: nowrap;
}
.mjml-export-chip > span { overflow: hidden; text-overflow: ellipsis; }
.mjml-export-chip[data-invalid] { color: var(--mj-override, #e69875); }
.mjml-export-chip button {
  display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 9px;
  background: none; color: var(--mj-fg-3); font: 13px/1 var(--mj-font, sans-serif); cursor: pointer;
}
.mjml-export-chip button:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjml-export-recent { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 8px; color: var(--mj-fg-3); font-size: 11px; }
.mjml-export-recent[hidden] { display: none; }
.mjml-export-recent .mjml-export-chip { background: none; box-shadow: inset 0 0 0 1px var(--mj-bg-3, var(--mj-hover)); color: var(--mj-fg-2); }
.mjml-export-recent .mjml-export-chip > button:first-child { width: auto; height: auto; padding: 0; border-radius: 0; color: inherit; font: inherit; }
.mjml-export-recent .mjml-export-chip > button:first-child:hover { background: none; color: var(--mj-fg); }
.mjml-export-desc[data-state="error"] { color: var(--mj-override, #e69875); }
.mjml-export-desc[data-state="ok"] { color: var(--mj-accent); }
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

  Commands.add(cmdDownloadHtml, (_ed, _sender, opts?: { withScript?: boolean; data?: Record<string, any> }) => {
    const finish = (html: string) => {
      try {
        downloadFile(html, `${getExportName(editor)}.html`, 'text/html');
      } catch {
        // No download API — caller still gets the content.
      }
      return html;
    };
    if (opts?.withScript === false) {
      return exportHtmlRendered(editor, opts.data).then(finish);
    }
    return finish(exportHtml(editor));
  });

  Commands.add(cmdCopyHtml, (_ed, _sender, opts?: { withScript?: boolean; data?: Record<string, any> }) => {
    if (opts?.withScript === false) {
      return exportHtmlRendered(editor, opts.data).then((html) => {
        navigator.clipboard?.writeText?.(html);
        return html;
      });
    }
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

  const row = (title: string, desc: string, ...buttons: HTMLElement[]) => {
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

  const download = (cmd: string, opts?: () => Record<string, any> | undefined) => (btn: HTMLButtonElement) => {
    const out = Commands.run(cmd, opts?.());
    btn.disabled = true;
    Promise.resolve(out).finally(() => editor.Modal.close());
  };

  /**
   * "Open in Outlook": a browser can't launch an app, so this downloads the
   * .eml (placeholder From/To) for Windows to open, then says which app to use.
   * Windows only; elsewhere the button explains that instead.
   */
  const tApp = (key: string, app: string) => editor.I18n.t(`grapesjs-mjml.panels.exportMenu.${key}`, { params: { app } }) as string;
  const onWindows = () => {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    return /^win/i.test(nav.userAgentData?.platform || nav.platform || '') || /Windows NT/i.test(nav.userAgent);
  };
  const outlookButton = (label: string, app: string, desc: () => HTMLElement) => {
    const windows = onWindows();
    const btn = button(label, 'mail', false, () => {
      const el = desc();
      el.dataset.state = windows ? 'ok' : 'error';
      el.textContent = windows ? tApp('outlookDone', app) : t('windowsOnly');
      windows && Commands.run(cmdExportEml);
    });
    btn.title = windows ? tApp('outlookTip', app) : t('windowsOnly');
    windows || btn.setAttribute('aria-disabled', 'true');
    return btn;
  };

  /** "Send test": recipients as chips, last ones prefilled, earlier ones one click away. */
  const sendSection = (from: string, hasVm: boolean) => {
    let to = lastRecipients();
    const section = document.createElement('div');
    section.className = 'mjml-export-send';

    const field = document.createElement('div');
    field.className = 'mjml-export-to';
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'email';
    input.autocomplete = 'email';
    input.placeholder = t('sendPlaceholder');
    input.setAttribute('aria-label', t('sendTo'));
    field.appendChild(input);
    field.addEventListener('mousedown', (e) => e.target === field && (e.preventDefault(), input.focus()));

    const recent = document.createElement('div');
    recent.className = 'mjml-export-recent';

    const chip = (addr: string, actions: HTMLButtonElement[], label?: HTMLElement) => {
      const el = document.createElement('span');
      el.className = 'mjml-export-chip';
      if (label) el.appendChild(label);
      else {
        const text = document.createElement('span');
        text.textContent = addr;
        el.appendChild(text);
      }
      el.append(...actions);
      return el;
    };
    const iconBtn = (text: string, title: string, run: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.title = title;
      b.setAttribute('aria-label', `${title} ${text === '×' ? '' : text}`.trim());
      b.addEventListener('click', (e) => (e.stopPropagation(), run()));
      return b;
    };

    const render = () => {
      field.querySelectorAll('.mjml-export-chip').forEach((el) => el.remove());
      to.forEach((addr) => {
        const el = chip(addr, [iconBtn('×', `Remove ${addr}`, () => ((to = to.filter((v) => v !== addr)), render()))]);
        if (!isEmail(addr)) {
          el.dataset.invalid = '';
          el.title = t('sendInvalid');
        }
        field.insertBefore(el, input);
      });
      const has = new Set(to.map((v) => v.toLowerCase()));
      const rest = recentRecipients().filter((v) => !has.has(v.toLowerCase()));
      recent.textContent = '';
      recent.hidden = !rest.length;
      if (!rest.length) return;
      const label = document.createElement('span');
      label.textContent = t('sendRecent');
      recent.appendChild(label);
      rest.forEach((addr) => {
        const add = iconBtn(addr, `Add ${addr}`, () => ((to = [...to, addr]), render(), input.focus()));
        const forget = iconBtn('×', `Forget ${addr}`, () => (forgetRecipient(addr), render()));
        recent.appendChild(chip(addr, [forget], add));
      });
    };

    /** Typed text → chips (comma, semicolon, space or newline separated). */
    const commit = () => {
      const typed = input.value.split(/[\s,;]+/).map((v) => v.trim()).filter(Boolean);
      input.value = '';
      if (!typed.length) return false;
      const has = new Set(to.map((v) => v.toLowerCase()));
      typed.forEach((v) => !has.has(v.toLowerCase()) && (has.add(v.toLowerCase()), to.push(v)));
      render();
      return true;
    };

    input.addEventListener('keydown', (e) => {
      if (['Enter', ',', ';', ' ', 'Tab'].includes(e.key) && input.value.trim()) {
        if (e.key !== 'Tab') e.preventDefault();
        commit();
        if (e.key === 'Enter' && !(e.ctrlKey || e.metaKey)) return;
      }
      if (e.key === 'Enter') (e.preventDefault(), send.click());
      if (e.key === 'Backspace' && !input.value && to.length) (to = to.slice(0, -1)), render();
    });
    input.addEventListener('paste', () => setTimeout(commit));
    input.addEventListener('blur', () => commit());

    const send = button(t('send'), 'mail', true, async (btn) => {
      commit();
      const bad = to.find((v) => !isEmail(v));
      if (!to.length || bad) {
        desc.dataset.state = 'error';
        desc.textContent = bad ? `“${bad}” ${t('sendInvalidShort')}` : t('sendNone');
        input.focus();
        return;
      }
      const label = btn.lastChild as HTMLElement;
      btn.disabled = true;
      label.textContent = t('sending');
      const res = await sendTestEmail(editor, to);
      btn.disabled = false;
      label.textContent = t('send');
      desc.dataset.state = res.ok ? 'ok' : 'error';
      desc.textContent = res.ok ? `${t('sent')} to ${res.to.length > 2 ? `${res.to.length} people` : res.to.join(' and ')}` : res.error;
      if (res.ok) {
        rememberRecipients(res.to);
        render();
      }
    });
    const header = row(t('sendTitle'), hasVm ? t('sendDescRendered') : t('sendDesc'), send);
    header.title = `Sends from ${from}`;
    const desc = header.querySelector('.mjml-export-desc') as HTMLElement;
    section.append(header, field, recent);
    render();
    return section;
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

      let rawHtml = '';
      try {
        rawHtml = (editor.Commands.run(cmdGetMjmlToHtml) ?? {}).html ?? '';
      } catch {
        // empty editor
      }
      const hasVm = hasTemplates(editor, rawHtml, headText(editor, 'mj-title'));
      let cachedData: Record<string, any> | undefined;
      if (hasVm) loadRenderData(editor, rawHtml).then((d) => (cachedData = d));

      let withScript = true;
      const getHtml = (): string | Promise<string> => {
        if (withScript || !hasVm) return exportHtml(editor);
        if (cachedData) {
          const cur = (editor.Commands.run(cmdGetMjmlToHtml) ?? {}).html ?? '';
          return toCidImages(renderWithData(editor, cur, cachedData)).html;
        }
        return exportHtmlRendered(editor);
      };

      const htmlRow = row(
        t('htmlTitle'),
        t('htmlDesc'),
        button(t('copy'), 'copy', true, (btn) => {
          const label = btn.lastChild as HTMLElement;
          const show = (text: string) => {
            label.textContent = text;
            setTimeout(() => (label.textContent = t('copy')), 1500);
          };
          // Say "Copied" only once the clipboard took it; render synchronously when data is cached to keep user activation.
          Promise.resolve()
            .then(() => getHtml())
            .then((html) => navigator.clipboard.writeText(html))
            .then(() => show(t('copied')), () => show("Couldn't copy"));
        }),
        button(t('download'), 'export', false, download(cmdDownloadHtml, () => (withScript ? undefined : { withScript: false, data: cachedData }))),
      );

      let htmlBlock: HTMLElement = htmlRow;
      if (hasVm) {
        const group = document.createElement('div');
        group.className = 'mjml-export-group';
        const seg = document.createElement('div');
        seg.className = 'mjml-export-seg';
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', 'HTML script mode');
        const htmlDesc = htmlRow.querySelector('.mjml-export-desc') as HTMLElement;
        const makeSegBtn = (label: string, value: boolean) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          b.dataset.vmMode = value ? 'with' : 'without';
          const sync = () => {
            const on = withScript === value;
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', String(on));
          };
          b.addEventListener('click', () => {
            withScript = value;
            htmlDesc.textContent = withScript ? t('htmlDesc') : t('htmlDescRendered');
            Array.from(seg.children).forEach((c) => (c as any)._sync?.());
          });
          (b as any)._sync = sync;
          sync();
          return b;
        };
        seg.append(makeSegBtn(t('htmlWithScript'), true), makeSegBtn(t('htmlWithoutScript'), false));
        group.append(htmlRow, seg);
        htmlBlock = group;
      }

      const emlDesc = () => emlRow.querySelector('.mjml-export-desc') as HTMLElement;
      const emlRow = row(
        t('emlTitle'),
        hasVm ? t('emlDescRendered') : t('emlDesc'),
        outlookButton(t('outlookNew'), 'Outlook (new)', emlDesc),
        outlookButton(t('outlookClassic'), 'Outlook (classic)', emlDesc),
        button(t('download'), 'export', false, download(cmdExportEml)),
      );
      wrap.append(
        htmlBlock,
        emlRow,
        row(t('mjmlTitle'), t('mjmlDesc'), button(t('download'), 'export', false, download(cmdDownloadMjml))),
      );
      sendStatus().then(({ enabled, from }) => {
        // Only if this dialog is still the one showing.
        enabled && editor.Modal.isOpen() && editor.Modal.getContentEl()?.contains(wrap) && wrap.appendChild(sendSection(from, hasVm));
      });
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
