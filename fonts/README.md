# Fonts

Web fonts the app serves (`/fonts/…`) and embeds into exported emails as
`data:` URLs (only the families and weights an email uses). Registered in
`index.html` → `pluginsOpts['grapesjs-mjml'].webFonts`.

| Family | Files | Source | License |
| --- | --- | --- | --- |
| Mulish | `Mulish-400.woff2`, `Mulish-700.woff2` | Google Fonts (variable font, instanced at 400/700) | SIL OFL 1.1 (`OFL-Mulish.txt`) |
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
