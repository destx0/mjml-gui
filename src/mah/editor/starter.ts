/**
 * What a blank .mah email starts from: the email, and `styles/basic.scss`,
 * a self-contained stylesheet written once per project (never overwritten),
 * so a blank email looks right next to any project's own system.
 */
export const STARTER_BASIC = `// Basic email styles: type, links, buttons and boxes. Brand values first.
// Desktop values are inlined; @media rules adjust mobile.
// Shared by the emails that link it; a project's own system.scss can replace it.

// ---------------------------------------------------------------- tokens

// Palette
$ink: #1f2933;
$muted: #616e7c;
$primary: #2563eb;
$surface: #f3f5f8;
$line: #d9dee5;
$white: #ffffff;

// Type
$font: Arial, Helvetica, sans-serif;

// Spacing
$space-xs: 8px;
$space-sm: 16px;
$space-md: 24px;
$space-lg: 32px;

// Breakpoints (desktop-first: desktop styles are what Outlook shows)
$bp-mobile: 600px;

// ---------------------------------------------------------------- frame

.email { background-color: $white; padding: 0 24px; }

// ---------------------------------------------------------------- type

h1 { font-family: $font; font-size: 28px; line-height: 36px; font-weight: bold; color: $ink; margin: 32px 0 16px; }
h2 { font-family: $font; font-size: 22px; line-height: 30px; font-weight: bold; color: $ink; margin: 24px 0 12px; }
p { font-family: $font; font-size: 16px; line-height: 24px; color: $ink; margin: 0 0 16px; }
.small { font-size: 13px; line-height: 20px; color: $muted; }
.center { text-align: center; }

a { color: $primary; text-decoration: underline; }

// ---------------------------------------------------------------- blocks

.box { background-color: $surface; border-radius: 8px; padding: 16px; margin: 0 0 24px; }
.divider { border: 0; border-top: 1px solid $line; margin: 24px 0; }

.btn {
  background-color: $primary;
  color: $white;
  border-radius: 6px;
  font-family: $font;
  font-size: 16px;
  line-height: 24px;
  font-weight: bold;
  text-decoration: none;
  padding: 12px 24px;
  margin: 8px 0 24px;
}

.fine-print { padding: 24px 0 40px; }

// ---------------------------------------------------------------- mobile

@media (max-width: $bp-mobile) {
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
  /** Stylesheets to link before `basic.scss`, by project path (`styles/system.scss`). */
  styles?: string[];
}

export const starterEmail = (title = 'New email', o: StarterOptions = {}) => `<head>
  <title>${title.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'))}</title>
  <meta name="preheader" content="${attr(o.preheader || '')}">
${(o.styles || []).map((s) => `  <link rel="stylesheet" href="../${s}">\n`).join('')}  <link rel="stylesheet" href="../styles/basic.scss">
</head>
<body class="email" width="${o.width || 600}" stack-at="${o.stackAt || 600}px" trim-end${o.lang ? ` lang="${attr(o.lang)}"` : ''}>
  <section>
    <h1>Hello \${firstName}</h1>
    <p>Write your message here. Select any text on the canvas to edit it.</p>
    <btn class="btn" href="https://example.com" align="left">Call to action</btn>
  </section>
  <section class="fine-print">
    <hr class="divider">
    <p class="small">You are receiving this email because you signed up.</p>
  </section>
</body>
`;
