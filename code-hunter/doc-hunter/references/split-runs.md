# Doc Hunter — split runs

hunter-runs reads this file on every run that it handles. Readers and checkers read it in a split run.

## Phases

- Checkers run Phase 1 step 5, Phase 4 and Phase 5. Step 5 records the doc style that an Action's doc comment
  follows, the library status that Severity and the Caller evidence field read (a checker classifies only the
  finding's unit), and the history state that the Why-search reads. None of them restores a list, so checkers skip
  steps 1 to 4.

## Checker focus

For each finding, after the category's evidence bar:

1. In diff mode, the changed-line restriction of `references/diff-mode.md` (Phase 4 step 1).
2. The comment ownership rule and the category's **Ownership:** note: a finding that another hunter owns is handed
   off, not scored (Phase 4 step 3).
3. For a missing-why finding, the Why-search, steps 1 to 5 (Phase 5). A step from 1 to 4 that supplies what the
   finding lacks drops it; a commit message alone keeps it, and the Action quotes it with its hash.

## Action checks

- The Action names the text to add, correct or delete, or the name to change, and quotes only what the Why-search
  found: an invented regulation, cause, link or fixed version is a flaw of the Action.
- A name or a named constant comes before a comment wherever one can carry the point (the comment standard). A
  suggested comment carries constraints, not task history.
- Some wording always passes: when the Why-search found nothing, the Action is the question for the author. A checker
  fixes the Action and never drops a finding for it.

## Join

- Precedence: Within-skill routing.
- Every category: the Location lists each site that the fields name (Established at, Caller evidence, Contradicted
  at), those in other areas included, and the anchor is in the reader's area. Two copies of one defect then share
  locations, and the merge's near-location rule joins them.

## Scope lines

- Per entry: `Doc style: …`, one entry per language.
- Per entry: `Library units: …`, one entry per unit: a reader lists the units of its area.
- Once: `History: {full / shallow / unavailable}`, the state of the repository's git history.

## Default shape

one reader
