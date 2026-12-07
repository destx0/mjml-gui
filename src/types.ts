import type { WebFont } from './webFonts';
import type { Editor } from 'grapesjs';
import type { MJMLParsingOptions } from 'mjml-core';
import { ComponentPluginOptions } from './components';
import { MjmlParser } from './components/parser';
import type { LibraryContext } from './library/context';
import type { Breakpoints, Tier } from './responsive/breakpoints';

export interface CommandOptionsMjmlToHtml extends MJMLParsingOptions {
  mjml?: string;
  /**
   * Override the library context used during compilation (e.g. a thumbnail
   * for another project or a historical commit). Pass `false` to skip all
   * library expansion.
   */
  library?: LibraryContext | false;
}

export type CodeDockOptions = {
  /**
   * Open the docked code view on editor ready.
   * @default false
   */
  startOpen?: boolean;

  /**
   * Dock width in pixels. Persisted per browser once resized.
   * @default 480
   */
  width?: number;

  /**
   * Which side the dock sits on.
   * @default 'left'
   */
  side?: 'left' | 'right';

  /**
   * Custom `vs` base URL for the Monaco CDN loader
   * (e.g. pinned version or self-hosted mirror).
   * @default loader default CDN
   */
  cdnUrl?: string;

  /**
   * Tag-pair colorizer in the MJML tab: same tag name always gets the
   * same color, so matching open/close pairs are easy to spot.
   * Toggleable via the "Colors" toolbar button.
   * @default true
   */
  tagColorizer?: boolean;
};

export type EmlOptions = {
  /**
   * `From:` header of the downloaded .eml file.
   * @default 'sender@example.com'
   */
  from?: string;

  /**
   * `To:` header of the downloaded .eml file.
   * @default 'recipient@example.com'
   */
  to?: string;

  /**
   * `Subject:` header of the downloaded .eml file.
   * @default 'Email'
   */
  subject?: string;

  /**
   * Download filename.
   * @default 'template.eml'
   */
  filename?: string;
};

export type ResponsiveOptions = {
  /**
   * Min-width (px) where the Tablet and Desktop overrides start.
   * Mobile is the base tier (inlined attributes). Editable from the
   * breakpoint settings in the Style Manager; saved per template.
   * @default { tablet: 480, desktop: 768 }
   */
  breakpoints?: Partial<Breakpoints>;

  /**
   * Tier (canvas device) selected on load, unless a custom canvas width
   * was restored. `false` keeps the editor's default device.
   * @default 'mobile'
   */
  startTier?: Tier | false;
};

export type PluginOptions = {
  /**
   * Which blocks to add.
   * @default (all)
   */
  blocks?: string[];

  /**
   * Add custom block options, based on block id.
   * @default (blockId) => ({})
   * @example (blockId) => (blockId === 'mj-hero' ? { attributes: {...} } : {})
   */
  block?: (blockId: string) => Record<string, any>;

  /**
  /**
   * Add custom MJML components
   *
   * @default []
   */
  customComponents?: ((editor: Editor, componentOptions: ComponentPluginOptions) => void)[];

  /**
   * Placeholder MJML template for the import modal
   * @default ''
   */
  importPlaceholder?: string;

  /**
   * Image placeholder source for mj-image block
   * @default ''
   */
  imagePlaceholderSrc?: string;

  /**
   * Custom MJML parser.
   * @default mjml-browser instance
   */
  mjmlParser?: MjmlParser;

  /**
   * Overwrite default export command
   * @default true
   */
  overwriteExport?: boolean;

  /**
   * String before the MJML in export code
   * @default ''
   */
  preMjml?: string;

  /**
   * String after the MJML in export code
   * @default ''
   */
  postMjml?: string;

  /**
   * Clean all previous blocks if true
   * @default true
   */
  resetBlocks?: boolean;

  /**
   * Reset the Style Manager and add new properties for MJML
   * @default true
   */
  resetStyleManager?: boolean;

  /**
   * Clean all previous devices and set a new one for mobile
   * @default true
   */
  resetDevices?: boolean;

  /**
   * Hide the default selector manager
   * @default true
   */
  hideSelector?: boolean;

  /**
   * Experimental: use XML parser instead of HTML.
   * This should allow importing void MJML elements (without closing tags) like <mj-image/>.
   * @default false
   * @experimental
   */
  useXmlParser?: boolean;

  /**
   * Column padding (this way it's easier to select columns)
   * @default '10px 0'
   */
  columnsPadding?: string;

  /**
   * I18n object containing languages, [more info](https://grapesjs.com/docs/modules/I18n.html#configuration).
   * @default {}
   */
  i18n?: Record<string, any>;

  /**
   * Custom fonts on exported HTML header, [more info](https://github.com/mjmlio/mjml#inside-nodejs).
   * @default {}
   * @example
   * {
   *   Montserrat: 'https://fonts.googleapis.com/css?family=Montserrat',
   *   'Open Sans': 'https://fonts.googleapis.com/css?family=Open+Sans'
   * }
   */
  fonts?: Record<string, any>;

  /**
   * Self-hosted web fonts: listed first in font pickers, loaded in the editor,
   * and embedded (as `data:` URLs, only the families and weights an email
   * uses) into exported HTML. See `src/webFonts.ts`.
   * @default []
   * @example
   * [{ family: 'Mulish', fallback: 'Arial, sans-serif', faces: [{ url: 'fonts/Mulish-400.woff2', weight: 400 }] }]
   */
  webFonts?: WebFont[];

  /**
   * Load custom preset theme.
   * @default true
   */
  useCustomTheme?: boolean;

  /**
   * Editor theme (Figma-like). The choice made with the top bar toggle is
   * remembered per browser and wins over this default.
   * @default 'dark'
   */
  theme?: 'light' | 'dark' | 'system';

  /**
   * Docked Monaco code view (MJML editable + HTML read-only).
   * @default { startOpen: false, side: 'left' }
   */
  codeDock?: CodeDockOptions;

  /**
   * Headers/filename used by the `mjml-export-eml` download command.
   * @default { from: 'sender@example.com', to: 'recipient@example.com', subject: 'Email', filename: 'template.eml' }
   */
  eml?: EmlOptions;

  /**
   * Resizable canvas viewport (drag grips + width input, persisted).
   * @default {}
   */
  canvasResize?: {
    min?: number;
    max?: number;
    storageKey?: string;
  };

  /**
   * Per-breakpoint styles: Mobile (base, inlined) + Tablet/Desktop
   * overrides exported as `min-width` media queries.
   * @default { breakpoints: { tablet: 480, desktop: 768 }, startTier: 'mobile' }
   */
  responsive?: ResponsiveOptions;

  /**
   * Template language used in the MJML (directives between elements become
   * canvas markers; template code is kept exactly on export). `false` turns
   * it off. Languages: 'velocity' (Velocity + Marketo tokens).
   * @default 'velocity'
   */
  templateLanguage?: string | false;
};
