/**
 * What a blank .mah email starts from: the email, without content (example
 * content was the first thing everyone deleted), and `styles/basic.css`,
 * a self-contained stylesheet written once per project (never overwritten),
 * so a blank email looks right next to any project's own system.
 */
export const STARTER_BASIC = `/* Basic email styles: type, links, buttons and boxes. Brand values first.
   Desktop values are inlined; @media rules adjust mobile.
   Shared by the emails that link it; a project's own system.css can replace it. */

/* ---------------------------------------------------------------- tokens */

:root {
  /* Palette */
  --ink: #1f2933;
  --soft: #616e7c;
  --accent: #2563eb;
  --surface: #f3f5f8;
  --line: #d9dee5;
  --white: #ffffff;

  /* Type */
  --font: Arial, Helvetica, sans-serif;

  /* Spacing */
  --space-xs: 8px;
  --space-sm: 16px;
  --space-md: 24px;
  --space-lg: 32px;

  /* Breakpoints (desktop-first: desktop styles are what Outlook shows) */
  --bp-mobile: 600px;
}

/* ---------------------------------------------------------------- frame */

/* Lists, tables, menus and loose text take their type from here. */
.email { background-color: var(--white); padding: 0 24px; font-family: var(--font); font-size: 16px; line-height: 24px; color: var(--ink); }

/* ---------------------------------------------------------------- type */

h1 { font-family: var(--font); font-size: 28px; line-height: 36px; font-weight: bold; color: var(--ink); margin: 32px 0 16px; }
h2 { font-family: var(--font); font-size: 22px; line-height: 30px; font-weight: bold; color: var(--ink); margin: 24px 0 12px; }
p { font-family: var(--font); font-size: 16px; line-height: 24px; color: var(--ink); margin: 0 0 16px; }
.small { font-size: 13px; line-height: 20px; color: var(--soft); }
.center { text-align: center; }

a { color: var(--accent); text-decoration: underline; }

/* ---------------------------------------------------------------- blocks */

.box { background-color: var(--surface); border-radius: 8px; padding: 16px; margin: 0 0 24px; }
.divider { border: 0; border-top: 1px solid var(--line); margin: 24px 0; }

.btn {
  background-color: var(--accent);
  color: var(--white);
  border-radius: 6px;
  font-family: var(--font);
  font-size: 16px;
  line-height: 24px;
  font-weight: bold;
  text-decoration: none;
  padding: 12px 24px;
  margin: 8px 0 24px;
}

.fine-print { padding: 24px 0 40px; }

/* ---------------------------------------------------------------- mobile */

@media (max-width: 600px) {
  .email { padding: 0 16px; }
  h1 { font-size: 24px; line-height: 32px; }
}
`;

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export interface StarterOptions {
  width?: number;
  stackAt?: number;
  lang?: string;
  preheader?: string;
  /** Stylesheets to link before `basic.css`, by project path (`styles/system.css`). */
  styles?: string[];
}

export const starterEmail = (title = 'New email', o: StarterOptions = {}) => `<head>
  <title>${title.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'))}</title>
  <meta name="preheader" content="${attr(o.preheader || '')}">
${(o.styles || []).map((s) => `  <link rel="stylesheet" href="../${s}">\n`).join('')}  <link rel="stylesheet" href="../styles/basic.css">
</head>
<body class="email" width="${o.width || 600}" stack-at="${o.stackAt || 600}px" trim-end${o.lang ? ` lang="${attr(o.lang)}"` : ''}>
</body>
`;
