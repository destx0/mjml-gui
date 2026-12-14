import type { Plugin } from 'grapesjs';
import loadBlocks, { addDeferredBlocks } from './blocks';
import loadCodeDock from './codeEditor/toggleCodeDock';
import loadCommands from './commands';
import loadCompat from './compat';
import loadComponents from './components';
import mjml2html from './components/parser';
import en from './locale/en';
import loadCanvasResize from './canvasResize';
import mountCanvasHead from './canvasHead';
import loadWebFonts, { setProjectFonts } from './webFonts';
import { onLibraryContext } from './library/context';
import loadPanels from './panels';
import loadPanelsResize from './panelsResize';
import loadResponsive from './responsive';
import loadStyle from './style';
import loadShell from './ui/shell';
import mountTooltips from './ui/tooltip';
import { applyTheme, readThemeMode } from './ui/theme';
import { expandSelfClosing } from './mjmlScan';
import { getTemplateLanguage, setTemplateLanguage } from './templating';
import { MARKER_CANVAS_CSS } from './templating/component';
import loadTemplateBlocks from './templating/blocks';
import mountTemplateHighlights, { HIGHLIGHT_CANVAS_CSS } from './templating/highlight';
import mountDataPreview from './templating/preview';
import loadTokenPicker from './templating/tokens';
import loadRichText from './richText';
import { nestMarkers, protectTemplates } from './templating/transform';
import { LOGIC_CANVAS_CSS } from './templating/logicBlocks';
import loadClientPreview from './clientPreview';
import { syncDarkPreview } from './darkMode';
import { PluginOptions } from './types';
import loadMahEditor from './mah/editor';
import loadPlaceholderSync from './placeholderSync';

export * from './types';
export type { WebFont, WebFontFace } from './webFonts';

export type RequiredPluginOptions = Required<PluginOptions>;

const plugin: Plugin<PluginOptions> = (editor, opt = {}) => {
  const opts: RequiredPluginOptions = {
    blocks: [
      'mj-1-column',
      'mj-2-columns',
      'mj-3-columns',
      'mah-row',
      'mj-group',
      'mj-text',
      'mj-button',
      'mj-image',
      'mj-table',
      'mj-icon-card',
      'mj-icon-card-right',
      'mj-icon-card-top',
      'mj-divider',
      'mj-social-group',
      'mj-social-element',
      'mj-spacer',
      'mah-dot',
      'mah-badge',
      'mah-box',
      'mj-navbar',
      'mj-navbar-link',
      'mj-accordion',
      'mj-carousel',
      'mj-hero',
      'mj-wrapper',
      'mj-raw',
    ],
    block: () => ({}),
    customComponents: [],
    importPlaceholder: '',
    imagePlaceholderSrc: '',
    mjmlParser: mjml2html,
    overwriteExport: true,
    preMjml: '',
    postMjml: '',
    resetBlocks: true,
    resetStyleManager: true,
    resetDevices: true,
    hideSelector: true,
    useXmlParser: false,
    useCustomTheme: true,
    columnsPadding: '10px 0',
    i18n: {},
    fonts: {},
    webFonts: [],
    codeDock: {},
    eml: {},
    canvasResize: {},
    responsive: {},
    theme: 'dark',
    templateLanguage: 'velocity',
    // Export 'mjml', 'html' or both (leave empty) TODO
    // exportOnly: '',
    ...opt,
  };
  // NB: no default `width` — createCodeDock falls back to the persisted
  // (resized) width, then 480. An explicit opt.codeDock.width always wins.
  opts.codeDock = { startOpen: false, side: 'left', ...(opt.codeDock || {}) };
  opts.responsive = { startTier: 'base', ...(opt.responsive || {}) };

  const config = editor.getConfig();

  // I need to prevent forced class creation as classes aren't working
  // at the moment
  // @ts-ignore
  config.forceClass = false;

  // Don't need to create css rules with media
  // @ts-ignore
  config.devicePreviewMode = true;

  // Doesn't work without inline styling
  // @ts-ignore
  config.avoidInlineStyle = false;

  // Hide default selector manager
  if (opts.hideSelector) {
    const smConfig = editor.SelectorManager.getConfig();
    // @ts-ignore
    smConfig.custom = true;
  }

  // Use XML Parser
  if (opts.useXmlParser) {
    editor.Parser.getConfig().optionsHtml!.htmlType = 'text/xml';
  }

  // The HTML parser reads `<mj-x/>` as an open tag (swallowing its next
  // siblings): spell self-closing MJML tags out before parsing.
  const parser = editor.Parser as any;
  const parseHtml = parser.parseHtml.bind(parser);
  // Template code (Velocity…) between elements becomes marker elements, so
  // the parser keeps it exactly (see templating/transform.ts).
  setTemplateLanguage(opts.templateLanguage, editor);
  parser.parseHtml = (input: any, options?: any) =>
    parseHtml(
      typeof input === 'string' ? nestMarkers(protectTemplates(expandSelfClosing(input), getTemplateLanguage(editor)), getTemplateLanguage(editor)) : input,
      options,
    );
  if (opts.templateLanguage) {
    // @ts-ignore
    config.canvasCss = `${config.canvasCss || ''}${MARKER_CANVAS_CSS}${LOGIC_CANVAS_CSS}${HIGHLIGHT_CANVAS_CSS}`;
  }

  // Figma-like light/dark theme (tokens on <html>, see ui/theme.ts).
  if (opts.useCustomTheme && typeof window !== 'undefined') {
    applyTheme(readThemeMode(opts.theme || 'dark'));
  }

  // @ts-ignore Load i18n files
  editor.I18n.addMessages({
    en,
    ...opts.i18n,
  });

  // Fonts before the panels: font pickers list them. The open project adds its own.
  loadWebFonts(editor, opts.webFonts);
  onLibraryContext((ctx) => setProjectFonts(editor, ctx.webFonts || []), editor);

  // Responsive first: components read its controller.
  [
    loadResponsive,
    loadBlocks,
    loadComponents,
    loadCommands,
    loadCompat,
    loadCodeDock,
    loadPanels,
    loadPanelsResize,
    loadCanvasResize,
    loadStyle,
    loadShell,
  ].forEach((module) => module(editor, opts));
  // .mah files next to MJML (after the commands it wraps).
  loadMahEditor(editor);
  loadPlaceholderSync(editor);
  loadTemplateBlocks(editor);
  // Email client previews: Outlook, Gmail, Apple Mail… (viewport dock, full screen).
  loadClientPreview(editor);
  editor.on('canvas:frame:load frame:load', () => syncDarkPreview(editor));
  addDeferredBlocks(editor);
  mountTemplateHighlights(editor);
  mountCanvasHead(editor, { fonts: opts.fonts });
  // Esc closes the editor's modals (Import, Export…) like every other dialog.
  if (typeof document !== 'undefined') {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !editor.Modal?.isOpen?.()) return;
      e.stopPropagation();
      editor.Modal.close();
    };
    editor.on('modal:open', () => document.addEventListener('keydown', onKey, true));
    editor.on('modal:close', () => document.removeEventListener('keydown', onKey, true));
  }
  mountDataPreview(editor);
  typeof document !== 'undefined' && mountTooltips();
  loadRichText(editor);
  loadTokenPicker(editor);
};

export default plugin;
