/**
 * The one place a control gets its look. A Look (looks.ts) only sets `--ds-*`
 * values; the rules below paint every control of the app from them, in the
 * editor, Studio, the pages and everything that floats.
 *
 *   Paint   background, frame, corners, shadow, font and focus: here.
 *   Layout  width, padding, grid: the component. It takes its height from
 *           `--ds-ctl`, `--ds-field-h` or `--ds-row`.
 *
 * A control says what it is by its class (the lists below), by shadcn's
 * `data-slot`, or by `data-ds`:
 *
 *   field    a field with parts (icon, unit, chips): on the wrapper
 *   seg      one of a few, side by side        row     a row to choose in a list
 *   option   a card to choose (Look, theme…)   label   the name of a section
 *   pop      a menu or popover                 dialog  a window
 *   clip     a scroller that would cut a focus outline
 *   bare     the only field of its window: it has the focus all the time
 *
 * Rules stay at (0,1,1), so a state or a single exception still wins. Focus is
 * an outline and nothing else: no Look's shadow can take it away. What is
 * chosen never gets a coloured edge on one side.
 */

/** Every token, with the values of Classic. */
export const DS_TOKENS = {
  /* sizes */
  '--ds-ctl': '28px',
  '--ds-ctl-sm': '24px',
  '--ds-ctl-lg': '32px',
  '--ds-field-h': 'var(--mj-control-h)',
  '--ds-row': 'var(--mj-row-h)',
  /* corners */
  '--ds-r-ctl': 'var(--mj-r-sm)',
  '--ds-r-in': 'var(--mj-r-xs)',
  '--ds-r-pop': 'var(--mj-r-md)',
  '--ds-r-dialog': 'var(--mj-r-lg)',
  '--ds-round': '9999px',
  '--ds-line-w': 'var(--mj-border-w)',
  /* button */
  '--ds-sheen': 'none',
  '--ds-btn': 'var(--mj-bg-2)',
  '--ds-btn-hover': 'var(--mj-bg-3)',
  '--ds-btn-shadow': 'inset 0 0 0 1px var(--mj-line-2)',
  '--ds-btn-press': 'var(--ds-btn-shadow)',
  '--ds-main': 'var(--mj-accent)',
  '--ds-main-hover': 'var(--mj-accent-2)',
  '--ds-main-shadow': 'none',
  /* field */
  '--ds-field': 'var(--mj-input)',
  '--ds-field-hover': 'var(--mj-input-hover)',
  '--ds-field-shadow': 'inset 0 0 0 1px var(--mj-line-2)',
  '--ds-hint': 'var(--mj-fg-2)',
  /* one of a few: the strip, and the chosen one in it */
  '--ds-seg': 'var(--mj-bg-2)',
  '--ds-seg-shadow': 'none',
  '--ds-seg-pad': '2px',
  '--ds-seg-gap': '2px',
  '--ds-seg-r': 'var(--ds-r-in)',
  '--ds-seg-rule': 'none',
  '--ds-seg-on': 'var(--mj-bg-3)',
  '--ds-seg-on-ink': 'var(--mj-fg)',
  '--ds-seg-on-shadow': 'var(--mj-elevation-sm)',
  /* rows */
  '--ds-row-hover': 'var(--mj-hover)',
  '--ds-row-on': 'var(--mj-active)',
  '--ds-row-on-ink': 'var(--mj-fg)',
  '--ds-row-on-shadow': 'none',
  /* rails of icons */
  '--ds-rail-on': 'var(--mj-active)',
  '--ds-rail-on-ink': 'var(--mj-accent)',
  '--ds-rail-on-shadow': 'none',
  /* what floats */
  '--ds-pop': 'var(--mj-bg)',
  '--ds-pop-shadow': 'var(--mj-elevation-lg)',
  '--ds-pop-filter': 'none',
  '--ds-tip': 'var(--mj-tip-bg)',
  '--ds-tip-shadow': '0 0 0 1px var(--mj-line-2), 0 4px 12px rgb(0 0 0 / 0.28)',
  /* switch */
  '--ds-sw': 'var(--mj-bg-3)',
  '--ds-sw-on': 'var(--mj-accent)',
  '--ds-sw-shadow': 'inset 0 0 0 1px var(--mj-line-2)',
  '--ds-sw-thumb': 'var(--mj-fg-2)',
  '--ds-sw-thumb-on': 'var(--mj-accent-fg)',
  /* headings, section labels */
  '--ds-h-font': 'var(--mj-font-heading)',
  '--ds-h-weight': '600',
  '--ds-h-track': '-0.015em',
  '--ds-label-size': '12px',
  '--ds-label-case': 'none',
  '--ds-label-track': '0em',
  '--ds-label-weight': '600',
  /* focus, motion */
  '--ds-focus': '2px solid var(--mj-accent)',
  '--ds-focus-off': '1px',
  '--ds-fast': '150ms',
  '--ds-mid': '180ms',
  '--ds-slow': '240ms',
} as const;

