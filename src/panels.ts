import type { Editor } from 'grapesjs';
import { RequiredPluginOptions } from '.';
import { cmdImportMjml } from './commands';
import { cmdExportMenu } from './commands/exportMenu';
import { cmdSendPanel } from './sendPanel';
import { sendStatus } from './sendTest';
import { cmdCodeDock } from './codeEditor/toggleCodeDock';
import { cmdCompatGuide } from './compat/monaco';
import { mountDeviceBar } from './deviceBar';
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
  menu.style.top = `${(rect?.bottom ?? 48) + 6}px`;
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

function openMoreMenu(editor: Editor, anchor?: HTMLElement) {
  const dark = currentTheme() === 'dark';
  const vmShown = !isVmHidden(editor);
  popoverMenu(anchor, [
    { label: 'Element outlines', icon: 'outline', checked: editor.Commands.isActive('sw-visibility'), run: () => (editor.Commands.isActive('sw-visibility') ? editor.stopCommand('sw-visibility') : editor.runCommand('sw-visibility')) },
    { label: 'Spacing guides', icon: 'sides', checked: isSpacingGuidesOn(), run: () => setSpacingGuides(editor, !isSpacingGuidesOn()) },
    ...(getTemplateLanguage(editor) ? [{ label: 'VM script in viewport', icon: 'code' as const, checked: vmShown, run: () => setVmHidden(editor, vmShown) }] : []),
    { label: 'Fullscreen', icon: 'fullscreen', run: () => (editor.Commands.isActive('core:fullscreen') ? editor.stopCommand('core:fullscreen') : editor.runCommand('core:fullscreen')) },
    { label: dark ? 'Light theme' : 'Dark theme', icon: dark ? 'sun' : 'moon', run: () => applyTheme(dark ? 'light' : 'dark', true) },
    'sep',
    { label: 'Compatibility…', icon: 'mail', run: () => editor.runCommand(cmdCompatGuide) },
    { label: editor.I18n.t('grapesjs-mjml.panels.buttons.import') as string, icon: 'import', run: () => editor.runCommand(cmdImportMjml) },
  ]);
}

const modKey = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '') ? '⌘' : 'Ctrl';

const addClass = (btn: any, cls: string) => {
  const current = String(btn?.get?.('className') || '');
  if (!current.split(/\s+/).includes(cls)) btn?.set?.('className', `${current} ${cls}`.trim());
};

/** Core buttons re-skinned with the plugin's icon set: [panel, button, icon]. */
const CORE_BUTTON_ICONS: [string, string, UiIconName][] = [['options', 'preview', 'eye']];

