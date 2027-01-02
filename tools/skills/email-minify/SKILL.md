---
name: email-minify
description: Makes email files ready to send (repaired, unused CSS out, minified) or readable (formatted) with mahMail, Velocity and Outlook code kept whole. Use for "minify", "make it ready to send", "make it smaller", "Gmail clips it", "format this email", "clean up the code".
---
# Email minify and format

Tools of the MCP server `mahmail`. Never do this with a general HTML minifier or formatter: they break Velocity and Outlook comments.

| The user says | Call |
| --- | --- |
| minify, ready to send, smaller | `email_minify` |
| only remove spaces | `email_minify` with `steps: ["minify"]` |
| format, make it readable | `email_format` |
| a whole folder | `paths`: up to 60 files in one call |

- Nothing is written without `save_to` (a new file or a folder) or `overwrite: true` (the original). Overwrite only when the user says so; otherwise `save_to` beside it, such as `welcome.min.vm`.
- With `save_to` the code isn't sent back: that saves context.
- Afterwards `email_compare` with the saved file as `path` and `before` the id from the answer: it has to say that nothing moved.
- Gmail clips at 102 KB: say the size before and after.