export type DsToken = keyof typeof DS_TOKENS;
type Values = Partial<Record<DsToken, string>>;
/** What a Look says differently, and what only its light or dark side does. */
export interface DsLook {
  all: Values;
  light?: Values;
}

const ink = (percent: number, on = 'transparent') => `color-mix(in srgb, var(--mj-fg) ${percent}%, ${on})`;
const line = (width = 1) => `inset 0 0 0 ${width}px var(--mj-line-2)`;

export const DS_LOOKS: Record<'glass' | 'tactile' | 'swiss' | 'terminal' | 'blender' | 'linear' | 'paper', DsLook> = {
  glass: {
    all: {
      '--ds-btn': ink(7),
      '--ds-btn-hover': ink(13),
      '--ds-btn-shadow': `var(--mj-glass-spec), ${line()}`,
      '--ds-main-shadow': 'var(--mj-glass-spec)',
      '--ds-field': ink(6),
      '--ds-field-hover': ink(9),
      '--ds-field-shadow': `var(--mj-glass-spec), ${line()}`,
      '--ds-seg': ink(5),
      '--ds-seg-shadow': 'inset 0 0 0 1px var(--mj-line)',
      '--ds-seg-on': ink(12),
      '--ds-seg-on-shadow': `var(--mj-glass-spec), ${line()}`,
      '--ds-pop': 'var(--mj-glass-bg)',
      '--ds-pop-filter': 'blur(14px) saturate(1.25)',
    },
    // White glass: ink on the ground of a page would take the words' contrast.
    light: { '--ds-btn': 'rgb(255 255 255 / 0.4)', '--ds-btn-hover': 'rgb(255 255 255 / 0.7)' },
  },
  tactile: {
    all: {
      '--ds-sheen': 'linear-gradient(180deg, color-mix(in srgb, #ffffff 5%, transparent), rgb(0 0 0 / 0.05))',
      '--ds-btn-hover': 'color-mix(in srgb, var(--mj-bg-3) 55%, var(--mj-bg-2))',
      '--ds-btn-shadow': 'var(--mj-tactile-raise)',
      '--ds-btn-press': 'var(--mj-tactile-press)',
      '--ds-main-shadow': 'var(--mj-tactile-raise)',
      '--ds-field': 'rgb(0 0 0 / 0.2)',
      '--ds-field-hover': 'rgb(0 0 0 / 0.2)',
      '--ds-field-shadow': 'var(--mj-tactile-well)',
      '--ds-seg': 'var(--ds-field)',
      '--ds-seg-shadow': 'var(--mj-tactile-well)',
      '--ds-seg-on': 'var(--mj-bg-2)',
      '--ds-seg-on-shadow': 'var(--mj-tactile-raise)',
      '--ds-sw-shadow': 'var(--mj-tactile-well)',
    },
    light: { '--ds-field': 'rgb(0 0 0 / 0.035)', '--ds-field-hover': 'rgb(0 0 0 / 0.035)' },
  },
  swiss: {
    all: {
      '--ds-round': '0px',
      '--ds-btn': 'transparent',
      '--ds-btn-hover': 'var(--mj-hover)',
      '--ds-btn-shadow': line(1.5),
      '--ds-field': 'var(--mj-bg)',
      '--ds-field-hover': 'var(--mj-bg)',
      '--ds-field-shadow': line(1.5),
      '--ds-seg': 'transparent',
      '--ds-seg-on': 'transparent',
      '--ds-seg-on-shadow': 'inset 0 -2px 0 var(--mj-accent)',
      '--ds-rail-on': 'transparent',
      '--ds-rail-on-shadow': 'inset 0 -2px 0 var(--mj-accent)',
      '--ds-tip-shadow': '0 0 0 1.5px var(--mj-line-2)',
      '--ds-sw-shadow': line(1.5),
      '--ds-h-weight': '700',
      '--ds-h-track': '-0.02em',
      '--ds-label-size': '11px',
      '--ds-label-case': 'uppercase',
      '--ds-label-track': '0.06em',
      '--ds-label-weight': '700',
    },
  },
  terminal: {
    all: {
      '--ds-ctl': '24px',
      '--ds-ctl-lg': '28px',
      '--ds-round': 'var(--mj-r-xs)',
      '--ds-btn': 'transparent',
      '--ds-btn-hover': 'var(--mj-hover)',
      '--ds-field': 'transparent',
      '--ds-field-hover': 'transparent',
      '--ds-seg': 'transparent',
      '--ds-seg-on': 'transparent',
      '--ds-seg-on-ink': 'var(--mj-accent)',
      '--ds-seg-on-shadow': 'inset 0 0 0 1px var(--mj-accent)',
      '--ds-row-on': 'color-mix(in srgb, var(--mj-accent) 10%, transparent)',
      '--ds-row-on-ink': 'color-mix(in srgb, var(--mj-accent) 78%, var(--mj-fg))',
      '--ds-tip-shadow': '0 0 0 1px var(--mj-line-2)',
    },
  },
  /* Blender 4: grey keys with a lit top edge and a dark hairline, values in dark wells, choices joined in one bar. */
  blender: {
    all: {
      '--ds-ctl': '24px',
      '--ds-ctl-lg': '28px',
      '--ds-round': '4px',
      '--ds-btn': ink(14, 'var(--mj-bg)'),
      '--ds-btn-hover': ink(20, 'var(--mj-bg)'),
      '--ds-btn-shadow': 'var(--mj-dcc-edge), inset 0 2px 0 rgb(255 255 255 / 0.09)',
      '--ds-btn-press': 'var(--mj-dcc-edge), inset 0 2px 3px rgb(0 0 0 / 0.35)',
      '--ds-main-shadow': 'var(--mj-dcc-edge), inset 0 2px 0 rgb(255 255 255 / 0.2)',
      '--ds-field': 'color-mix(in srgb, #000000 28%, var(--mj-bg))',
      '--ds-field-hover': 'color-mix(in srgb, #000000 18%, var(--mj-bg))',
      '--ds-field-shadow': 'var(--mj-dcc-edge), inset 0 2px 2px rgb(0 0 0 / 0.16)',
      '--ds-seg': 'var(--ds-btn)',
      '--ds-seg-shadow': 'var(--mj-dcc-edge)',
      '--ds-seg-pad': '0px',
      '--ds-seg-gap': '0px',
      '--ds-seg-r': 'var(--ds-r-ctl)',
      '--ds-seg-rule': '-1px 0 0 color-mix(in srgb, #000000 48%, var(--mj-bg))',
      '--ds-seg-on': 'var(--mj-accent)',
      '--ds-seg-on-ink': 'var(--mj-accent-fg)',
      '--ds-seg-on-shadow': 'var(--ds-main-shadow)',
      '--ds-row-hover': ink(6),
      '--ds-row-on': 'color-mix(in srgb, var(--mj-accent) 18%, transparent)',
      '--ds-rail-on': 'var(--mj-bg-2)',
      '--ds-rail-on-shadow': 'var(--mj-dcc-edge)',
      '--ds-pop': 'color-mix(in srgb, #000000 16%, var(--mj-bg))',
      '--ds-sw': 'var(--ds-field)',
      '--ds-sw-shadow': 'var(--ds-field-shadow)',
      '--ds-h-track': '-0.01em',
    },
    light: {
      '--ds-btn': 'color-mix(in srgb, #ffffff 55%, var(--mj-bg-2))',
      '--ds-btn-hover': 'color-mix(in srgb, #ffffff 90%, var(--mj-bg-2))',
      '--ds-btn-shadow': 'var(--mj-dcc-edge), inset 0 2px 0 rgb(255 255 255 / 0.8)',
      '--ds-btn-press': 'var(--mj-dcc-edge), inset 0 2px 3px rgb(0 0 0 / 0.16)',
      '--ds-field': 'color-mix(in srgb, #ffffff 40%, var(--mj-bg))',
      '--ds-field-hover': 'color-mix(in srgb, #ffffff 70%, var(--mj-bg))',
      '--ds-field-shadow': 'var(--mj-dcc-edge), inset 0 2px 2px rgb(0 0 0 / 0.08)',
      '--ds-seg-rule': '-1px 0 0 color-mix(in srgb, #000000 26%, var(--mj-bg))',
      // A light tint and a ring: a stronger one takes quiet and coloured words on it under 4.5:1.
      '--ds-row-on': 'color-mix(in srgb, var(--mj-accent) 7%, transparent)',
      '--ds-row-on-shadow': 'inset 0 0 0 1px color-mix(in srgb, var(--mj-accent) 45%, transparent)',
      '--ds-pop': 'var(--mj-bg)',
      '--ds-sw': 'var(--mj-bg-3)',
    },
  },
  /* Linear: hairlines you hardly see, steps of a few percent, nothing raised. */
  linear: {
    all: {
      '--ds-btn': ink(5),
      '--ds-btn-hover': ink(9),
      '--ds-btn-shadow': `inset 0 0 0 1px ${ink(8)}, 0 1px 1px rgb(0 0 0 / 0.06)`,
      '--ds-btn-press': `inset 0 0 0 1px ${ink(12)}`,
      '--ds-main-shadow': 'inset 0 1px 0 rgb(255 255 255 / 0.12)',
      '--ds-field': ink(3),
      '--ds-field-hover': ink(5),
      '--ds-field-shadow': `inset 0 0 0 1px ${ink(9)}`,
      '--ds-seg': ink(4),
      '--ds-seg-on': ink(10),
      '--ds-seg-on-shadow': `inset 0 0 0 1px ${ink(5)}, 0 1px 2px rgb(0 0 0 / 0.1)`,
      '--ds-row-hover': ink(4),
      '--ds-row-on': ink(8),
      '--ds-rail-on': ink(8),
      '--ds-rail-on-ink': 'var(--mj-fg)',
      '--ds-tip': 'var(--mj-bg-3)',
      '--ds-tip-shadow': '0 0 0 1px var(--mj-line-2), 0 6px 16px rgb(0 0 0 / 0.2)',
      '--ds-sw': ink(14),
      '--ds-sw-shadow': 'none',
      '--ds-label-weight': '500',
      '--ds-h-track': '-0.022em',
    },
    light: { '--ds-tip': 'var(--mj-tip-bg)', '--ds-btn': 'rgb(255 255 255 / 0.5)', '--ds-btn-hover': 'rgb(255 255 255 / 0.85)' },
  },
  /* Paper: slips of paper on paper, warm lines, headings from a book. */
  paper: {
    all: {
      '--ds-ctl': '30px',
      '--ds-ctl-sm': '26px',
      '--ds-ctl-lg': '34px',
      '--ds-btn': ink(7, 'var(--mj-bg)'),
      '--ds-btn-hover': ink(12, 'var(--mj-bg)'),
      '--ds-btn-shadow': `${line()}, 0 1px 2px rgb(40 26 12 / 0.16)`,
      '--ds-btn-press': line(),
      '--ds-main-shadow': '0 1px 2px rgb(40 26 12 / 0.24)',
      '--ds-field': 'color-mix(in srgb, #000000 12%, var(--mj-bg))',
      '--ds-field-hover': 'color-mix(in srgb, #000000 6%, var(--mj-bg))',
      '--ds-field-shadow': line(),
      '--ds-seg': 'var(--mj-bg-2)',
      '--ds-seg-on': ink(16, 'var(--mj-bg)'),
      '--ds-seg-on-shadow': '0 1px 3px rgb(40 26 12 / 0.26)',
      '--ds-row-on': 'color-mix(in srgb, var(--mj-accent) 13%, transparent)',
      '--ds-rail-on': 'color-mix(in srgb, var(--mj-accent) 13%, transparent)',
      '--ds-h-track': '-0.008em',
    },
    light: {
      '--ds-btn': 'color-mix(in srgb, #ffffff 60%, var(--mj-bg))',
      '--ds-btn-hover': '#ffffff',
      '--ds-btn-shadow': `${line()}, 0 1px 2px rgb(70 46 20 / 0.1)`,
      '--ds-field': 'color-mix(in srgb, #ffffff 45%, var(--mj-bg))',
      '--ds-field-hover': 'color-mix(in srgb, #ffffff 80%, var(--mj-bg))',
      '--ds-seg-on': 'color-mix(in srgb, #ffffff 75%, var(--mj-bg))',
      '--ds-seg-on-shadow': '0 1px 3px rgb(70 46 20 / 0.18)',
    },
  },
};

