---
name: email-fix
description: Fixes email code so that the fix holds in every inbox and test case, and proves it with mahMail. Use for "fix this email", "do the fixes", "fix what I sent back", "the gap is wrong", "make the button round", "align this", "it breaks in Outlook", and when a review has decisions waiting.
---
# Fix an email

Tools of the MCP server `mahmail`.

## One thing
1. `email_map`: keep the id. Then `email_gap` (distances) or `email_inspect` (looks): each names the line to edit.
2. Edit that line, in the source: the `.mah` or its component or class, never in compiled output.
3. `email_compare` with `before`: only what you meant has changed, on phones too.
4. `email_check` with the rule, in all clients: `{ "gap": ["Your plan is ready", "button"], "equals": 24 }`.

## What the user decided in a review
1. `email_review_read` without `review`: everything that nobody picked up. Say what you begin with: `email_review_update` with `working: [ids]`.
2. For each of `fixes` and `pins`:
   - `exact_changes`: exactly these values, nothing rounded or "improved".
   - The user's own words come before your first idea.
   - A group: look for the one place that fixes all of them.
   - `sync_other_templates`: the same in the templates that are not in the review.
   - `ignored`: leave it, also when you pass it.
3. Once, when all are done: `email_review_update` with `done: [{ id, reply, check }]`. `reply` is short and has the new number.
4. Read the answer: "still there" or "what else changed" is yours to put right before you tell the user.
5. `email_review_read` with `wait: 120` for what they say next.

## So that it holds
- Space: padding on a cell. Margins on `p` and `div` are lost in some inboxes.
- Corners: on the cell that has the colour, with `border-collapse: separate`.
- Phones: a number that is right at 600 px can be wrong at 390. Check both.
- Leave Velocity (`#if`, `$!name`) and `<!--[if mso]>` whole.
- Not sure what the user wants? Ask in the review (`message`), don't guess.
