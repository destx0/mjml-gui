# Nest retirement email in .mah (phase 1)

The Nest retirement email from mahMail's demo project, rebuilt in `.mah`.
The editor does not use it yet; this folder proves the format (see
`docs/mah-plan.md`, phase 1).

## Files

| Path | What it is |
|---|---|
| `emails/Retirement.mah` | The email. Plain HTML plus `<section>`, `<box>`, `<row>`, `<col>`, `<btn>`, Velocity, and components used by name (`<IconCard … />` is `components/IconCard.mah`). |
| `components/*.mah` | Every part of the email, so it can be built from Elements: `LogoHeader`, `Hero`, `DetailsSection`, `IconStat`, `ContentSection`, `Callout`, `IconCard`, `CardList`, `FeatureCard`, `PieChart`, `LegendItem`, `BulletList`, `HelpBox`, `Notes`, `Footer`. Props are `{{name \| default}}`; content goes in `<content />` or `<content name="…">` (what a `<content>` holds is the fallback, shown until something is dropped in). |
| `styles/tokens.scss` | Palette, font stack, breakpoints. |
| `styles/system.scss` | Type scale, cards, buttons, footer, utilities, tablet and mobile rules. |
| `out/Retirement.html` | The compiled template (all Velocity branches). |
| `out/today/Retirement.html` | Today's MJML export of the same email, for comparison. |
| `out/scenarios/*.html` | The compiled template rendered with each demo scenario's data. |
| `RESULTS.md` | Measured numbers. Generated; do not edit. |

## Build

```sh
npx vitest run mah-benchmark   # compiles, renders every scenario, writes out/ and RESULTS.md
npx vitest run tests/specs/mah.test.ts   # parser, formatter, includes, CSS and compiler unit tests
```

From code:

```ts
import { readFileSync } from 'fs';
import * as sass from 'sass';
import { compileMah, registerSass } from '../../src/mah';

registerSass(sass); // the browser loads it on demand instead

const { html, diagnostics, stats } = compileMah('examples/nest-retirement/emails/Retirement.mah', {
  readFile: (p) => readFileSync(p, 'utf8'),
});
```

## Reviewing

Open `emails/Retirement.mah` next to `out/Retirement.html`. Every `<row>` in the
source becomes one table in the output; every `<box>` and `<section>` becomes
one `table > tr > td`; `<btn>` becomes a table cell with the link (plus a VML
button for Outlook when it has a pixel width). Everything else passes through
as written, with styles from `system.scss` inlined.

The scenario files use `cid:` images, so open them in a mail client or expect
broken image icons in a browser.
