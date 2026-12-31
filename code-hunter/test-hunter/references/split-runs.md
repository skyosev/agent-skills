# Test Hunter — split runs

hunter-runs reads this file on every run that it handles. Readers and checkers read it in a split run.

## Phases

- Checkers run Phase 1 steps 1 to 6, Phase 3 and Phase 4 for the units and tests that a finding names, and Phase 6.
  Step 5 records the versions that gate a signal; step 6 restores the production lists that step 4 writes, and names
  the critical code that sets a finding's Severity and Impact. Phase 3 finds the tests that a Test search field
  records; Phase 4 reads the merge base that a Weakened in diff finding cites.
- Phase 3's search for the tests of each unit runs over the whole repository in every reader, so a test in another
  area counts as coverage. Plan line:
  `Repeats    in every reader: the search of the whole repository for the tests of each unit (Phase 3)`

## Checker focus

For each finding, after the category's evidence bar:

1. The gated signals of the loaded reference: a signal whose gate neither a version nor a range decides is skipped.
2. Severity: the ceiling is High, and High needs a behavior of critical code that no test protects, or a flaky test
   on critical code with a retry aimed at it.
3. **Evidence required.** (Operating Constraints): a consequence names the reader at `file:line` that turns the wrong
   value into it, and a claim about other tests names the search for them.

## Action checks

- The Action names the test to add, rewrite or delete, and the defect it catches or the drift it prevents.
- **Proposed assertions are worked.** (Operating Constraints): the expected value comes from an independent oracle,
  worked through the code for the test's input, or the Action says `value not worked`.
- A Coverage Gaps Action names no production change. A suspected production defect is named by its cause and its
  effect.
- Some wording always passes: every category has a remedy. A checker fixes the Action and never drops a finding for
  it.

## Action pairs

Findings that delete tests of one unit are one group, also when the tests are in different files. Take the whole group,
from every report and never two at a time, with the deletions that a diff already made. When it leaves no test that runs
a unit with logic of its own, keep one (Brittle Tests, Action): take that test out of the Action that deletes it. A
finding that deletes nothing else goes.

## Join

- Precedence: Within-skill routing.
- Judge each construct once (`references/merge-runs.md`, rule 3): when two copies judge one construct differently (a
  cast as a double, and as data), the merge decides once and applies the decision to both findings.
- A sibling in another area joins a finding's Location marked `(context)`, and a Test Setup Duplication finding lists
  every copy in the repository. Two copies then share their locations, and the merge's near-location rule joins them.

## Scope lines

- Per entry: `Test framework: …` and `Doubles: …`, one entry per language.
- Per entry: `Type-check of tests: …`, one entry per group of test files.
- Per entry: `<framework> version: unknown — skipped: …`, one entry per framework.
- Counted: `Critical units: {count} — {names}`. Step 6 builds it from the area's production files.
- Once: `Test execution: not requested`. A split run never executes tests.
- Per entry: `no tests found: <lang>`, one entry per language.
- Per unit: `unresolved coverage: {unit} — {reason}`.
- Per unit: `collection not resolved: …` and `type-check of tests not resolved: …`. Each names the area's files.
- Counted: `unbound doubles without drift: {n} files — {dir} ({n}), …`, from the area's test files.
- Per entry: `contracts read: {package} ({file opened}), …` and `contract not read: {package} — {what is missing}`, one
  entry per package.
- Per unit: `suite-wide retry: {setting} at {file:line}`.
- Counted: `not assessed: {n} tests, {m} units — context budget`.

`Paths changed by the test run`, `Failed tests` and `coverage profile not used` follow a test run, which a split run
never has.

## Recommendation entries

- Coverage. Its condition: no command or configuration in the repository collects coverage. It names a coverage tool
  with branch counts for each language of the merged `Test framework` line. Readers supply nothing.

## Default shape

one reader

## Shape rules

- A request in the prompt to execute the tests, the request that Phase 5 reads, acts as the word `no agents`: the
  test suite runs once, in this session. Like `no agents`, it overrides `areas N`, `readers N` and the Codex words;
  `confirm` and `unattended` still apply.