/** What each token is in a Look, light or dark. */
export function dsTokens(look: string, mode: 'light' | 'dark' = 'dark'): Record<DsToken, string> {
  const own = (DS_LOOKS as Record<string, DsLook | undefined>)[look];
  return { ...DS_TOKENS, ...own?.all, ...(mode === 'light' ? own?.light : {}) };
}

const block = (selector: string, values: Values) => `${selector} {\n${Object.entries(values).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}\n`;

/**
 * `[data-look-preview="<id>"]` has a Look's tokens to itself, whatever the app
 * wears: the little pictures of the Looks are drawn from what they stand for.
 */
const TOKENS_CSS = [
  block('html[data-mjml-theme], [data-look-preview]', DS_TOKENS),
  ...Object.entries(DS_LOOKS).flatMap(([id, { all, light }]) => [
    block(`html[data-mjml-theme][data-mah-look="${id}"], [data-look-preview="${id}"]`, all),
    ...(light ? [block(`html[data-mjml-theme="light"][data-mah-look="${id}"], html[data-mjml-theme="light"] [data-look-preview="${id}"]`, light)] : []),
  ]),
].join('');

/* ---------- who is what ---------- */

/** Buttons with a ground of their own. */
const BTN =
  '.mjws-btn, .mjtp-btn, .mjtp-suggest-btn, .mjf-btn, .mjcp-btn-text, .mhw-btn-subtle, .mhw-btn-primary, .mhw-search-batch, .mhw-search-replall, .mahrt-tog, .mahrt-clear, .mahrt-foot button, .mjml-dock-apply, .mjml-dock-banner-btn, .mjml-dock-banner--warn button, .gjs-btn-prim, .mjml-export-btn:not(.gjs-pn-btn), [data-slot="button"][data-variant="default"], [data-slot="button"][data-variant="secondary"], [data-slot="button"][data-variant="outline"], [data-slot="select-trigger"]';
