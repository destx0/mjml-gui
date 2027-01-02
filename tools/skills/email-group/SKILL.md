---
name: email-group
description: Checks many email templates at once, finds the same kind of problem in all of them, and puts the alike ones in groups on mahMail's Review page, so that the user decides once. Use for "check all my templates", "audit the emails", "find similar issues", "group these", "same mistake elsewhere", "make them consistent".
---
# Alike problems in many templates

Tools of the MCP server `mahmail`.

1. Look everywhere: `email_batch` with `email_find` and `odd: true`, or a `where` such as `"font-size < 14"`, for each `path`. Up to 16 calls at once; `picture: false`.
2. Sort what you found by its cause, not by its file.
   - The very same problem in many templates (a shared component or class): **one** finding. Name its `cases`; the user can have it fixed everywhere.
   - Alike, but each with its own code or number: one finding per template, all with the same `group`.
3. Open them: `email_review_create` with `templates: [{ path, data }]` and the `findings`, each with its `path` and `group`. Emails that are in the session already: `email_review_tasks` with `add`.
4. Group what is there, also what mahMail found by itself: `email_review_tasks` with `group: [{ name, review, ids }]`. The same name in another review joins them. Without a name they leave their group.

A good group:
- Its name says what they share, in a few words: "Square button corners", "Gap above the button too big". Not "Spacing" or "Issues".
- One answer could be right for all of them. Otherwise it is two groups.
- Two or more. A group of one is only a longer title.
- The numbers stay in the titles: "Corners are 0, the others 8".

The user goes through a group one by one, or fixes or settles all of it at once. Then `email_review_read`: do a group in one go, in the shared file if there is one (skill `email-fix`).
