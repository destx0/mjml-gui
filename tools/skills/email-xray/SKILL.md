---
name: email-xray
description: Measures how an email file (.html, .vm, .mah) is drawn in Gmail, Outlook, Apple Mail and Yahoo with mahMail, in exact px, colours and fonts. Use for "x-ray", "measure", "what is the gap", "odd ones out", "check the email", and before saying an email edit is done.
---
# Email X-ray

Never judge spacing, size or colour from a screenshot or the code: ask mahMail (MCP server `mahmail`).

| The user says | Call |
| --- | --- |
| x-ray, what is in it | `email_map`, then `email_xray` with one `section` |
| how far is A from B | `email_gap` with `from`, `to` |
| why is this red, small, off | `email_inspect` with `item` and `properties` |
| anything odd, inconsistent | `email_find` with `odd: true` |
| compare, what changed | `email_compare` (skill `email-compare`) |
| check, is it right | `email_check` with `rules` |

To change something: `email_map` → `email_gap` or `email_inspect` (it names the line to edit) → edit → `email_compare` with `before` → `email_check`.

Keep it small:
- One section and one or two clients at a time. `email_map` once per email, not after every edit.
- A `!` line is a warning: broken Velocity, a value the data hasn't, text that is cut off. Tell the user.
- `picture: false` when you only need numbers.
- A very long email: the map says where to go on (`section`).
- Several questions: one `email_batch`, with the shared `path` beside `calls`.
- Name things by their words (`button "Review plan"`): numbers shift after an edit.
- A `.vm` file: pass `data` (and `case`), or the values are made up (skill `email-data`).

No such tools? The same answers come from `POST {{local}}/api/xray/map` (or `xray`, `gap`…) with the arguments as JSON. Nothing answers: ask the user to start mahMail (skill `mahmail-setup`).
