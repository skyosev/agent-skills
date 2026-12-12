# SOLID Hunter — split runs

hunter-runs reads this file on every run that it handles. Readers and checkers read it in a split run.

## Phases

- Checkers run Phase 1 steps 1 to 6, Phase 3 and Phase 4. Step 6 finds the composition roots with the language
  reference's nomination scan, which reads the eligible lists that step 4 writes.

## Checker focus

For each finding, after the category's evidence bar:

1. A `Policy:` line (Phase 1 step 5) withdraws the pattern that it names.

## Action checks

- The Action names what the change adds as well as what it removes.
- Rigid Extension Points: a registry or a dispatch table is the remedy only where the arms share one responsibility
  (**Registry gate.**), and the Action carries the openness evidence. Responsibility Sprawl: the Action carries the
  change scenario that crosses the actors. Concrete Dependency Chains: the Action states what the caller cannot
  control today.
- Some wording always passes: when no remedy's net benefit can be argued, the Action names the cost of the defect. A
  checker fixes the Action and never drops a finding for it.

## Action pairs

A Responsibility Sprawl finding and a Concrete Dependency Chains finding on one unit both stand, and each Action names
the other (**One site, one finding.**).

## Join

- Precedence: Within-skill routing — Broken Substitution vs Fat Interfaces.
- Rigid Extension Points: the Location lists every dispatch site, those in other areas included, and the anchor is in
  the reader's area. Two copies then share their locations, and the merge's near-location rule joins them.
- Fat Interfaces: two findings that name the same interface are candidates for one.

## Scope lines

- Per unit: `Architecture style: {struct-based / class-based / mixed / functional (limited findings)}`. A reader
  judges the style of its area's code.
- Per entry: `Composition roots: {list}`, one entry per root: the nomination scan reads the area's lists.
- Per unit: `Enumeration: searched … + consumers of {interface}; …`.
- Per unit: `Policy: "{quoted instruction}" — withdraws {category} at {sites}`.

## Default shape

one reader
