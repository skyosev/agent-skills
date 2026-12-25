# The tidy

The tidy brings items in the old form into files of their own. The old form is a file that holds several items, or a **stray**: an item that somebody added to a tidied `BACKLOG.md`. When there are only strays, take only them: the item files, the lines of the areas and the notes stay as they are.

`R` is the folder of the run, as an absolute path. Set it in each command block, beside `P` and `B`. First look for a run that is not finished: its `items.tsv` has no commit yet.

```sh
git -C "$P" status --porcelain --untracked-files=all -- '*-tidy-backlog*/items.tsv'
```

**It prints nothing:** `R` is `$P/{today}-tidy-backlog`. When that folder exists, it belongs to other work: take `{today}-tidy-backlog-2`, or the next number that is free.

**It prints a path:** `R` is that folder. The path starts at the root of the repository, which can lie above `$P`. Its rows are hours of work, so do not scan again. The file `apply.txt` in it says where you go on:

- **It is missing, or has no `file:` line:** nothing is written yet. Go on with step 3.
- **It has `file:` lines, and its last line is not `done`:** `apply` stopped after the user confirmed. Go on with point 1 of step 6.
- **Its last line is `done`:** the items are in their files. Go on in step 6 with the links that `apply.txt` names, and do there only what is still missing: a file can have the text of another session by now, and that text stays.

## 1. List the branches

A branch that changed the backlog gets merge conflicts after the tidy.

```sh
for b in $(git -C "$P" for-each-ref --format='%(refname:short)' refs/heads); do
  base=$(git -C "$P" merge-base HEAD "$b") || continue
  git -C "$P" diff --stat "$base" "$b" -- BACKLOG.md backlog | sed "s|^|$b:|"
done
```

Each branch that prints a line is a decision for the plan: merge it first, or tidy its lines as strays after its merge.

## 2. Scan

Run `mkdir -p "$R" && $B scan "$P" "$R/items.tsv"`. It writes a row for each item and for each heading. Two kinds of line in its output need you:

- `group:` is a `###` heading with two or more bullets that start with a bold title. The rows take each bullet as an item. When the section is one item, replace its rows with one row for all its lines. Its last column keeps the introduction lines that stand above the section.
- `no item:` is text that belongs to no item. Add its lines to the last column of each item that needs them, or give them a row of their own: an item, or `-` with `structure`.

## 3. Fill the rows

The first line of `items.tsv` holds the commit for which the rows are true. A tab stands between the columns:

| Column | Value |
|---|---|
| source, lines | as `scan` wrote them |
| target | `{area}/{slug}.md`, `declined/{slug}.md`, or `-` for a row that writes no file |
| state | the text after `start:`. In a `declined/` row: why, and what would reopen it. In a `-` row: `structure`, or `done:`, `covered:` or `unwanted:` with the reason |
| from | the session folder that the item comes from, which its heading or its introduction names. Without one: the date and the place where it was found |
| title | the problem or the wanted change, as a sentence |
| other lines | the introduction that `scan` wrote for the item: keep it. A row that takes the text of a `covered:` row also takes the introduction of that row. Add what else the item needs, in the form `7,19-21`. Several items can name the same lines |

```text
BACKLOG.md	212-214	checkout/voucher-code-is-case-sensitive.md	when a customer reports a refused voucher, or the lookup by `vouchers.code` changes	2026-03-10-shop-88-vouchers	The checkout refuses a voucher code in lower case	198
BACKLOG.md	305-311	search/results-ignore-stock.md	when a search returns more than one page, or a customer orders a sold-out product	2026-03-24-product-search	Show products in stock first in the search results	301-303
BACKLOG.md	420-426	-	done: removed in SHOP-41
```

- **Area:** the part of the system that the item is about, not its state and not the plan it comes from. No area gets more than 40 items, and none is named `declined`.
- **Slug:** the problem in a few kebab-case words. An ID that code or a document already uses stands first in it: `w47-top-corner-notches-rejected`.
- **`start:`** comes from the text of the item. Do not check the code: the review of the area does that later.
  - The text names an event: `when`, with every event that it names.
  - The text leaves a choice open, or does not say enough to act: `ask`, with the question.
  - Otherwise: `now`. A missing start condition alone is no reason for a question.
