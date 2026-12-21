---
version: 1
slug: "src-settings"
primary_target: "src/settings"
related_targets: ["src/compat","src/pngFixer","install"]
---

# App pages: shared header, Settings, Compatibility, PNG fixer, Install

Scope: full-screen app pages (Operate mode); Install is a Read page. Audience: email developers in long Chromium sessions, dark Everforest by default, every Omarchy theme must keep working. Task per page: change a preference (Settings), look up what breaks where (Compatibility), batch-fix PNG sizes (PNG fixer), put mahMail on a Windows PC (Install).

## Direction contract

THESIS: One familiar app vocabulary across every page, at Raycast / Linear / VS Code craft: the user knows where everything is before they notice the look. Refuses the incumbent's card stacks (bordered boxes inside panels) and per-page one-off headers.

OWN-WORLD: The theme's own tokens (--mj-*) only: two neutral layers (chrome bg, content bg-2-free ground), hairline dividers instead of boxes, one accent for selection/primary/focus, state colours only where they mean something. Inter-like UI sans at 13px base, a 1.15 ratio, tabular figures; mono only for code, sizes and file names. 6px control radius, 28px controls, 44px header.

STORY: The visitor lands on any page, reads the same header (wordmark + menu, / Page, centre slot, actions, close), acts with the keyboard (/ to search, arrows, Esc), and sees changes apply live with no Save button.

FIRST VIEWPORT: 44px shared header across the full width. Below: a 220px nav or list rail on a second neutral layer at the left, the work area on the ground at the right. Settings: grouped rows divided by hairlines under one section title. Compatibility: search in the header centre; feature list left, verdict-first detail right. PNG fixer: sources | Konva stage | settings rail. Primary action sits top-right in the header.

FORM: category standard (canon, user-chosen standing exit), seed:e94dd9c1e7033c70.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
