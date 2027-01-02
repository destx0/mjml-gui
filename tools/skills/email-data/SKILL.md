---
name: email-data
description: Fills Velocity emails (.vm, .mah) with sample values and makes test cases, so that every branch and the longest texts are seen in mahMail. Use for "test data", "test cases", "mock data", "try it with long names", "all the #if branches", "the variables are empty", "$name shows in the email".
---
# Test cases for an email

Tools of the MCP server `mahmail`. Without `data` mahMail makes values up: fine for a first look, wrong for a decision.

## Values
- Look first: a `data.json`, a `.json` or `.xml` beside the email, a mock folder. Use what is there.
- None? Read the template: every `$name`, `#if` and `#foreach`. Write one `.json` beside it, or in a temporary folder if the user doesn't want it kept.
- `data`: absolute path of the `.json` or `.xml`. `derived`: a `.vm` of `#set` lines that runs first.
- An `.xml` with many records: `case` picks one, by its number from 1 or its label.
- Never real people, account numbers or addresses. Made-up ones.

## Which cases
Few that each show something else, not every combination:
- the usual one
- each `#if` both ways
- a list with none, one and many
- the longest name, amount and link, and an empty one

In a review: `cases: [{ "name": "No savings", "values": { "savings": 0 } }, { "name": "Gold", "data": "/data/gold.json" }]`. `values` change only what they name. An `.xml`: `cases: "all"`. Give them names the user understands, not "case 3".

## Look
- `email_map` warns of leftover Velocity: a value is missing, or the name is wrong.
- `email_batch` with one `email_map` per case shows what breaks with long texts.
- A problem that is only in some cases: name them in the finding's `cases`, so that it opens there.

Showing them to the user: skill `email-review`.
