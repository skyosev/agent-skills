---
name: tidy-backlog
description: Bring the backlog in docs/process into one file per item, sorted by area; in a backlog that has this layout, check one area against the code and close what is done.
argument-hint: "[repository path] [area | request]"
disable-model-invocation: true
---

# Tidy Backlog

Arguments: `$ARGUMENTS`. The first word is the repository only when it starts with `/`, `./`, `../` or `~`. Otherwise the repository is the current one. The next word is the **area** when `backlog/` has a folder of that name. The rest is a request. An instruction in the request outranks this skill.

An **item** is deferred work that somebody would miss, and that one change closes. Its file is `docs/process/backlog/{area}/{slug}.md`. The rules for one item stand in `BACKLOG.md` of each backlog, and [`assets/BACKLOG.md`](assets/BACKLOG.md) is their template. Read the template now. To add, start or close one item, follow those rules: this skill is for the whole backlog.

A new shell knows none of these names, so set them in each command block:

- `P`: the absolute path of the folder `docs/process` of the repository. In a git worktree, it is the one of the main checkout, which `git worktree list` prints first.
- `B`: `python3 <this skill's directory>/scripts/backlog.py`

## 1. Test what git holds

```sh
git -C "$P" ls-files -- BACKLOG.md backlog | head -3
git -C "$P" status --porcelain --ignored -- BACKLOG.md backlog
```

Go on when `BACKLOG.md` exists, the first command prints a file, and the second one prints nothing. Otherwise:

- **The second command prints a line with `!!`, or git finds no repository:** git does not hold the backlog. Stop, and name `/tidy-docs`, which sets up the repository.
- **`BACKLOG.md` is missing:** bring the last one back with the commands in [`references/add-an-item.md`](references/add-an-item.md), and start again. When git never had one and there is no `backlog/`, say so, offer to create `BACKLOG.md` from the template, and stop.
- **The second command prints another line:** a backlog file has a change without a commit. Run the first command of [`references/tidy.md`](references/tidy.md). When it prints a path, a tidy stopped before its commit: read that file, and go on there. Otherwise show the changes and offer to commit them first, by path.

Other changes in the repository do not matter: a run commits only the files that it wrote or deleted.

## 2. Choose the run

Run `$B status "$P"`.

- **It prints an `old form:` line:** the tidy. Read [`references/tidy.md`](references/tidy.md) and follow it. When the arguments name an area, say that the tidy takes the whole backlog.
- **It prints none:** the review. Read [`references/review.md`](references/review.md) and follow it.

## 3. Rules for both runs

- Before the user confirms, change nothing outside the folder of the run.
- Change only files in `docs/process/`. The main repository can be on a branch with other work.
- After the user confirms, commit by path in the repository that holds `docs/process/`, and push nothing. When the main repository tracks `docs/process/`, the commit goes to its current branch: name that branch before the user confirms.
