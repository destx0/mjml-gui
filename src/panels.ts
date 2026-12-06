import type { Editor } from 'grapesjs';
import { RequiredPluginOptions } from '.';
import { cmdImportMjml } from './commands';
import { cmdExportMenu } from './commands/exportMenu';
import { cmdCodeDock } from './codeEditor/toggleCodeDock';
import { mountDeviceBar } from './deviceBar';
import { UiIconName, uiIcon } from './icons';
import { ensureUiStyles } from './ui/styles';
import { applyTheme, currentTheme } from './ui/theme';

export const VIEWS_TAB_KEY = 'mjml-views-tab';

const modKey = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '') ? '⌘' : 'Ctrl';

const addClass = (btn: any, cls: string) => {
  const current = String(btn?.get?.('className') || '');
  if (!current.split(/\s+/).includes(cls)) btn?.set?.('className', `${current} ${cls}`.trim());
};

/** Core buttons re-skinned with the plugin's icon set: [panel, button, icon]. */
const CORE_BUTTON_ICONS: [string, string, UiIconName][] = [
  ['options', 'sw-visibility', 'outline'],
  ['options', 'preview', 'eye'],
  ['options', 'fullscreen', 'fullscreen'],
];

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

  Panels.addButton('options', {
    id: cmdImportMjml,
    command: cmdImportMjml,
    className: 'mjml-sep',
    attributes: { title: t('import') },
    label: uiIcon('import'),
  });
  // One Export entry point: MJML source, compiled HTML or .eml file.
  Panels.addButton('options', {
    id: cmdExportMenu,
    command: cmdExportMenu,
    className: 'mjml-export-btn',
    attributes: { title: t('exportMenu') },
    label: `${uiIcon('export')}<span>Export</span>`,
  });
  // Separator before the first view-mode button that follows redo.
  const afterRedo = optBtns?.at?.((optBtns.indexOf?.(Panels.getButton('options', 'redo')) ?? -2) + 1);
  afterRedo && afterRedo.get('id') !== cmdImportMjml && addClass(afterRedo, 'mjml-sep');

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

  // Light / dark theme toggle.
  const themeBtn: any = Panels.addButton('options', {
    id: 'mjml-theme',
    command: () => {
      const next = currentTheme() === 'dark' ? 'light' : 'dark';
      applyTheme(next, true);
      themeBtn?.set?.('label', uiIcon(next === 'dark' ? 'sun' : 'moon'));
    },
    className: 'mjml-sep',
    togglable: false,
    attributes: { title: 'Light / dark theme' },
    label: uiIcon(currentTheme() === 'dark' ? 'sun' : 'moon'),
  } as any);
  // Sit right before Import, so Export stays the last (primary) button.
  try {
    const importBtn = Panels.getButton('options', cmdImportMjml);
    if (optBtns?.remove && importBtn && themeBtn) {
      optBtns.remove(themeBtn, { silent: true });
      optBtns.add(themeBtn, { at: optBtns.indexOf(importBtn) });
      importBtn.set('className', String(importBtn.get('className') || '').replace('mjml-sep', '').trim());
    }
  } catch {
    // keep default order
  }

  if (opts.resetDevices) {
    // The device bar (tier switch + width + breakpoints) replaces the core
    // devices select. The `set-device-*` commands stay for programmatic use.
    editor.getConfig().showDevices = false;
    Panels.addPanel({ id: 'devices-c' } as any);
    editor.onReady(() => mountDeviceBar(editor, opts));
  }
};
