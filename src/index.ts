import type { Plugin } from 'grapesjs';
import loadCodeDock from './codeEditor/toggleCodeDock';
import loadCommands from './commands';
import loadCompat from './compat';
import en from './locale/en';
import loadCanvasResize from './canvasResize';
import loadWebFonts, { setProjectFonts } from './webFonts';
import { onLibraryContext } from './library/context';
import loadPanels from './panels';
import loadPanelsResize from './panelsResize';
import loadResponsive from './responsive';
import loadShell from './ui/shell';
import mountPopupKeys from './ui/popupKeys';
import mountTooltips from './ui/tooltip';
import { applyTheme, readThemeMode, watchSystemTheme } from './ui/theme';
import { applyLook, readLook } from './ui/looks';
import { applyIconPack, readIconPack } from './icons';
import { applyUiPrefs } from './ui/uiPrefs';
import { onPref, pref } from './settings/preferences';
import { setTemplateLanguage } from './templating';
import mountTemplateHighlights, { HIGHLIGHT_CANVAS_CSS } from './templating/highlight';
import mountDataPreview from './templating/preview';
import loadVariablePicker from './templating/tokens';
import loadInspectorTab from './mah/editor/inspect';
import loadClasses from './ui/classes';
import loadPartField from './ui/partField';
import loadRichText from './richText';
import loadClientPreview from './clientPreview';
import loadClientPreviewPage from './clientPreview/command';
import { syncDarkPreview } from './darkMode';
import { PluginOptions, RequiredPluginOptions } from './types';
import loadMahEditor from './mah/editor';
import loadPlaceholderSync from './placeholderSync';

export * from './types';
export type { WebFont, WebFontFace } from './webFonts';

/** The .mah email editor: canvas, Design panel, code view, export and previews. */
const plugin: Plugin<PluginOptions> = (editor, opt = {}) => {
  const opts: RequiredPluginOptions = {
    resetDevices: true,
    hideSelector: true,
    useCustomTheme: true,
    i18n: {},
    webFonts: [],
    codeDock: {},
    eml: {},
    canvasResize: {},
    responsive: {},
    theme: 'dark',
    templateLanguage: 'velocity',
    ...opt,
  };
  // NB: no default `width` — createCodeDock falls back to the persisted
  // (resized) width, then 480. An explicit opt.codeDock.width always wins.
  opts.codeDock = { startOpen: false, side: 'left', ...(opt.codeDock || {}) };
  opts.responsive = { startTier: 'base', ...(opt.responsive || {}) };

  const config = editor.getConfig();

  // No forced classes: .mah styles are attributes and inline styles.
  // @ts-ignore
  config.forceClass = false;
  // @ts-ignore
  config.devicePreviewMode = true;
  // @ts-ignore
  config.avoidInlineStyle = false;

  // Hide default selector manager
  if (opts.hideSelector) {
    const smConfig = editor.SelectorManager.getConfig();
    // @ts-ignore
    smConfig.custom = true;
  }

  setTemplateLanguage(opts.templateLanguage, editor);
  if (opts.templateLanguage) {
    // @ts-ignore
    config.canvasCss = `${config.canvasCss || ''}${HIGHLIGHT_CANVAS_CSS}`;
  }

  // Figma-like light/dark theme (tokens on <html>, see ui/theme.ts).
  if (opts.useCustomTheme && typeof window !== 'undefined') {
    applyTheme(readThemeMode(opts.theme || 'dark'));
    applyLook(readLook());
    applyIconPack(readIconPack());
    watchSystemTheme();
    applyUiPrefs();
  }

  // @ts-ignore Load i18n files
  editor.I18n.addMessages({
    en,
    ...opts.i18n,
  });

  // Fonts before the panels: font pickers list them. The open project adds its own.
  loadWebFonts(editor, opts.webFonts);
  onLibraryContext((ctx) => setProjectFonts(editor, ctx.webFonts || []), editor);

  // How far back undo goes (Settings; 0: the whole session).
  const limitUndo = () => editor.UndoManager.getInstance().setMaxLength(pref('undoSteps') || Infinity);
  limitUndo();
  editor.on('destroy', onPref(['undoSteps'], limitUndo));

  // Responsive first: the panels read its controller.
  [loadResponsive, loadCommands, loadCompat, loadCodeDock, loadPanels, loadPanelsResize, loadCanvasResize, loadShell].forEach((module) =>
    module(editor, opts),
  );
  // The .mah document model, canvas types and blocks (after the commands it wraps).
  loadMahEditor(editor);
  loadPlaceholderSync(editor);
  // Email client previews: Outlook, Gmail, Apple Mail… (viewport dock, full screen).
  loadClientPreview(editor);
  loadClientPreviewPage(editor);
  editor.on('canvas:frame:load frame:load', () => syncDarkPreview(editor));
  mountTemplateHighlights(editor);
  // Esc closes the editor's modals like every other dialog.
  if (typeof document !== 'undefined') {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !editor.Modal?.isOpen?.()) return;
      e.stopPropagation();
      editor.Modal.close();
    };
    let from: HTMLElement | null = null;
    editor.on('modal:open', () => {
      document.addEventListener('keydown', onKey, true);
      const box = (editor.Modal.getContentEl() as HTMLElement | undefined)?.closest<HTMLElement>('.gjs-mdl-dialog');
      if (!box) return;
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', String(editor.Modal.getTitle() || ''));
      box.tabIndex = -1;
      const x = box.querySelector<HTMLElement>('[data-close-modal]');
      if (x) {
        x.setAttribute('role', 'button');
        x.setAttribute('aria-label', 'Close');
        x.tabIndex = 0;
        x.onkeydown = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), x.click());
      }
      if (box.contains(document.activeElement)) return;
      from = document.activeElement as HTMLElement | null;
      // Shown a moment later.
      setTimeout(() => box.contains(document.activeElement) || box.focus({ preventScroll: true }));
    });
    editor.on('modal:close', () => {
      document.removeEventListener('keydown', onKey, true);
      const back = from;
      from = null;
      // Not when closing it led somewhere else.
      setTimeout(() => {
        const at = document.activeElement;
        if (back?.isConnected && (!at || at === document.body || at.closest('.gjs-mdl-container'))) back.focus({ preventScroll: true });
      });
    });
  }
  mountDataPreview(editor);
  typeof document !== 'undefined' && mountTooltips();
  mountPopupKeys();
  loadRichText(editor);
  loadVariablePicker(editor);
  loadInspectorTab(editor);
  loadClasses(editor);
  loadPartField(editor);
};

export default plugin;
