# Slop Hunter — split runs

hunter-runs reads this file on every run that it handles. Readers and checkers read it in a split run.

## Phases

- Checkers run Phase 1 step 5, the convention baseline, for the files of their findings, and Phase 3. Neither
  restores a list, so checkers skip steps 1 to 4.

## Checker focus

For each finding, after the category's evidence bar:

1. In a diff, the change added the text (Core Principles 1). Text that the change did not add is dropped as
   pre-existing.
2. The judgment of the loaded reference's Phase 3 block for the finding's language.

## Action checks

- An Action that strips a Python docstring that is the body's only statement left puts `pass` in its place.
- An Unnecessary Error Wrapping Action that keeps a wrap uses the project's wrapping library.
- Some wording always passes: a checker fixes the Action and never drops a finding for it.

## Action pairs

When the Action of one finding deletes whole lines or a whole comment, and a finding from another report cites text
inside them, the other finding goes (**Deleted text gets one finding.**).

## Join

- Precedence: Within-skill routing.
- Style Drift: two findings that name the same convention and the same pattern are candidates for one.

## Scope lines

- Per unit: `baseline uncertain: <concern>`.

## Default shape

one reader
