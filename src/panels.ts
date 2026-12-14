import type { Editor } from 'grapesjs';
import { RequiredPluginOptions } from '.';
import { cmdImportMjml } from './commands';
import { cmdExportMenu } from './commands/exportMenu';
import { cmdSendPanel } from './sendPanel';
import { sendStatus } from './sendTest';
import { cmdCompatGuide } from './compat/monaco';
import { mountDeviceBar } from './deviceBar';
import { Shell, evShellReady, getShell } from './ui/shell';
import { UiIconName, uiIcon } from './icons';
import { ensureUiStyles } from './ui/styles';
import { applyTheme, currentTheme } from './ui/theme';
import { isSpacingGuidesOn, setSpacingGuides } from './ui/canvasInspector';
import { getTemplateLanguage } from './templating';
import { isVmHidden, setVmHidden } from './templating/component';

/** A small popover menu under `anchor`; closes on outside click, Esc or pick. */
export type PopoverItem = { label: string; icon?: UiIconName; checked?: boolean; key?: string; mono?: boolean; run: () => void } | { heading: string } | 'sep';

export function popoverMenu(anchor: HTMLElement | undefined, items: PopoverItem[]) {
  document.querySelector('.mjml-menu')?.remove();
  const menu = document.createElement('div');
  menu.className = 'mjml-menu';
  menu.setAttribute('role', 'menu');
  items.forEach((item) => {
    if (item === 'sep') return menu.appendChild(document.createElement('hr'));
    if ('heading' in item) {
      const head = document.createElement('div');
      head.className = 'mjml-menu-heading';
      head.textContent = item.heading;
      return menu.appendChild(head);
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', item.checked === undefined ? 'menuitem' : 'menuitemcheckbox');
    item.checked !== undefined && b.setAttribute('aria-checked', String(item.checked));
    b.innerHTML = `${item.icon ? uiIcon(item.icon) : ''}<span></span>${item.checked ? `<span class="mjml-menu-check">${uiIcon('check')}</span>` : item.key ? `<span class="mjml-menu-key">${item.key}</span>` : ''}`;
    (b.querySelector('span') as HTMLElement).textContent = item.label;
    item.mono && b.classList.add('mjml-menu-mono');
    b.addEventListener('click', () => {
      close();
      item.run();
    });
    menu.appendChild(b);
  });
  document.body.appendChild(menu);
  const rect = anchor?.getBoundingClientRect();
  const w = menu.offsetWidth;
  menu.style.top = `${(rect?.bottom ?? 44) + 6}px`;
  menu.style.left = `${Math.max(8, Math.min((rect?.right ?? w) - w, innerWidth - w - 8))}px`;
  const onDown = (e: Event) => !menu.contains(e.target as Node) && !anchor?.contains(e.target as Node) && close();
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), close());
  function close() {
    menu.remove();
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
  }
  setTimeout(() => {
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
  });
  (menu.querySelector('button') as HTMLElement | null)?.focus();
  return close;
}

const moreMenuProviders = new WeakMap<Editor, Array<() => PopoverItem[]>>();

/** Register extra items (e.g. workspace VS Code links) appended to the More (⋯) menu. */
export function registerMoreMenuItems(editor: Editor, provider: () => PopoverItem[]) {
  const list = moreMenuProviders.get(editor) || [];
  list.push(provider);
  moreMenuProviders.set(editor, list);
}

