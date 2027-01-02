---
name: email-compare
description: Says exactly what differs between two inboxes, two versions, two test cases or two templates of an email, measured with mahMail. Use for "compare", "what changed", "did my edit break anything", "why is it different in Outlook", "same on phones?", "before and after", "do these templates match".
---
# Compare emails

Tools of the MCP server `mahmail`. Never compare two screenshots by eye.

| The user asks | Call |
| --- | --- |
| what did my edit change | `email_compare` with `before`: the id in the first line of any answer from before the edit |
| Gmail or Outlook, phone or desktop | `email_compare` with `clients`: the first one is what the others are compared with |
| only one part | `section: "S4"` too |
| light or dark | `email_xray` with `dark: true`, and once without. Gmail on the web stays light (it says LIGHT); Outlook.com’s is a simulation: say so |
| two test cases | `email_batch`: `email_map` with each `case`, the same `data` |
| two templates | `email_batch`: `email_find` with the same `text` or `where` for each `path` |
| what it looked like yesterday | `git show` the old file into a temporary one, `email_map` it, its id is `before` |

- Before you edit: call `email_map` once and keep its id. Without it there is nothing to compare with.
- After every edit: only what you meant to change may be in the answer. Anything else: put it right before you say it is done.
- "Nothing differs" is an answer: say so, don't look for more.
- Say it in numbers: "The gap above the button is 24 px in Gmail, 40 px in Outlook.com", with the line that makes the difference (`email_inspect`).
- Templates that should match but don't: one finding each, in one group (skill `email-group`).
- On the Review page the user can put two emails side by side with the + beside the email (`C`).
