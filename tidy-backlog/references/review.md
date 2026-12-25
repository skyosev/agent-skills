# The review of one area

The review checks each item of one area against the code and closes what is done. It changes nothing before the user confirms. Its table stays in the chat, because the commit is the record.

## 1. Fix what you compare

- **The area.** When the arguments name none, show the table of `status`, recommend the area with the most items, ask, and stop.
- **The branch.** `git -C <repository> rev-parse --abbrev-ref origin/HEAD` names the default branch, as it was last fetched. Do not fetch. When there is no `origin/HEAD`, ask which branch counts, and stop.
- **The commits.** Keep the short commit of that branch and the one of the process repository. The name of the branch and both commits stand above the table.
- **The rules.** Compare the part above `## Areas` with the template. A difference gives the row `rules` in the table:

  ```sh
  diff <(sed '/^## Areas/,$d' "$P/BACKLOG.md") <(sed '/^## Areas/,$d' <this skill's directory>/assets/BACKLOG.md)
  ```

- **The faults.** Each `fault:` line of `status`, in any area, gives a row.

## 2. Check each item

Read the file, and check each claim that it makes. Run each git command of this section with `git -C <root of the repository>`: in another folder, `git grep` finds nothing and gives no error.

- **Code and merges:** only the default branch counts, not the files that are checked out. Read it with `git show <branch>:<path>`, `git grep <symbol> <branch>` and `git log <branch> -S'<symbol>'`. A merge has happened when `git merge-base --is-ancestor <commit> <branch>` ends with exit 0. Judge the whole path that the item is about, with its tests, and not only the line that it names.
- **A fix on another branch** is a note below the table, with its commit and its branch, and the item stays. When this branch lacks a symbol that the item names, `git log --all --oneline -S'<symbol>'` finds the commit that brings it, and `git branch -a --contains <commit>` its branch.
- **An event outside the code,** such as a request from a customer, has happened when the user says so, or when a ticket or a document in `docs/process/` shows it. Without that, the item waits on.
- **An item in a session folder** has started. It is done only when the default branch shows it, and an item that waits for it waits on until then.
- **When you are not sure, the item stays,** and you propose no change for it.

## 3. Show the table and stop

Each item that needs a change has one row, with the slug, the change and the reason. Number the rows. A new `start:` that only follows from another row is part of that row. Below the table stands the number of items that need no change.

| Change | When | The row also names |
|---|---|---|
| close | the default branch shows that it is done | the commit and the place |
| start now | its event has happened, or nothing holds it any more | what happened |
| drop | a code comment or a ticket holds it already, or nobody would miss it | which of these, and where |
| decline | the user does not want it, and somebody could propose it again | what would reopen it |
| merge | another item covers it | that item, and the text that it gets from this one |
| split | it holds several items, or a design | the new slugs, or the session folder |
| correct | a path, a symbol or a sentence is out of date, or repeats `start:` | the text that replaces it |
| rules | the rules differ from the template | the lines that go and the lines that come |

Each row that takes a sentence out of an item, also `start now`, shows that sentence in full. This is not for an item that is closed or dropped, and not for a sentence that only moves to another item or to the session folder. A sentence goes only when it is false, when it only says why the item waited and that wait is over, or when `start:` or another item says all of it. When a part of it is true and stands nowhere else, that part stays, or moves with a `merge` or a `split`.

A row that closes, drops, declines, merges or splits an item also names each item that waits for it, in every area, with its new `start:`. Search `backlog/` for the slug to find them.

Each row stands alone, because the user can confirm one without the others. When two rows change the same file, each one says so, and gives the text that holds when only this row is carried out. Changes that cannot stand alone are one row.

Below the table:

- the notes on fixes that stand on another branch;
- the question of each `start: ask` item, with your recommendation;
- when the area holds more than 40 items after these changes: how to split it by subject.

Then ask which rows to carry out, all or by number, and stop.

## 4. Carry it out

An answer to a question, and a yes to the split of the area, count as confirmed rows. The answer to a question goes into the text of its item, which gets its new `start:` or moves to `declined/`.

1. Another session can have worked since the table. List each backlog file that is not as it was in the commit of the process repository above the table, also a new, a staged and an untracked one:

   ```sh
   git -C "$P" diff --no-renames --name-only <commit> -- BACKLOG.md backlog
   git -C "$P" status --porcelain --untracked-files=all --ignored -- BACKLOG.md backlog
   ```

   A confirmed row is out of date when the row reads, writes or deletes a file of this list, or when such a file names the slug of the row. When the default branch has another commit than the one above the table, check each `close`, `start now` and `drop` row again on the new commit. Do not carry out a row that is out of date.
2. Carry out the other rows by the rules in `BACKLOG.md`: a closed, dropped or merged item is deleted, a declined one moves to `declined/`, and each item that waited gets its new `start:`. A file that several rows change gets the changes of the rows that you carry out, and of no other: an item that waits for two items keeps the one that is still open in its `start:`. The row `rules` replaces only the part above `## Areas`. A split item keeps its file and its slug for one part, and each other part becomes a new item. A design goes into the session folder, and the item stays in `backlog/` with a link to it.
3. Run `$B status "$P"`. No row that you carried out leaves or causes a fault. Leave every other fault as it is, and name it to the user.
4. Commit by path, and name each file that these rows wrote or deleted. The folder `backlog/` is no path for this commit. This command also takes new, deleted and moved files: `git -C "$P" update-index --add --remove -- <files> && git -C "$P" commit -m "<message>" -- <files>`. The message names each slug that left, so that a search of the log finds it.
5. Show each row that was out of date again, with its new text, below the commits that the two repositories have now. The next confirmation is compared with these. When a file of the row has a change without a commit, name the file: the row waits until somebody commits it.
