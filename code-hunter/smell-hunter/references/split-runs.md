# Smell Hunter — split runs

hunter-runs reads this file on every run that it handles. Readers and checkers read it in a split run.

## Phases

- Checkers run Phase 1 step 5, Phase 3 for the Feature Envy and Data Clumps findings, and Phase 5. They also read
  `references/history.md`.
- Phase 4 runs in every reader, once per reader. Where `references/history.md` restores `<run>/scope.txt`, a reader
  restores `<snap>/whole-scope.txt`, the whole-scope manifest: every reader then sees the same commits as a
  one-reader run. A reader anchors a Shotgun Surgery finding only in its own area.
- Plan line: `Repeats    in every reader: the git history of the whole scope (Phase 4)`

## Checker focus

For each finding, after the category's evidence bar:

1. The **Reporting gate.**
2. Feature Envy: count the Own/Foreign members again. Data Clumps: count the parameters of every signature again.
3. Shotgun Surgery: each cited commit exists (`git show --name-only <hash>`) and touches the folders that its
   **Areas touched:** field names.

## Action checks

The Action of the finding's category in What to Hunt, in the remedy words of the file's language reference.

## Join

- Precedence: Within-skill precedence.
- Data Clumps: the Location lists every signature of the clump, those in other areas included, and the anchor is in
  the reader's area. Two copies of one clump then share their locations, and the merge's near-location rule joins
  them.
- Shotgun Surgery: two findings that cite a common commit are candidates for one. Join them when they name the same
  concept: one commit can carry two concepts.

## Default shape

one reader