/** The main one of its window or page. */
const MAIN =
  '.mjws-btn-primary, .mjtp-btn-primary, .mhw-btn-primary, .mjml-dock-apply, .mahrt-apply, .gjs-btn-prim, .mjml-export-btn.is-primary, [data-slot="button"][data-variant="default"]';
/** Fields that are one element, and wrappers whose input is bare. */
const FIELD_PARTS = '.mjf-input, .mahrt-url, .mhw-search-box, .gjs-field, [data-ds="field"]';
const FIELD = `.mjws-input, .mjtp-search, .mah-style-search, .mah-code, .mhw-outline-filter, .mhw-input, .mah-cond-item > .mah-cond-name, .mah-cond-item > .mah-cond-code, [data-slot="input"], ${FIELD_PARTS}`;
const SEG = '.mjws-seg, .mjtp-seg, .mjf-seg, .mjcp-seg, .mjcp-brands, .mjc-seg, .mjd-seg, .mjml-export-seg, [data-slot="toggle-group"], [data-ds="seg"]';
const ON = ':is([aria-checked="true"], [aria-pressed="true"], [aria-selected="true"], [data-state="on"], .is-on)';
export const POP =
  '.mjml-menu, .mjws-menu, .mjws-files-pop, .mjws-toast, .mjd-pop, .mjd-dock, .mjc-pop, .mjml-probs, .mah-caret-menu, .mah-style-pop, .mah-token-pop, .mah-space-pop, .mah-tok-pop, .mahrt-pop, .mjf-brand-pop, .mjml-frame-hud, .gjs-toolbar, .gjs-rte-toolbar, .sp-container, .mhw-busy-card, [data-clients-card="float"], [data-findings], [data-conflict], [data-slot="popover-content"], [data-slot="select-content"], [data-ds="pop"]';