/** Top bar polish: one button shape, hover and active state everywhere. */
const PANEL_CSS = `
.gjs-editor-cont .gjs-pn-panel.gjs-pn-commands, .gjs-editor-cont .gjs-pn-panel.gjs-pn-options { display: flex; align-items: center; }
.gjs-pn-options { padding: 0 8px; }
.gjs-pn-options .gjs-pn-buttons, .gjs-pn-commands .gjs-pn-buttons { display: flex; align-items: center; gap: 2px; }
.gjs-pn-commands .gjs-pn-btn, .gjs-pn-options .gjs-pn-btn {
  position: relative; display: inline-flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; margin: 0; padding: 0; border-radius: 6px; color: var(--mj-fg);
  opacity: 1; transition: background 0.12s, color 0.12s;
}
.gjs-pn-btn > svg { display: block; width: 18px; height: 18px; }
.gjs-pn-options .gjs-pn-btn.mjml-export-btn {
  width: auto; padding: 0 12px; margin-left: 10px; gap: 6px; background: var(--mj-accent); color: var(--mj-accent-fg);
  font: 600 11px/1 var(--mj-font);
}
.gjs-pn-options .gjs-pn-btn.mjml-export-btn:hover { background: var(--mj-accent-2); }
.gjs-pn-options .gjs-pn-btn.mjml-export-btn > svg { width: 15px; height: 15px; }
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
  // in the docked code view (MJML + HTML tabs) and the Export menu.
  // The underlying `export-template` command is untouched.
  Panels.removeButton('options', 'export-template');

  // Docked code view toggle, far left of the top bar.
  Panels.addButton('commands', {
    id: cmdCodeDock,
    command: cmdCodeDock,
    togglable: true,
    // Follow run/stop from anywhere (✕ in the dock, startOpen, API).
    listen: true,
    attributes: { title: `${t('codeDock')} (${modKey}+\`)` },
    label: uiIcon('code'),
  } as any);
  // Drop core's empty placeholder button so the toggle sits alone at far left.
  try {
    const cmdBtns = Panels.getPanel('commands')?.get('buttons');
    cmdBtns?.remove?.(cmdBtns.filter((btn: any) => !btn.get('id')), { silent: true });
  } catch {
    // Placeholder stays — harmless, just an empty 30px slot.
  }

  // Panel polish (button shape, hover/active state, devices panel offset past
  // the code toggle — without it the panel stacks at x:0 and covers it).
  if (!document.head.querySelector('style[data-mjml-panels]')) {
    const style = document.createElement('style');
    style.setAttribute('data-mjml-panels', '');
    style.textContent = PANEL_CSS;
    document.head.appendChild(style);
  }

  // Core buttons draw their icon through an `fa fa-*` class: drop it, or
  // both icons show.
  CORE_BUTTON_ICONS.forEach(([panel, id, name]) =>
    Panels.getButton(panel, id)?.set({ label: uiIcon(name), className: '' }),
  );

  // --- Right: [undo redo] | [outline preview fullscreen] | [import export]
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
  // tabs) are replaced by the shell's Layers/Insert and Design panels.
  try {
    const viewBtns: any = Panels.getPanel('views')?.get('buttons');
    viewBtns?.reset?.([]);
  } catch {
    // no views panel
  }

  // Rarely used view switches live in one "More" menu: outlines, fullscreen,
  // theme and import. The bar keeps what you use while editing.
  Panels.removeButton('options', 'sw-visibility');
  Panels.removeButton('options', 'fullscreen');
  const moreBtn: any = Panels.addButton('options', {
    id: 'mjml-more',
    className: 'mjml-sep',
    togglable: false,
    command: () => openMoreMenu(editor, moreBtn?.view?.el as HTMLElement | undefined),
    attributes: { title: 'View and import' },
    label: uiIcon('dots'),
  } as any);
  // Preview sits with More, after undo/redo; Export stays last.
  try {
    const exportBtn = Panels.getButton('options', cmdExportMenu);
    const preview = Panels.getButton('options', 'preview');
    if (optBtns?.remove && exportBtn) {
      [preview, moreBtn].forEach((b) => b && optBtns.remove(b, { silent: true }));
      preview && optBtns.add(preview, { at: optBtns.indexOf(exportBtn) });
      optBtns.add(moreBtn, { at: optBtns.indexOf(exportBtn) });
      preview && addClass(preview, 'mjml-sep');
      moreBtn.set('className', '');
    }
  } catch {
    // keep default order
  }
  // Send test sits before Export, once the server says it can send (the
  // hosted app; static hosts and tests have no /api/send).
  if (typeof navigator !== 'undefined' && !/jsdom/i.test(navigator.userAgent)) {
    sendStatus().then(({ enabled }) => {
      if (!enabled || Panels.getButton('options', cmdSendPanel)) return;
      const sendBtn: any = Panels.addButton('options', {
        id: cmdSendPanel,
        command: cmdSendPanel,
        togglable: false,
        attributes: { title: 'Send test' },
        label: uiIcon('mail'),
      } as any);
      // The bar is already drawn: move the new button's element, not its model.
      const exportEl = (Panels.getButton('options', cmdExportMenu) as any)?.view?.el as HTMLElement | undefined;
      const sendEl = sendBtn?.view?.el as HTMLElement | undefined;
      sendEl && exportEl?.parentNode?.insertBefore(sendEl, exportEl);
    });
  }
  // Element outlines start on, as with the old toggle button.
  editor.onReady(() => !editor.Commands.isActive('sw-visibility') && editor.runCommand('sw-visibility'));

  if (opts.resetDevices) {
    // The device bar (tier switch + width + breakpoints) replaces the core
    // devices select. The `set-device-*` commands stay for programmatic use.
    editor.getConfig().showDevices = false;
    Panels.addPanel({ id: 'devices-c' } as any);
    editor.onReady(() => mountDeviceBar(editor, opts));
  }
};