function openMoreMenu(editor: Editor, anchor?: HTMLElement) {
  const dark = currentTheme() === 'dark';
  const vmShown = !isVmHidden(editor);
  const extras = (moreMenuProviders.get(editor) || []).flatMap((fn) => fn());
  popoverMenu(anchor, [
    { label: 'Element outlines', icon: 'outline', checked: editor.Commands.isActive('sw-visibility'), run: () => (editor.Commands.isActive('sw-visibility') ? editor.stopCommand('sw-visibility') : editor.runCommand('sw-visibility')) },
    { label: 'Spacing guides', icon: 'sides', checked: isSpacingGuidesOn(), run: () => setSpacingGuides(editor, !isSpacingGuidesOn()) },
    ...(getTemplateLanguage(editor) ? [{ label: 'VM script in viewport', icon: 'code' as const, checked: vmShown, run: () => setVmHidden(editor, vmShown) }] : []),
    { label: 'Fullscreen', icon: 'fullscreen', run: () => (editor.Commands.isActive('core:fullscreen') ? editor.stopCommand('core:fullscreen') : editor.runCommand('core:fullscreen')) },
    { label: dark ? 'Light theme' : 'Dark theme', icon: dark ? 'sun' : 'moon', run: () => applyTheme(dark ? 'light' : 'dark', true) },
    ...extras,
    'sep',
    { label: 'Compatibility…', icon: 'mail', run: () => editor.runCommand(cmdCompatGuide) },
    { label: editor.I18n.t('grapesjs-mjml.panels.buttons.import') as string, icon: 'import', run: () => editor.runCommand(cmdImportMjml) },
  ]);
}

const addClass = (btn: any, cls: string) => {
  const current = String(btn?.get?.('className') || '');
  if (!current.split(/\s+/).includes(cls)) btn?.set?.('className', `${current} ${cls}`.trim());
};

/** Core buttons re-skinned with the plugin's icon set: [panel, button, icon]. */
const CORE_BUTTON_ICONS: [string, string, UiIconName][] = [['options', 'preview', 'eye']];

/** Top bar polish: quiet 44px document bar, consistent button shape and states. */
const PANEL_CSS = `
.gjs-editor-cont .gjs-pn-panel.gjs-pn-commands, .gjs-editor-cont .gjs-pn-panel.gjs-pn-options { display: flex; align-items: center; }
.gjs-pn-options { padding: 0 10px; }
.gjs-pn-options .gjs-pn-buttons, .gjs-pn-commands .gjs-pn-buttons { display: flex; align-items: center; gap: 3px; }
.gjs-pn-commands .gjs-pn-btn, .gjs-pn-options .gjs-pn-btn {
  position: relative; display: inline-flex; align-items: center; justify-content: center;
  width: 30px; height: 30px; margin: 0; padding: 0; border-radius: 6px; color: var(--mj-fg-2);
  opacity: 1; transition: background 0.12s, color 0.12s;
}
.gjs-pn-commands .gjs-pn-btn:hover, .gjs-pn-options .gjs-pn-btn:hover { color: var(--mj-fg); }
.gjs-pn-btn > svg { display: block; width: 16px; height: 16px; }
.gjs-pn-options .gjs-pn-btn.mjml-export-btn {
  width: auto; height: 28px; padding: 0 11px; margin-left: 4px; gap: 5px; background: var(--mj-accent); color: var(--mj-accent-fg);
  font: 600 11px/1 var(--mj-font);
}
.gjs-pn-options .gjs-pn-btn.mjml-export-btn:hover { background: var(--mj-accent-2); color: var(--mj-accent-fg); }
.gjs-pn-options .gjs-pn-btn.mjml-export-btn > svg { width: 14px; height: 14px; }
.gjs-pn-commands .mjml-brand { display: inline-flex; align-items: center; gap: 8px; margin-left: 6px; font: 600 12px/1 var(--mj-font); color: var(--mj-fg); white-space: nowrap; }
.gjs-pn-commands .mjml-brand small { font-weight: 400; color: var(--mj-fg-3); }
.mjml-menu {
  position: fixed; z-index: 1000; min-width: 210px; padding: 4px; border-radius: 8px;
  background: var(--mj-bg, #232429); color: var(--mj-fg, #ddd); font: 12px/16px var(--mj-font, sans-serif);
  box-shadow: 0 0 0 1px var(--mj-line-2, rgba(255,255,255,.1)), 0 12px 32px rgba(0,0,0,.35);
}
.mjml-menu button {
  display: flex; align-items: center; gap: 8px; width: 100%; height: 30px; padding: 0 8px; border: 0; border-radius: 5px;
  background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.mjml-menu button:hover, .mjml-menu button:focus-visible { background: var(--mj-hover); outline: none; }
.mjml-menu button svg { width: 15px; height: 15px; flex: none; color: var(--mj-fg-2); }
.mjml-menu .mjml-menu-check { margin-left: auto; color: var(--mj-accent); }
.mjml-menu .mjml-menu-key { margin-left: auto; color: var(--mj-fg-3); font-size: 11px; }
.mjml-menu { max-height: min(420px, 70vh); overflow: auto; }
.mjml-menu-heading { padding: 8px 8px 4px; color: var(--mj-fg-3); font-size: 10.5px; font-weight: 600; letter-spacing: .02em; }
.mjml-menu button.mjml-menu-mono > span:first-of-type { font-family: var(--mj-mono, monospace); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mjml-menu hr { border: 0; border-top: 1px solid var(--mj-line, rgba(255,255,255,.08)); margin: 4px 2px; }
@media (max-width: 1100px) { .gjs-pn-commands .mjml-brand { display: none; } }
`;