- **An item leaves only with the user's consent.** Drop an item only when its own text says that it is done, or that another one covers it. An idea that the backlog rejects goes to `declined/`. When the text says that a code comment already holds the item, the user decides in the plan: move it or drop it. Until then, its row has what you recommend. An item that only the user drops has the state `unwanted:` with the reason.

Fill a large backlog file by file. The rows stay in `items.tsv`, so a new session can go on.

## 4. Check

Run `$B check "$P" "$R/items.tsv"` and correct the rows until it ends with exit 0.

A `no file:` line names text that would leave the backlog, because no item takes it. Add these lines to the last column of each item that needs them, and run `check` again. `check` ends with exit 0 also while it prints such lines, so what it still names goes into part 2 of the plan.

## 5. Write the plan and stop

Search the main repository for mentions of the old backlog: `git grep -ni backlog -- . ':!docs/process' ':!vendor'`. Leave out a line that does not mean this backlog. Then write `$R/plan.md` with these parts, and leave out a part without content:

1. The areas, each with its count of items and of `now`, `when` and `ask`.
2. The items that are dropped, each with its reason, and the number of `structure` rows. Also each text that `no file:` still names, with the reason why no item gets it. For a note of part 4, that is the reason.
3. The declined items.
4. The notes for the whole backlog, which go under `## Notes`.
5. The mentions outside `docs/process/`, each with the slug that belongs there.
6. The branches of step 1.
7. The decisions that are open, each with your recommendation.
8. The commit: its repository and its branch.

Show the areas, the dropped items, the text that `no file:` still names and the decisions in the chat, and stop.

## 6. Carry it out

The user confirms the rows from which the plan was written. When a row changes after that, other than as the user said, show that row and ask again. After each change of a row, run `check` again before `apply`, and show the user each new `no file:` line. When `check` refuses because the backlog changed, move `items.tsv` aside, scan again, carry the rows over, and show the user what is new.

1. Run `apply`, and correct each link that a `link:` line names:

   ```sh
   $B apply "$P" "$R/items.tsv" >> "$R/apply.txt"; echo "exit $?"; grep '^link' "$R/apply.txt"
   ```

   Its last line is `done`. When it stopped before that, remove the cause and run it again: it ends in the same state. When a row must change after the stop, first take back what `apply` wrote for the old row: its item file, and each file whose link names that item, when corrected links are its only change. Restore a file that `HEAD` has, and delete a new one. Also delete the `file:` line of the old item file in `apply.txt`. When `apply` then refuses a file, somebody changed that file after the stop. Show the user the change, and leave the file as it is until they decide.
2. Complete `BACKLOG.md`, which has the text of the template now: a line ``- `{area}`: {what it holds}`` for each area, then `## Notes` with the notes for the whole backlog, when there are any. After a run that took only strays, add only a line for each new area.
3. Write the mentions outside `docs/process/` as one new item with `start: now` and the folder of the run in `from:`. It lists each place with the slug to put there. When `docs/process/README.md` names the old backlog, correct it in place. When it has a change without a commit, leave it and tell the user.
4. Run `$B status "$P"`. It must end with exit 0.
5. Commit the files of the run, and name each one. The folder `backlog/` is no path for this commit, because another session can have a staged item there. When the commit fails, correct the cause and run the block again.

   ```sh
   cd "$P"
   { sed -n 's/^file: //p' "$R/apply.txt"
     printf '%s\n' BACKLOG.md "$R/items.tsv" "$R/plan.md" <each file of step 3>
   } | sort -u > "$R/commit.txt"
   git update-index --add --remove --stdin < "$R/commit.txt" &&
     git --literal-pathspecs commit -m "<message>" --pathspec-from-file="$R/commit.txt" &&
     rm "$R/apply.txt" "$R/commit.txt"
   ```
