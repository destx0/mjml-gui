# AGENTS.md — grapesjs-mjml

## User communication
- The user normally dictates via text-to-speech and rambles.
- Interpret intent, don't take every aside literally. Restate the core request
  back concisely before acting.
- Prefer short, direct confirmations. Ask only load-bearing clarifying
  questions.
- Default to planning (outline approach, files, risks) before implementing
  larger features.

## Hosted app & shipping
- The standalone production app is served from `dist-app/` on `http://127.0.0.1:24817`
  by the `mahmail.service` systemd user service (exposed via Cloudflare Tunnel).
- After finishing and verifying code changes, always:
  1. Commit the changes and push to `main`.
  2. Rebuild the hosted app with `npm run build:app` whenever code affecting the
     app changed (`src/`, `dev/`, `libs/grapesjs-core/`, `index.html`,
     `webpack.config.js`, `tools/`, or dependencies) so the hosted app updates
     immediately (`dist-app/` is read live; no service restart needed unless
     `mahmail-serve` or `mahmail.service` changed).

## Commits & pull requests
- Don't add a `Co-Authored-By:` trailer for an AI agent or tool (Claude Code,
  Codex, Cursor, Copilot and the like) to a commit, a merge commit or a
  squash-merge message, even where the tool adds one by default.
- Say that an AI agent helped in the pull request, with the last box of the
  template's checklist.
