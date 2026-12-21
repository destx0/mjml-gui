# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Email developers and marketers who build HTML emails for real campaigns,
often Marketo programs and Java Velocity (`.vm`) mail jobs. They spend most of
the day in an editor: they open a folder of email HTML, edit the code, check
how it renders in Outlook, Gmail, Apple Mail and Yahoo, fix what breaks, then
send a test or export. One copy runs on an office Windows PC that has Node.js
and no internet installs, no npm and no `.exe`.

## Product Purpose

mahMail is a local-first workbench for HTML email: a visual editor for `.mah`
emails, Studio (a code workspace for raw email HTML and Velocity), a
compatibility reference (what breaks in which inbox), sending, and helper tools
such as the PNG fixer and the email checker. Success means an email that ships
on time and looks right in Outlook, with no surprise left for the inbox.

## Positioning

Nothing leaves the machine: projects are folders on disk with their own git
history, and the app works offline. It understands Velocity and Marketo tokens
end to end (it never rewrites a directive) and previews real email-client
behaviour (emulated clients, real Classic Outlook renders) next to the code.

## Operating Context

- Long working sessions in a desktop Chromium browser, at 1440 px and wider.
  Dark theme by default; light themes and a theme picker exist.
- Hosted at mahmail.pugg.in through a Cloudflare Tunnel; a portable offline
  copy runs with `node serve.js` on Windows and installs from the `/install`
  page with a single PowerShell line.
- Routes: `/studio`, `/projects/…`, `/library`, `/compatibility/<feature>`,
  `/settings`, `/png`, `/check`, `/install`.

## Capabilities and Constraints

- Offline-ready: no CDN or remote URL may load at runtime; everything is
  bundled or self-hosted.
- Chromium only (File System Access API).
- Vendored GrapesJS core with ES5-compiled TypeScript; Svelte 5 + Tailwind v4
  are being introduced page by page next to the vanilla TypeScript UI.
- Commercial Hurme fonts ship only in the portable zip, never in git.

## Brand Commitments

- Name: **mahMail**, set as a wordmark: italic Bodoni Moda "mah" + Space
  Grotesk "Mail" (self-hosted subsets).
- Everforest dark is the default theme; every page must keep following the
  app's theme picker.
- Interface voice: short, plain, verb-first; explanations live in tooltips,
  not paragraphs inside panels.

## Evidence on Hand

- caniemail data (`src/compat/caniemail-data.json`) drives Compatibility.
- No customer quotes, metrics or testimonials exist; never invent any.

## Product Principles

1. The task comes first: tools disappear into the email being built.
2. Show what breaks where, in the inbox's own terms, with the fix next to it.
3. Local, offline and private by default.
4. One app, one vocabulary: every page shares the same header, controls and
   states.

## Accessibility & Inclusion

Keyboard-first operation throughout (shortcuts, focus states); WCAG AA
contrast in every theme.
