# Simplicity Hunter — split runs

hunter-runs reads this file on every run that it handles. Readers and checkers read it in a split run.

## Phases

- Checkers run Phase 1 step 5 and Phase 5. Step 5 reads the repository instructions, which the exclusion
  **Complexity documented as intentional** uses. Neither restores a list, so checkers skip steps 1 to 4.
- In path and codebase scope, Phase 4 scans `.` in every reader. Plan line, in path and codebase scope only (in a
  diff, Phase 4 is skipped):
  `Repeats    in every reader: the Coexisting Generations scans of the whole repository (Phase 4)`. This line is new
  in simplicity-hunter's plan; its findings do not change.

## Checker focus

For each finding, after the category's evidence bar:

1. The **Reporting gate.** For a consolidation, Duplication rule 2 in full: count the lines before and after the
   Action, count the concepts, and check for one stable behavior.
2. The claim under the **Contracts:** clause of **Behavior parity**: every direct caller, tests included, defines the
   contract.

## Action checks

- Phase 5's **Remedy check** (Reuses, Shared locals, Call sites, Lost callers), with one `rg` per name that the Action
  deletes or renames, and **Behavior parity**. A **Parity shown** part must hold for the inputs it names.
- An output, error or value that changes and that the Action does not name under **Changes** is a flaw of the
  Action.
- When no wording of the Action keeps parity or names what changes, the finding is dropped under **Behavior
  parity**: "the Action says what changes, or the finding is dropped". A checker tries a fix first.

## Action pairs

When findings from two reports change the same function, open the function and judge the two Actions together: one
must not undo the other (Duplication, rule 2).

## Join

- Precedence: Within-skill precedence.
- Two findings that name the same dependency (Replaceable dependency) are candidates for one, wherever they anchor.
- Coexisting Generations: the Location lists every stratum (report-format.md), those in other areas included, with
  the anchor in the reader's area. Two copies then share their locations, and the merge's near-location rule joins
  them.

## Scope lines

- Once: `Coexisting generations: skipped — requires codebase or path scope`. Every reader of a diff writes it.
- Per unit: `Limitation: {unit} open; {the signal that opened it}; consumer set not closed`.
- Counted: `Duplication coverage: {searched} of {total} seed functions searched`.
- Counted: `not read in full: {n} files`.

## Reader rules

- When every eligible file of the area is a test file, Phase 3 has no seeds. Record
  `Duplication coverage: 0 of 0 seed functions searched` and skip Phase 3.
