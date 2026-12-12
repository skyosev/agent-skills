# Exception Hunter — split runs

hunter-runs reads this file on every run that it handles. Readers and checkers read it in a split run.

## Phases

- Checkers run Phase 1 steps 5 and 6, Phase 3 and Phase 4. Step 5 records the language versions, the transport
  boundaries and the tracker that Phase 4 and the Actions read; step 6 reads the repository's error policy. Neither
  restores a list, so checkers skip steps 1 to 4.
- Phase 1 step 5 records the transport boundaries and the non-request entry points of the whole repository, in every
  reader. Plan line:
  `Repeats    in every reader: the transport boundaries and non-request entry points (Phase 1 step 5)`

## Checker focus

For each finding, after the category's evidence bar:

1. The repository policy (Phase 1 step 6): a policy that withdraws the pattern at the finding's site drops it, except
   a panic that external input reaches (Panic and Exit Misuse).
2. The questions of each loaded reference's Phase 4 block that the finding's form raises.

## Action checks

- The remedy is one that the recorded language version supports (the language reference's version gates). With the
  version `unknown`, the Action names the version that the remedy needs.
- When a rule of the within-skill routing gives the finding a second claim, the Action covers it: rule 3 moves the
  translation into the adapter, rule 4 adds the input, rule 8 logs the error with its stack, and rule 10 keeps the
  cause.
- Some wording always passes: the category's Action, in a form that the recorded version supports. A checker fixes
  the Action and never drops a finding for it.

## Join

- Precedence: Within-skill routing.
- Unmatchable Failures and Untranslated Boundary Errors: the Location lists each site that the fields name (the
  failure site and the consumer; the failure's origin and its boundary or entry point), those in other areas
  included, and the anchor is in the reader's area. Two copies of one defect then share locations, and the merge's
  near-location rule joins them.

## Scope lines

- Per entry: `Language versions: …`.
- Per entry: `Transport boundaries: …`, one entry per framework: a reader records the frameworks of its area's
  languages.
- Once: `Tracker: …`, the Sentry setup of the repository. A reader with no TypeScript file writes none.
- Per unit: `Policy: "{quoted instruction}" — withdraws {category} at {sites}`.

## Default shape

one reader
