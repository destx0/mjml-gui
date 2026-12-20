import type { WebFont } from './webFonts';
import type { Tier } from './responsive/breakpoints';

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
   * Tag-pair colorizer in the source tab: same tag name always gets the
   * same color, so matching open/close pairs are easy to spot.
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
   * Tier (canvas device) selected on load, unless a custom canvas width
   * was restored. `base` is the email's base tier; `false` keeps the
   * editor's default device.
   * @default 'base'
   */
  startTier?: Tier | 'base' | false;
};

export type PluginOptions = {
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
   * I18n object containing languages, [more info](https://grapesjs.com/docs/modules/I18n.html#configuration).
   * @default {}
   */
  i18n?: Record<string, any>;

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
  theme?: 'light' | 'dark' | 'system' | (string & Record<never, never>);

  /**
   * Docked Monaco code view (.mah editable + HTML read-only).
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
   * Responsive editing (desktop-first: Desktop is inlined, Tablet and
   * Mobile are media-query overrides; breakpoints come from the email).
   * @default { startTier: 'base' }
   */
  responsive?: ResponsiveOptions;

  /**
   * Template language used in emails (template code is kept exactly on
   * export). `false` turns
   * it off. Languages: 'velocity' (Velocity + Marketo tokens).
   * @default 'velocity'
   */
  templateLanguage?: string | false;
};

export type RequiredPluginOptions = Required<PluginOptions>;
