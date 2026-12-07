# AGENTS.md — grapesjs-mjml

## User communication
- The user normally dictates via text-to-speech and rambles.
- Interpret intent, don't take every aside literally. Restate the core request
  back concisely before acting.
- Prefer short, direct confirmations. Ask only load-bearing clarifying
  questions.
- Default to planning (outline approach, files, risks) before implementing
  larger features.

## Hosted app
- The standalone production app is served from `dist-app/` on `http://127.0.0.1:24817`
  by the `mahmail.service` systemd user service (exposed via Cloudflare Tunnel).
- Whenever you change and commit code affecting the app (`src/`, `dev/`,
  `libs/grapesjs-core/`, `index.html`, `webpack.config.js`, `tools/`, or
  dependencies), run `npm run build:app` so the hosted app updates immediately
  (`dist-app/` is read live; no service restart needed unless `mahmail-serve`
  or `mahmail.service` changed).
