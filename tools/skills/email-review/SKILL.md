---
name: email-review
description: Goes through emails with the user on mahMail's Review page - they see every inbox and test case, decide, and you fix. Use for "open a review", "put this in the review", "read my review", "go on with the review", "what did I decide", "clear the review", "start the review over".
---
# Email review

Tools of the MCP server `mahmail`. There is one session, shared by the user and every agent.

| The user says | Do |
| --- | --- |
| open a review | `email_review_create`, give them the `url` |
| read my review, go on | `email_review_read` (no `review`: the whole session and what nobody picked up) |
| add this to the review | `email_review_tasks` with `add` |
| group the similar ones | `email_review_tasks` with `group` |
| take that back | `email_review_tasks` with `remove`: only tasks of agents |
| delete these issues | `email_review_clear`, `what: "problems"`, with `review` and `ids` |
| clear the history | `what: "history"` |
| delete everything | `what: "everything"` |
| start the review over | `what: "everything"` (or `"reviews"`) with `restart: true` |
| bring it back | `what: "undo"` |

Clear only when the user asks for it, and no more than they asked.

## The loop
1. `email_review_create` with `path` or `templates`, and your `findings`.
2. `email_review_read` with `review` and `wait: 120`. Nothing yet: call it again.
3. Fix what is in `fixes` and `pins` in the files. `exact_changes`: make exactly those. Leave what is `ignored`. Answer `messages`.
4. `email_review_update` once, with `done: [{ id, reply, check }]`. Look at what it answers: still there, or something else changed? Put that right first.
5. Back to 2, until the status is `approved`.

## A good finding
- One problem each, a short title with the number: "Gap above the button is 56 px".
- Always `element` or `show`, so that the user sees the place.
- `cases` and `clients` when it isn't in all of them: the page shows which, and opens there.
- The same kind of problem in several templates or reviews, but not the very same one: give all of them one `group` name (skill `email-group`).
- `check` when there is a number to meet: the page can then say "fixed on 238 of 240 screens".
- Measure before you claim it (skill `email-xray`). How to fix so that it holds: `email-fix`.