export const DIALOG = '.gjs-mdl-dialog, .mjws-dialog, .mjtp-modal, .palette, .mah-switcher-panel, [data-ds="dialog"]';
/** What is chosen, where it wears `--ds-seg-on`: the strips above, and the tabs and keys that borrow its paint. */
export const SEG_ON = `:is(${SEG}) > button${ON}, .mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active, .mjml-dock-style-tab.is-active, .mahrt-tog[aria-pressed="true"]`;
const RAIL_BTN = '.mjf-cat, .mj-dock-rail-btn, .mhw-rail-tab';
/** Where an outline outside the control would be cut off. */
const CLIPS =
  '.mj-dock-rail, .mjf-rail, .mhw-rail, .mjf-status, .mjf-tablist, .mjf-sec, .mjf-head, .mjf-seg, .mhw-drawer, .mhw-outline, .mhw-search, .mj-path, .mjws-seg, .mjcp-brands, [role="listbox"], [role="menu"], [role="tree"], [data-ds="clip"]';

const at = (roles: string) => `html[data-mjml-theme] :where(${roles})`;

const blenderSeg = `html[data-mjml-theme][data-mah-look="blender"] :is(${SEG})`;

export const DS_CSS = `
/* ==================== The tokens, and what each Look makes of them ==================== */
${TOKENS_CSS}
/* ==================== Controls ==================== */
/* Everything reads in the Look's own spacing; buttons and fields too, which browsers leave out. */
:where(html[data-mjml-theme]) :where(.gjs-editor-cont, .ui, .mhw, .mjcp-page, ${POP}, ${DIALOG}, #mj-tip, #mj-hint) { letter-spacing: var(--mj-tracking); }
:where(html[data-mjml-theme]) :where(button, input, select, textarea) { letter-spacing: inherit; }
:where(html[data-mjml-theme]) :where(.monaco-editor) { letter-spacing: normal; }

/* Buttons. */
${at(BTN)} {
  border: 0; border-radius: var(--ds-r-ctl); background: var(--ds-sheen), var(--ds-btn); color: var(--mj-fg); box-shadow: var(--ds-btn-shadow);
  font-family: var(--mj-font-ui); transition: background-color var(--ds-fast), box-shadow var(--ds-fast), color var(--ds-fast);
}
${at(BTN)}:where(:hover:not(:disabled, [aria-disabled="true"])) { background: var(--ds-sheen), var(--ds-btn-hover); }
${at(MAIN)} { background: var(--ds-sheen), var(--ds-main); color: var(--mj-accent-fg); box-shadow: var(--ds-main-shadow); }
${at(MAIN)}:where(:hover:not(:disabled, [aria-disabled="true"])) { background: var(--ds-sheen), var(--ds-main-hover); }
${at(BTN)}:where(:active:not(:disabled, [aria-disabled="true"])) { box-shadow: var(--ds-btn-press); }
${at('.mjws-btn-danger')} { background: var(--ds-sheen), var(--mj-danger); color: var(--mj-accent-fg); }

/* Fields. A field with parts is its wrapper: what is in it is bare, so there is never a box in a box. */
${at(FIELD)} { border: 0; border-radius: var(--ds-r-ctl); background: var(--ds-field); box-shadow: var(--ds-field-shadow); transition: background-color var(--ds-fast); }
${at(FIELD)}:where(:hover:not(:focus-within, :disabled)) { background: var(--ds-field-hover); }
${at(FIELD_PARTS)} :where(input, select, textarea) { border: 0; background: none; box-shadow: none; }

/* One of a few. Where the mark slides, it wears the paint and the button is bare (feel.ts). */
${at(SEG)} { border: 0; padding: var(--ds-seg-pad); gap: var(--ds-seg-gap); border-radius: var(--ds-r-ctl); background: var(--ds-seg); box-shadow: var(--ds-seg-shadow); }
${at(SEG)} > :where(button) { border: 0; border-radius: var(--ds-seg-r); background: none; font-family: var(--mj-font-ui); color: var(--mj-fg-2); transition: background-color var(--ds-fast), color var(--ds-fast); }
${at(SEG)} > :where(button + button) { box-shadow: var(--ds-seg-rule); }
${at(SEG)} > :where(button:hover:not(:disabled)) { color: var(--mj-fg); }
${at(SEG)} > button${ON} { background: var(--ds-sheen), var(--ds-seg-on); color: var(--ds-seg-on-ink); box-shadow: var(--ds-seg-on-shadow); }
${at('.mjd-thumb')} { border-radius: var(--ds-seg-r); background: var(--ds-sheen), var(--ds-seg-on); box-shadow: var(--ds-seg-on-shadow); }
${at('.mjd-seg')} > button${ON} { background: none; box-shadow: none; }
/* Blender: one bar cut by straight lines. Only its ends are round, and what is chosen fills its part to the edges. */
${blenderSeg} { --ds-seg-r: 0px; }
${blenderSeg}:has(> button:first-of-type${ON}) { --ds-seg-r: var(--ds-r-ctl) 0 0 var(--ds-r-ctl); }
${blenderSeg}:has(> button:last-of-type${ON}) { --ds-seg-r: 0 var(--ds-r-ctl) var(--ds-r-ctl) 0; }
${blenderSeg}:has(> button:only-of-type) { --ds-seg-r: var(--ds-r-ctl); }
${blenderSeg} > button { border-radius: 0; }
${blenderSeg} > button:first-of-type { border-top-left-radius: var(--ds-r-ctl); border-bottom-left-radius: var(--ds-r-ctl); }
${blenderSeg} > button:last-of-type { border-top-right-radius: var(--ds-r-ctl); border-bottom-right-radius: var(--ds-r-ctl); }
/* A choice of this device only is said in a colour of its own, which is lost where the chosen one is filled with the accent. */
:where(html[data-mah-look="blender"]) :where(${SEG_ON}) { --mj-override: var(--ds-seg-on-ink); --mj-brand-yahoo: var(--ds-seg-on-ink); }

/* Switches: one size everywhere. */
${at('.mjf-switch, .mjdt-sw i, [data-slot="switch"], [data-ds="switch"]')} { position: relative; flex: none; width: 28px; height: 16px; border: 0; border-radius: var(--ds-round); background: var(--ds-sw); box-shadow: var(--ds-sw-shadow); transition: background-color var(--ds-fast); }
${at('input:checked + .mjf-switch, .mjdt-sw[aria-checked="true"] i, [data-slot="switch"][data-state="checked"], [data-ds="switch"][aria-checked="true"]')} { background: var(--ds-sw-on); box-shadow: none; }
${at('.mjf-switch, .mjdt-sw i, [data-ds="switch"]')}::after { content: ''; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: var(--ds-round); background: var(--ds-sw-thumb); box-shadow: none; transition: translate var(--ds-fast), background-color var(--ds-fast); }
${at('input:checked + .mjf-switch, .mjdt-sw[aria-checked="true"] i, [data-ds="switch"][aria-checked="true"]')}::after { translate: 12px 0; background: var(--ds-sw-thumb-on); }
${at('input:indeterminate + .mjf-switch, [data-ds="switch"][aria-checked="mixed"]')}::after { translate: 6px 0; }
${at('[data-slot="switch-thumb"]')} { width: 12px; height: 12px; margin-left: 2px; border-radius: var(--ds-round); background: var(--ds-sw-thumb); }
${at('[data-slot="switch-thumb"][data-state="checked"]')} { background: var(--ds-sw-thumb-on); translate: 12px 0; }

/* Rails of icons: a key among keys, the same on every edge. */
${at(RAIL_BTN)} { border-radius: var(--ds-r-ctl); }
${at(RAIL_BTN)}:where([aria-selected="true"], [aria-pressed="true"]) { background: var(--ds-sheen), var(--ds-rail-on); box-shadow: var(--ds-rail-on-shadow); color: var(--ds-rail-on-ink); }

/* Rows, and cards to choose from. */
${at('[data-ds="row"]')} { min-height: var(--ds-row); border-radius: var(--ds-r-ctl); }
${at('[data-ds="row"]')}:where(:hover) { background: var(--ds-row-hover); }
${at('[data-ds="row"]')}:where([aria-current="page"], [aria-selected="true"], [aria-checked="true"]) { background: var(--ds-row-on); color: var(--ds-row-on-ink); box-shadow: var(--ds-row-on-shadow); }
/* A chosen row's quiet words step up, so they stay readable on its tint. */
${at('[aria-current="page"], [aria-current="true"], [aria-selected="true"]')} { --mj-fg-3: var(--mj-fg-2); }
${at('[data-ds="option"]')} { border: 0; border-radius: var(--ds-r-ctl); background: none; color: var(--mj-fg); box-shadow: inset 0 0 0 1px var(--mj-line-2); transition: box-shadow var(--ds-fast), background-color var(--ds-fast); }
${at('[data-ds="option"]')}:where(:hover) { background: var(--ds-row-hover); box-shadow: inset 0 0 0 1px var(--mj-fg-3); }
${at('[data-ds="option"]')}:where([aria-checked="true"], [aria-selected="true"]) { box-shadow: inset 0 0 0 2px var(--mj-accent); }

/* What floats. */
${at(POP)} { border: 0; border-radius: var(--ds-r-pop); background: var(--ds-pop); color: var(--mj-fg); box-shadow: var(--ds-pop-shadow); -webkit-backdrop-filter: var(--ds-pop-filter); backdrop-filter: var(--ds-pop-filter); font-family: var(--mj-font-ui); }
${at(DIALOG)} { border: 0; border-radius: var(--ds-r-dialog); background: var(--ds-pop); color: var(--mj-fg); box-shadow: var(--ds-pop-shadow); -webkit-backdrop-filter: var(--ds-pop-filter); backdrop-filter: var(--ds-pop-filter); font-family: var(--mj-font-ui); }
html[data-mjml-theme] :is(#mj-hint, #mj-tip) { border-radius: var(--ds-r-ctl); background: var(--ds-tip); color: var(--mj-tip-fg); box-shadow: var(--ds-tip-shadow); font-family: var(--mj-font-ui); }

/* Words: headings, the names of sections, keys. */
${at('.ui :is(h1, h2, h3), .mjtp-title, .mjws-dialog-title, .gjs-mdl-title, .mjf-head-name')} { font-family: var(--ds-h-font); font-weight: var(--ds-h-weight); letter-spacing: var(--ds-h-track); }
${at('.mjtp-sec-label, .mjf-sec-title, .mjml-menu-heading, .mah-caret-group, .mah-style-group, [data-ds="label"]')} { font-family: var(--mj-font-ui); font-size: var(--ds-label-size); font-weight: var(--ds-label-weight); letter-spacing: var(--ds-label-track); text-transform: var(--ds-label-case); color: var(--mj-fg-2); }
${at('kbd')} { box-sizing: border-box; min-width: 18px; height: 18px; padding: 0 5px; border-radius: var(--ds-r-in); background: var(--mj-bg-2); color: var(--mj-fg-2); box-shadow: inset 0 0 0 1px var(--mj-line-2); font: 500 11px/18px var(--mj-font-ui); font-variant-numeric: tabular-nums; text-align: center; }
html[data-mjml-theme] #mj-hint kbd { background: color-mix(in srgb, currentColor 8%, transparent); color: inherit; box-shadow: none; }

/* ==================== Focus: an outline, and nothing else ==================== */
${at('button, a[href], input, select, textarea, summary, [contenteditable="true"], [tabindex]:not([role="dialog"], [role="menu"], [role="separator"])')}:where(:not(.monaco-editor *, [role^="menuitem"], [role="option"], [data-ds="bare"])):focus-visible { outline: var(--ds-focus) !important; outline-offset: var(--ds-focus-off) !important; }
${at(CLIPS)} { --ds-focus-off: -2px; }
${at(FIELD_PARTS)}:has(:is(input, select, textarea):focus-visible) { outline: var(--ds-focus); outline-offset: -1px; }
${at(FIELD_PARTS)} :where(input, select, textarea):focus-visible { outline: none !important; }
${at('.mjf-toggle input')}:focus-visible + :where(.mjf-switch) { outline: var(--ds-focus); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { html[data-mjml-theme] { --ds-fast: 0s; --ds-mid: 0s; --ds-slow: 0s; } }
`;