export default (editor: Editor, opts: RequiredPluginOptions) => {
  const { Panels } = editor;
  ensureUiStyles();

  const t = (label: string) => editor.I18n.t(`grapesjs-mjml.panels.buttons.${label}`);

  // Remove core's Export (View code) button — code export now lives
  // in the left panel's Code tab (MJML + HTML) and the Export menu.
  // The underlying `export-template` command is untouched.
  Panels.removeButton('options', 'export-template');

  // Drop core's empty placeholder button from the left commands panel.
  // Code view is accessed from the left panel's Code tab (and ⌘/Ctrl+`).
  try {
    const cmdBtns = Panels.getPanel('commands')?.get('buttons');
    cmdBtns?.remove?.(cmdBtns.filter((btn: any) => !btn.get('id')), { silent: true });
  } catch {
    // Ignore if commands panel has no buttons collection.
  }

  if (!document.head.querySelector('style[data-mjml-panels]')) {
    const style = document.createElement('style');
    style.setAttribute('data-mjml-panels', '');
    style.textContent = PANEL_CSS;
    document.head.appendChild(style);
  }

  // Core buttons draw their icon through an `fa fa-*` class: drop it, or
  // both icons show.
  CORE_BUTTON_ICONS.forEach(([panel, id, name]) =>
    Panels.getButton(panel, id)?.set({ label: uiIcon(name), className: id === 'preview' ? 'mjml-preview-btn' : '' }),
  );

  // --- Right: [undo redo] | [save*] [preview] [send*] [Export] [⋯] ---
  const optBtns: any = Panels.getPanel('options')?.get('buttons');
  const undoRedo = [
    { id: 'undo', command: 'core:undo', togglable: false, attributes: { title: t('undo') }, label: uiIcon('undo') },
    { id: 'redo', command: 'core:redo', togglable: false, attributes: { title: t('redo') }, label: uiIcon('redo') },
  ];
  if (optBtns?.add) optBtns.add(undoRedo, { at: 0 });
  else undoRedo.forEach((b) => Panels.addButton('options', b));

  // One Export entry point: MJML source, compiled HTML or .eml file.
  Panels.addButton('options', {
    id: cmdExportMenu,
    command: cmdExportMenu,
    className: 'mjml-export-btn',
    attributes: { title: t('exportMenu') },
    label: `${uiIcon('export')}<span>Export</span>`,
  });
  // Undo/redo reflect whether there is anything to undo/redo.
  const syncUndo = () => {
    const um: any = editor.UndoManager;
    Panels.getButton('options', 'undo')?.set('disable', !um?.hasUndo?.());
    Panels.getButton('options', 'redo')?.set('disable', !um?.hasRedo?.());
  };
  editor.on('update undo redo load', syncUndo);
  syncUndo();

  // The old right-hand views (Style Manager / Settings / Layers / Blocks
  // tabs) are replaced by the shell's Layers/Code and Design/Elements panels.
  try {
    const viewBtns: any = Panels.getPanel('views')?.get('buttons');
    viewBtns?.reset?.([]);
  } catch {
    // no views panel
  }

  // Rarely used view switches live in one "More" menu at the far right edge:
  // outlines, spacing guides, fullscreen, theme, VS Code and import.
  Panels.removeButton('options', 'sw-visibility');
  Panels.removeButton('options', 'fullscreen');
  const optionsPanelEl = () => (Panels.getPanel('options') as any)?.view?.el as HTMLElement | undefined;
  const moreBtn: any = Panels.addButton('options', {
    id: 'mjml-more',
    className: 'mjml-more-btn',
    togglable: false,
    command: () => openMoreMenu(editor, (optionsPanelEl()?.querySelector('.mjml-more-btn') as HTMLElement | null) ?? undefined),
    attributes: { title: 'View, VS Code and import' },
    label: uiIcon('dots'),
  } as any);
  // Final order: [undo, redo] | [preview, (send), Export, more].
  try {
    const exportBtn = Panels.getButton('options', cmdExportMenu);
    const preview = Panels.getButton('options', 'preview');
    if (optBtns?.remove && exportBtn) {
      [preview, moreBtn].forEach((b) => b && optBtns.remove(b, { silent: true }));
      preview && optBtns.add(preview, { at: optBtns.indexOf(exportBtn) });
      optBtns.add(moreBtn, { at: optBtns.length });
      preview && addClass(preview, 'mjml-sep');
      moreBtn.set('className', 'mjml-more-btn');
    }
  } catch {
    // keep default order
  }
  // Send test sits before Export, once the server says it can send (the
  // hosted app; static hosts and tests have no /api/send).
  if (typeof navigator !== 'undefined' && !/jsdom/i.test(navigator.userAgent)) {
    sendStatus().then(({ enabled }) => {
      if (!enabled || Panels.getButton('options', cmdSendPanel)) return;
      Panels.addButton('options', {
        id: cmdSendPanel,
        command: cmdSendPanel,
        className: 'mjml-send-btn',
        togglable: false,
        attributes: { title: 'Send test' },
        label: uiIcon('send'),
      } as any);
      // The bar is already drawn: move the new button before Export in the DOM.
      const panelEl = optionsPanelEl();
      const exportEl = panelEl?.querySelector('.mjml-export-btn') as HTMLElement | null;
      const sendEl = panelEl?.querySelector('.mjml-send-btn') as HTMLElement | null;
      sendEl && exportEl?.parentNode?.insertBefore(sendEl, exportEl);
    });
  }
  // Element outlines start on, as with the old toggle button.
  editor.onReady(() => !editor.Commands.isActive('sw-visibility') && editor.runCommand('sw-visibility'));

  if (opts.resetDevices) {
    // The viewport controls (in the status bar, or a floating canvas dock)
    // replace the core devices select. The `set-device-*` commands stay for
    // programmatic use.
    editor.getConfig().showDevices = false;
    const mount = (shell?: Shell) => mountDeviceBar(editor, opts, shell && { viewport: shell.status.canvas, lenses: shell.status.lenses });
    // The shell mounts on ready too, maybe after us: wait for its status bar.
    editor.onReady(() => {
      const shell = getShell(editor);
      if (shell) return void mount(shell);
      editor.once(evShellReady, mount);
      // No shell (it failed to mount): the floating dock.
      setTimeout(() => !getShell(editor) && (editor.off(evShellReady, mount), mount()));
    });
  }
};
