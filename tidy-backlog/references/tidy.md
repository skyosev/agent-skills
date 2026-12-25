# The tidy

The tidy brings items in the old form into files of their own. The old form is a file that holds several items, or a **stray**: an item that somebody added to a tidied `BACKLOG.md`. When there are only strays, take only them: the item files, the lines of the areas and the notes stay as they are.

`R` is the folder of the run, as an absolute path. Set it in each command block, beside `P` and `B`. First look for a run that is not finished: its `items.tsv` has no commit yet.

```sh
git -C "$P" status --porcelain --untracked-files=all -- '*-tidy-backlog*/items.tsv'
```

**It prints nothing:** `R` is `$P/{today}-tidy-backlog`. When that folder exists, it belongs to other work: take `{today}-tidy-backlog-2`, or the next number that is free.

**It prints a path:** `R` is that folder. The path starts at the root of the repository, which can lie above `$P`. Its rows are hours of work, so do not scan again. The file `apply.txt` in it says where you go on:

- **It is missing, or has no `file:` line:** nothing is written yet. When `$R/parts/` exists, go on with step 3, and keep the areas that `plan.md` has. Otherwise go on with step 6.
- **It has `file:` lines, and its last line is not `done`:** `apply` stopped after the user confirmed. Go on with point 1 of step 8.
- **Its last line is `done`:** the items are in their files. Go on in step 8 with the links that `apply.txt` names, and do there only what is still missing: a file can have the text of another session by now, and that text stays.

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

```sh
mkdir -p "$R/parts" && $B scan "$P" "$R/items.tsv" > "$R/parts/scan.txt"
```

It writes a row for each item and for each heading. `scan.txt` holds its remarks about the text that needs a decision.

## 3. Choose the areas and divide the list

Read [`fill-rows.md`](fill-rows.md): it holds the rules for a row.

1. Choose the areas from the titles in `items.tsv`. Do not read the backlog itself. No area gets more than 40 items, and none is named `declined`. Write each one into `$R/plan.md` as ``- `{area}`: {what it holds}``.
2. Print the parts. Each line is a range of rows, and part 1 goes to `$R/parts/01.tsv`:

   ```sh
   awk -F'\t' 'NR == 2 {first = 2} NR > 2 && $4 == "structure" && NR >= first + 80 {print first "-" NR - 1; first = NR} END {print first "-" NR}' "$R/items.tsv"
   ```

A part without a file is open. When two or more parts are open and you can start sub-agents, show the user the areas and the number of rows and of open parts. Ask who fills them, and stop:

1. One sub-agent for each part, all at once, on a cheaper model of your family at high effort: Sonnet, when you are Opus or Fable. Recommend this one. When your tool takes no model, or you are the cheaper model yourself, say that the sub-agents run on your model.
2. You alone, one part after the other.

Otherwise, fill the parts yourself.

## 4. Fill the parts

**Sub-agents:** start all of them in one message, each with this prompt and nothing else. Pass `model` and `effort` in the call, because a setting of the user can choose others.

```text
Read <absolute path of fill-rows.md> and follow it.
P=<absolute path>
R=<absolute path>
Rows: 86-166
Write: <R>/parts/02.tsv
```

When a sub-agent ends without its file, fill that part yourself.

**Alone:** follow `fill-rows.md` for each open part, and save its file before you read the next part.

## 5. Judge and join

When each part has its file, correct these rows in the files of the parts:

- **A row that drops, declines or covers an item:** read its text in the old backlog. When the text does not support the row, make it an open item again.
- **A row without a target:** give it an area, a new one when no other fits.
- **An area with more than 40 items:** split it.

Then join the files:

```sh
{ head -1 "$R/items.tsv"; awk 1 "$R"/parts/*.tsv; } > "$R/joined.tsv" && mv "$R/joined.tsv" "$R/items.tsv" && rm -r "$R/parts"
```

## 6. Check

Run `$B check "$P" "$R/items.tsv"` and correct the rows until it ends with exit 0.

A `no file:` line names text that would leave the backlog, because no item takes it. Add these lines to the last column of each item that needs them, and run `check` again. `check` ends with exit 0 also while it prints such lines, so what it still names goes into section 2 of the plan.

## 7. Write the plan and stop

Search the main repository for mentions of the old backlog: `git grep -ni backlog -- . ':!docs/process' ':!vendor'`. Leave out a line that does not mean this backlog. Then write `$R/plan.md` with these sections, and leave out a section without content:

1. The areas, each with its count of items and of `now`, `when` and `ask`.
2. The items that are dropped, each with its reason, and the number of `structure` rows. Also each text that `no file:` still names, with the reason why no item gets it. For a note of section 4, that is the reason.
3. The declined items.
4. The notes for the whole backlog, which go under `## Notes`.
5. The mentions outside `docs/process/`, each with the slug that belongs there.
6. The branches of step 1.
7. The decisions that are open, each with your recommendation.
8. The commit: its repository and its branch.

Show the areas, the dropped items, the text that `no file:` still names and the decisions in the chat, and stop.

## 8. Carry it out

The user confirms the rows from which the plan was written. When a row changes after that, other than as the user said, show that row and ask again. When the user joins two items, the `start:` of the one that stays follows `fill-rows.md`. After each change of a row, run `check` again before `apply`. When it prints a new `no file:` line, show it to the user and wait for the answer: this text would leave the backlog. When `check` refuses because the backlog changed, move `items.tsv` aside, scan again with `$B scan "$P" "$R/items.tsv"`, carry the rows over, and show the user what is new.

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
     printf '%s\n' BACKLOG.md "$R/items.tsv" "$R/plan.md" <each file of point 3>
   } | sort -u > "$R/commit.txt"
   git update-index --add --remove --stdin < "$R/commit.txt" &&
     git --literal-pathspecs commit -m "<message>" --pathspec-from-file="$R/commit.txt" &&
     rm "$R/apply.txt" "$R/commit.txt"
   ```
