# Fonts

Web fonts the app serves (`/fonts/…`). Exported emails link them by URL in
an `@font-face` block hidden from Outlook (only the families and weights an
email uses); embedding them as base64 is an opt-in export setting (Export →
Web fonts → Embed), since it quickly passes Gmail's 16 KB `<style>` and
102 KB clipping limits.

- App fonts (any project): `index.html` → `pluginsOpts['grapesjs-mjml'].webFonts` (Mulish).
- Brand fonts: the project's `fonts.json` (`{ "fonts": [{ family, fallback, faces: [{ url, weight, href? }] }] }`).
  `href` is the public HTTPS URL emails link to (default: the app's own URL).
  The demo project's `fonts.json` lists Hurme.

| Family | Files | Source | License |
| --- | --- | --- | --- |
| Mulish | `Mulish-400.woff2`, `Mulish-700.woff2` | Google Fonts (variable font, instanced at 400/700) | SIL OFL 1.1 (`OFL-Mulish.txt`) |
| Bodoni Moda (600 italic), Space Grotesk (700) | `BodoniModa-600i-wordmark.woff2`, `SpaceGrotesk-700-wordmark.woff2` | Google Fonts, subset to the wordmark's letters (`mah`, `Maıl`); app UI only (`index.html`) | SIL OFL 1.1 (`OFL-BodoniModa.txt`, `OFL-SpaceGrotesk.txt`) |
| Inter (400–700, variable) | `Inter-latin.woff2` | Google Fonts, subset to Latin plus arrows and key symbols; app UI only | SIL OFL 1.1 (`OFL-Inter.txt`) |
| Space Grotesk (700) | `SpaceGrotesk-700-latin.woff2` | Google Fonts; headings of the Swiss Look (`Space Grotesk Full`) | SIL OFL 1.1 (`OFL-SpaceGrotesk.txt`) |
| Literata (600) | `Literata-600-latin.woff2` | Google Fonts; headings of the Paper Look | SIL OFL 1.1 (`OFL-Literata.txt`) |
| IBM Plex Mono (400, 600) | `IBMPlexMono-400-latin.woff2`, `IBMPlexMono-600-latin.woff2` | Google Fonts' own Latin files, unchanged (“Plex” is a reserved name); code in the app, all of the Terminal Look | SIL OFL 1.1 (`OFL-IBMPlexMono.txt`) |
| Hurme Geometric Sans 3 / 4 | `hurme/*.woff2` | nestpensions.org.uk web fonts | Commercial — **not in git** (`/fonts/hurme/` is ignored) |

All files are subset to Latin (Basic Latin, Latin-1, common punctuation,
€ ™) to keep emails small, e.g.:

```sh
uvx --from 'fonttools[woff]' pyftsubset in.woff2 --flavor=woff2 \
  --layout-features='kern,liga,calt' \
  --unicodes='U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' \
  --output-file=out.woff2
```

Hurme comes from `https://www.nestpensions.org.uk/schemeweb/.resources/paw-module/webresources/css/webfonts/`
(`HurmeGeometricSans3-Regular`, `HurmeGeometricSans4-Regular`,
`HurmeGeometricSans4-Bold`). On a fresh clone, put the subset files in
`fonts/hurme/`; without them the editor falls back to Mulish / Arial and
exports skip Hurme.
