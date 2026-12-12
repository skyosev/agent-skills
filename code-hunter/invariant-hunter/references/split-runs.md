# Invariant Hunter — split runs

hunter-runs reads this file on every run that it handles. Readers and checkers read it in a split run.

## Phases

- Checkers run Phase 1 step 5, Phase 3, Phase 4 and Phase 5. Step 5 reads the repository instructions, whose
  policies Phase 5 checks. None of them restores a list, so checkers skip steps 1 to 4.

## Checker focus

For each finding, after the category's evidence bar:

1. The repository policy (Phase 1 step 5): a stated policy that sanctions the pattern drops the finding, except where
   the pattern is reachable from untrusted input.
2. The judgment of each loaded reference's Phase 5 block for the finding's language.

## Action checks

- The Action names its cascading effects: a removed fallback that trips `noUnusedParameters`, a required field that
  breaks a fixture.
- Some wording always passes: a checker that finds an effect that the Action leaves out fixes the Action.

## Join

- Precedence: Within-skill routing.
- Loose Optionality: a finding of another category that names the field of a Loose Optionality finding is a candidate
  for one with it. The Loose Optionality finding cites that consumer in its evidence (its **Action:** rule).
- Runtime Checks Promotable to Types: two findings that name the same invariant are candidates for one.
- Race Conditions: two findings that name the same shared state are candidates for one.

## Scope lines

- Per unit: `Policy: "{quoted instruction}" — withdraws {category} at {sites}`.
- Per unit: `Limitation: {type} in open unit {unit} permits omission of {field}; Loose Optionality withdrawn`.

## Default shape

one reader
