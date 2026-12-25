# Backlog

One file in `backlog/{area}/` is one open item: deferred work that somebody would miss. The file names are the list of items. This file holds the rules, the areas and, under a heading `## Notes`, what concerns the whole backlog. It holds no item.

## Find

Run these in `docs/process`:

- one area: `ls backlog/{area}`
- what can start: `grep -rl '^start: now' backlog`
- what waits, and for what: `grep -r '^start: when' backlog`
- what the user must decide: `grep -r '^start: ask' backlog`
- what a session deferred: `grep -rl '^from: {session folder}' backlog`
- an item by its slug or its ID: `find . -name '*{slug}*'`, and when it is gone: `git log --oneline --name-status -- '*{slug}*'`

## Add

1. When your task lets you change the code: make a fix that is shorter than the item now, in its own commit. Write a limit that matters only to somebody who edits one place in the code as a comment there.
2. Search `backlog/`, with `declined/`, for the symbol and the subject. Extend the open item that you find: add what is new, and change or remove only what is no longer true. A declined item comes back only when what its `declined:` line names has happened: move the file to the area that fits, and replace that line with `start:`.
3. Write `backlog/{area}/{slug}.md`. An item is what one change closes, in at most about 40 lines. When no area fits, make the folder and add its line under Areas.

```md
---
start: now | when <each event that would start it> | ask <question for the user>
from: <session folder, or YYYY-MM-DD and the place where it was found>
---

# <the problem or the wanted change, as a sentence>

<What is wrong or missing, where (path and symbol), and the fix when it is known.>
```

- `now` means that an agent can finish the item from this file alone: it says what and where, and no decision is open.
- `start:` and `from:` take one line each, and no other line of the file begins with `start:`, `from:` or `declined:`.
- The slug says the problem in a few kebab-case words. No other item has it, also not in `declined/`, and it never changes. An ID that code or a document already uses stands first in it. Name an item by its slug: its path changes.

When the area then holds more than 40 items, tell the user to run `/tidy-backlog {area}`.

## Start and close

- **Work starts in a session folder:** move the file into a new folder, `{Y-m-d}-{slug}/`, as its `issue.md`, and correct its relative links. When that name is taken, add `-2`. When the user names a folder that exists, move the file there under its own name.
- **Work without a session folder:** delete the file when the fix is committed.
- **A ticket in an issue tracker takes the item over:** delete the file.
- **The user declines it:** move the file to `backlog/declined/`, and replace `start:` with `declined: <why, and what would reopen it>`.
- **Work stops before it is done:** write what is left as an item under the same slug, with the session folder in `from:`. The file in the session folder stays.

When an item is done, declined or taken over, also from a session folder, search `backlog/` for its slug. Give each item that waited for it a new `start:`.

When you commit your work, also commit the backlog files that you changed, by path, in the repository that holds `docs/process/`. Push nothing. Git finds only an item that was committed.

## Areas
