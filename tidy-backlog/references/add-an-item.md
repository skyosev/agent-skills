# Add an item to a backlog

Read this when your skill puts deferred work into a backlog. `P` is the folder above the session folders, such as `docs/process`. It holds `BACKLOG.md`, or will hold it. In a git worktree without this folder, `P` is the one of the main checkout, which `git worktree list` prints first: a folder that you make in the worktree is deleted with it. Take the row that fits:

| `BACKLOG.md` in `P` | What you do |
|---|---|
| has the heading `## Areas`, and not only as a line in a code fence | The backlog is tidied. Read the file in full and follow its section Add: one file for each item. In `BACKLOG.md` itself you add only the line of a new area. Leave an item in the old form that you find there to the next `/tidy-backlog`. |
| does not have it | The backlog is not tidied. Add the item to `BACKLOG.md` in the form of the items there. |
| is missing | Bring the last one back with the commands below, say so in your report, and take the row that fits it. |
| is missing, and git never had one | Without a `backlog/` beside it, copy [`assets/BACKLOG.md`](../assets/BACKLOG.md) of this skill to `P`: then the first row holds. With one, start the file with `# Backlog`: then the second row holds. |

```sh
: "${P:?set P to the absolute path of that folder}"
last=$(git -C "$P" rev-list -1 HEAD -- BACKLOG.md); echo "last commit: ${last:-none}"
if [ -n "$last" ]; then
  git -C "$P" cat-file -e "$last:./BACKLOG.md" 2> /dev/null || last="$last^"   # it deleted the file
  git -C "$P" restore --source="$last" --staged --worktree -- BACKLOG.md
fi
```

- **It prints a commit:** git has the file. When the `restore` fails, for example at an `index.lock` of another session, add nothing, and show the error to the user. A new file would hide every item of the old one.
- **It prints `none`:** git never had one. That also holds when git says that there is no repository or no commit yet. When git cannot change to a folder that should exist, the path in `P` is wrong: correct it, and run the commands again.

A skill that only plans changes no code. So it adds an item also for a fix that is shorter than the item.
