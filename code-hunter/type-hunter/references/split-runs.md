# Type Hunter — split runs

hunter-runs reads this file on every run that it handles. Readers and checkers read it in a split run.

## Phases

- Checkers run Phase 1 steps 5 and 6, Phase 3 and Phase 4. Step 5 reads the repository's policies; step 6 the version
  gates that an Action needs. Phase 3 searches `.` for each finding's own names. None of them restores a list, so
  checkers skip steps 1 to 4.

## Checker focus

For each finding, after the category's evidence bar:

1. A `Policy:` line (Phase 1 step 5) withdraws what it names.
2. The judgment of each loaded reference's Phase 4 block for the finding's language.

## Action checks

- The Action names the consolidation path or the replacement and what it removes. An Action that changes
  serialization or a published surface names the risk.
- The Action needs only version gates that the project meets (Phase 1 step 6); the language reference names what
  replaces an Action whose gate fails.
- On a generic alias, the Generics That Never Vary Action also carries the Alias vs Named Type Mechanics fix
  (**Within-skill precedence**).
- No wording passes when the category has no remedy at equal precision: a Duplicated Type Declarations finding with no
  consolidation path is dropped (its **Action:** rule).

## Join

- Precedence: Within-skill precedence.
- Duplicated Type Declarations: the Location lists the derived declaration and the source, those in other areas
  included, and the anchor is in the reader's area. Two copies then share their locations, and the merge's
  near-location rule joins them.
- Every other category: two findings that name the same declaration in their first field (the symbol, type, group,
  declaration or struct) are candidates for one.

## Scope lines

- Per unit: `Enumeration: searched … of {symbol}; …; set closed by {how}`.
- Per unit: `Limitation: {symbol} published from {entry point}; consumer set not closed`.
- Per unit: `Limitation: {symbol} — {what could not be verified}`.
- Per unit: `Policy: "{quoted instruction}" — withdraws {category} at {sites}`.

## Default shape

one reader
