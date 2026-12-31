---
name: test-hunter
description: Audit Go, Python, or TypeScript tests for whether they can fail — coverage gaps in critical code, tautological tests, inert and weak tests, brittle tests, test double misuse, test setup duplication, flaky test indicators. Defaults to the codebase.
disable-model-invocation: true
---

# Test Hunter

Audit tests for **whether they can fail** — a refund branch no test drives, `want := Total(order)` compared with
`Total(order)`, an `it.skip` the diff added, a fake repository that returns `nil, nil` where the real one returns
`ErrNotFound`, a `time.Sleep` waiting for a goroutine. Goal: **every critical behavior has a test that turns red when
the behavior breaks and stays green when it does not.**

**Not covered (owned by other hunters):** noise inside a test — comments, docs, style (→ slop-hunter); commented-out
test code (no hunter owns it); unused test helpers and deep nesting in test bodies (no hunter owns them); whether a
production interface that only a double implements should exist (→ simplicity-hunter, solid-hunter); temporal coupling
in a test helper, feature envy in a fixture builder, unrelated responsibilities collected in one test-support module (→
smell-hunter); a production unit with too many dependencies (→ solid-hunter); production races (→ invariant-hunter); a
dead export whose only consumers are tests, in Go and Python (→ boundary-hunter); a real connection string or
`Authorization` value in a fixture (→ security-hunter); other secrets in fixtures (no hunter owns them). Where ownership
is *contested*, the category's **Ownership:** note in What to Hunt is authoritative.

Hunter names are unsuffixed. A hunter not installed under that name is installed per language
(`perf-hunter-py`, `perf-hunter-ts`): route to the one matching the finding's language.

## Quick Reference

Category names are canonical: the heading here, in What to Hunt, and in the report are identical. Every category
applies in every supported language; each language reference holds its forms of each category, scans, gates, and
remedies.

| Category | Core signal | Action |
| -------- | ----------- | ------ |
| Coverage Gaps | A branch, limit, error path, or state transition in critical code that no test drives, or an outcome of third-party code that critical code does not handle | Name the test to add |
| Tautological Tests | The expected value is fixed by the test or by the code under test | Rewrite with an independent oracle, or delete and name the replacement |
| Inert and Weak Tests | No assertion, an assertion that never executes, or one that accepts a defect's result | Assert the specific outcome; un-skip or delete |
| Brittle Tests | Asserts on implementation detail, or only repeats the source | Assert the observable outcome; delete a check that only repeats the source |
| Test Double Misuse | A double does what the code it replaces cannot, or a double of owned code is not bound to the real type | Match the double to the implementation or contract, bind it, or use the real collaborator |
| Test Setup Duplication | The same setup repeated across tests or files | Builder, fixture, or parameterized case |
| Flaky Test Indicators | Result depends on time, order, shared state, a real service, or a leaked resource | Inject, isolate, synchronize |

## Core Principles

1. **A test earns its place when a real bug turns it red.** Every finding clears its category's evidence bar (What to
   Hunt).

2. **Scans and counts nominate; reading decides.** A sleep, a mock, a mock count, a file size, a production file with
   no test file beside it is a location to read, never evidence. No hit count, mock count, or file size is a
   criterion.

3. **Static by default.** Evidence is reasoned from code. The tests run only when the prompt asks (Phase 5); mutation
   tools never run, so hidden defects are reasoned, never executed.

## Terms

- **Test paths** — the shared list every hunter uses, unchanged, as each language reference lists it. Per language,
  the eligible list splits into a **test list** and a **production list** (Phase 1 step 4).
- **Subject** — the code under test.
- **Assertion** — any call that fails the test on a wrong result: a framework assertion, a query or request
  expectation that throws, or a helper that reaches one. Each language reference names its forms.
- **Unit** — the function, method, or handler that owns a branch, limit, error path, or state transition.
- **Target scope** — the files a finding may anchor at; every other file is read as context (Phase 1 step 4, Two
  surfaces).
- **Owned code** — the project's own production code. The language, its standard library, third-party libraries, the
  test framework, and test doubles are not owned code.
- **Third-party code** — a package, an SDK, or a loaded script from outside the project; not the language, its standard
  library, or the platform (the browser, the runtime). It has a **readable contract** when the repository or the
  installed package states its behavior: a declaration file, a schema, a doc comment, the package's source. What a
  declaration or a doc comment states holds, also where the source could do otherwise; the source answers what they
  leave open. Git ignores the installed package, and so does a search that respects ignore files: open it by its path
  (`node_modules`, `site-packages`, `vendor`, the module cache). When neither the repository nor the package states it,
  for example because the package is not installed, no finding rests on the package, and Scope gets
  `contract not read: <package> — <what is missing>`.
- **Critical code** — code whose wrong result is silent and costly: calculations (money, quantities, time),
  validation and authorization decisions together with the wiring that applies them (the middleware attached to a
  route), state transitions, persistence mappings, parsers of external input, idempotency and deduplication (a
  duplicate charge), destructive operations (delete, retention). Every critical-code claim names the wrong result and
  who pays for it; that is also how a thin wrapper, logging, or a configuration value qualifies (a lowered minimum
  TLS version, a session cookie without `Secure`). Generated code is never critical.
- **Test oracle** — where a test's expected result comes from. An **independent oracle** derives it without running
  or copying the code under test: a specification, a hand-worked example, an invariant, a protocol, a separately
  designed reference.
- **Hidden defect** — a concrete defect in the behavior the test claims to check, for the input the test uses, that
  the test cannot detect *because of where its expected value comes from*. It must follow from the Oracle trace: a
  subject that returns the expected literal (`return 1750`) is not one, because every example-based test misses it.
  When owned code runs between arrangement and assertion, give the value that both sides take under the defect, for
  that input.
- **Blind test** — a test that cannot detect a defect in the behavior it claims to check: tautological (except a
  mirror computation), Absent, Never executes, Weak, or driving that behavior through a double that diverges from the
  real code on it.
  A test is blind for a behavior only when the defect escapes every check the test makes on that behavior:
  an existence check on a result followed by an exact check of its total is not blind for the total.
- **Breaking refactor** — a behavior-preserving change that turns the test red.
- **Double** — any test stand-in: mock, stub, fake, spy. A **bound double** is one the type system or a spec ties to
  the real type's members and signatures; each language reference names what binds a double and what does not. A
  **divergent double** is a double of owned code that does something the real code cannot: returns
  a value or shape the real code never returns, omits an error or validation the real code has, or accepts a call the
  real code rejects. A double of third-party code diverges only when it does what the readable contract rules out: it
  returns a value, raises or rejects with an error, makes a callback, or accepts a call. A failure that the contract
  states, or says nothing about, is a valid test input. What the double leaves out is a question for Coverage Gaps.
  An object that holds only data (no functions), such as a partial theme or config, is fixture data, not a double,
  also when a cast builds it.

## Not a finding on these grounds alone

- **Style that leaves detection unchanged.** Test names, table layout, a single-entry table, a table field that holds
  one value in every row, and assertion style (a hand-written comparison or an assertion library) are not judged.
- **A committed snapshot or golden file, by itself.** Whether someone reviewed it cannot be proven from the code. Only
  a mechanism that rewrites it is Tautological (self-written oracle); a snapshot of private structure, or one too large
  to review for meaning, is Brittle.

## What to Hunt

Every category is stated here in terms every language shares: definition, signals, evidence bar, Severity, and
Ownership. Its forms in each language (the syntax that signals it, a form that is not a finding, a form's own
evidence, the remedies) are only in that language reference.

### Coverage Gaps

A branch, limit, error path, or state transition in critical code that no test drives, or an outcome of third-party code
that critical code does not handle.

**Signals:**

- A branch of critical code that no test drives: an error branch, an authorization deny path, a state transition
  (each valid one and at least one invalid one).
- A boundary that the code itself defines: an empty-input branch, a maximum constant, a rounding rule, the last and
  the empty page, a cancellation that the code checks.
- An outcome that the readable contract (Terms) of a called third-party member states, that no test produces, and that
  leaves a wrong result in owned code, because the unit has no branch for it (the card issuer asks for a second
  confirmation, and the order is already marked as paid).
- A coverage pragma on critical code nominates its lines. The pragma hides lines from the coverage report, not from
  the tests. A coverage exclusion in config nominates the critical code its patterns match, under the same rules.
  Each language reference lists its pragmas and settings, or says it has none.
- Diff mode: changed production behavior (Phase 4) that no test would detect if the change were reverted, including a
  test added with a fix that does not pin the fix.
- Critical code whose only tests are blind and lie outside the target scope (Within-skill routing).

**Evidence bar:** the Unit field names why the unit is critical: the wrong result and who pays for it. The Test search
field lists the searches run (Phase 3) and their result; when blind tests are the only coverage, it names them and why
each is blind; for a diff-mode fix, it names the test the change added, if any, and why it does not pin the fix. An
edge case is a finding only when the code has the branch, limit, or contract clause that the input exercises, or for an
outcome of third-party code, when the Untested behavior field cites two lines: the contract's line that states the
outcome, and the owned line that leaves the wrong result. A line under a coverage pragma or a config exclusion is a
finding only when the mapping finds no test that drives it. A critical unit that no test drives gets one finding that
lists its untested branches; a unit that some test drives gets one finding per untested branch. A language with no test
files anywhere in the repository (Phase 3 finds none) gets `no tests found: <lang>` in Scope.

**Not a finding:** a generic edge-case checklist (nil, empty, Unicode, maximum, timeout for every function); thin
wrappers, logging, and configuration values with no named consequence; generated code; dependency internals, which are
not the outcomes that a readable contract states; a coverage pragma on code that is not critical (a debug string
form), or on lines a test drives; a unit whose tests cannot be traced, which goes to Scope as `unresolved coverage`
(Phase 3).

**Action:** name the test to add: its input and the outcome it asserts. A production defect suspected while tracing is
named in the Action by its cause and its effect ("suspected: refund rounds before tax at `refund.go:88`; the missing
test confirms or clears it"); the finding stays a Coverage Gap. The Action names no production change. When the
defect is a contract question (reject the input, or handle it), the Action cites the code, documents and tests that
state the current contract (`file:line`), and the test asserts that contract. A change of contract is the
maintainer's decision. For an outcome that the unit does not handle, the Action gives the input that produces it and
names the wrong result as the suspected defect. It never proposes an assertion that the wrong result holds. When
nothing in the repository says what the unit must do instead, the expected value is the maintainer's decision too.

**Ownership:** coverage pragmas are here, with or without a reason; slop-hunter does not report them.

### Tautological Tests

A test whose assertion is true by construction: the expected side comes from the code under test, from a copy of its
derivation, from the test's own arrangement, from a double's configured value, or from a file the code under test
wrote. It includes **oracle-coupled** tests, whose expected side re-derives the result closely enough to share its
defects.

**Kinds** — the Oracle trace field names one:

1. **Subject on both sides** — the expected side calls the code under test, or a production helper it delegates to.
   Hidden defect: any change to the subject.
2. **Mirror computation** — the expected side re-derives the result with the same formula, the same library call the
   code makes, or a copy of the production algorithm. Hidden defect: a rule that both copies get wrong. The test still
   catches a later change to either copy, so a mirror is never High.
3. **Arrangement echo** — asserts a value the test set, carried to the assertion only by mechanics that are not owned
   code: assignment, a record or object literal, the framework, a double.
4. **Double echo** — asserts the value a double was configured to return, when the test calls the double directly, or
   when the double is a partial mock that replaces the subject's own member that computes the asserted value.
5. **Self-written oracle** — the code under test rewrites the expected file on every run: the project's test command,
   runner config, or an update flag's default turns on an update (each language reference lists its runners' flags
   and settings), a script that runs the production code regenerates a fixture before the tests. A
   helper that writes a missing golden file is the normal bootstrap: it is a finding only when git ignores the
   expected file, so every fresh checkout writes it again. Check each snapshot and golden file the scans found with
   `git check-ignore -- <path>`; it takes paths, not globs.

**Evidence bar:** an **Oracle trace** — the expected value followed back from the assertion to its source
(`want ← Total(order)`) — and a **Hidden defect** that follows from it. When no owned code runs between arrangement and
assertion, the Hidden defect is `any — no owned code runs`, and the Oracle trace shows that.

**Not a finding:**

- A literal worked example, including a compact calculation that states an independent rule (`2 × 1000 − 250`).
- Property, invariant, and metamorphic assertions; a differential test against an independently designed reference.
- An interaction assertion with meaningful arguments when the interaction is the contract.
- A test of trivial owned code (constructor assignment, a getter): a wrong field assignment makes it fail.
- **Pass-through**: the subject returns what a collaborator double returned, and the test asserts that value. Dropping
  or replacing the value fails the test, so a pass-through test can fully check a forwarding contract. It is Inert and
  Weak Tests (Weak, non-discriminating double) only when the double answers any input, so a subject that forwards the
  wrong argument still passes.
- A **learning test**: input sent through third-party code and checked against a hand-written output.
- An expected side built from a production helper that has its own independent tests (cite them), when the test checks
  which inputs reach the helper (an inset amount, a chosen branch): a wrong input changes only the actual side. A part
  that the test copies without such tests (an outline written out again) stays a candidate.

**Action:** rewrite with an independent oracle — a hand-worked value, a property, a reference — or delete the test and
name the test that replaces it.

### Inert and Weak Tests

A test that cannot fail on a wrong result: it has no assertion, it never runs, its assertion never executes, or its
assertion accepts the result a plausible defect produces. The Kind field takes one of four values; each language
reference maps its own forms to them:

- **Absent** — no assertion (Terms), or a form the language reference adds.
- **Never executes**:
  - An assertion inside a guarded block whose handler swallows the assertion's own failure (a broad or bare catch,
    or one for the assertion error).
  - An assertion inside a handler for a failure the code may not raise: with no failure, it never runs.
  - An assertion in concurrent work or a callback that the test does not wait for.
  - A conditional assertion: a check nested under a guard on the result, so an empty result skips it. A conditional
    whose body is the failure call is the check itself.
  - An assertion in a loop that is the test's only check, when the test never asserts the collection's length or
    non-emptiness.
  - A test that never runs: an unconditional skip, or another form the language reference lists.
  - A test file that no command in the repository runs, when the repository shows the exclusion: a runner config
    pattern excludes the file, or a command deselects its tag or marker and no command selects it (the language
    reference names the forms). The commands are those the repository holds: build
    files, package scripts, CI workflows. One finding per exclusion, listing its files. A job outside the repository may
    still run them, so the Accepted defect field states that boundary: `no command in the repository runs it — read:
    <files>`. Collection that depends on anything else (a config computed in code, a workspace or project file, a
    command the repository does not show) fails closed: the tests count as live, and Scope records `collection not
    resolved: <pattern or files>`. Runner configs are read, never simulated.
- **Weak**:
  - An existence, truthiness, or type-only check when a specific value is determined.
  - A check that only the call succeeded, ignoring its result.
  - An error path that checks only that some error happened when the error kind is the contract.
  - An interaction assertion without arguments when the arguments are the contract.
  - An absence check on an effect that the subject produces asynchronously, with no wait, flush, or timer advance
    before it (a check that no email was sent, right after a click whose handler awaits first): the check runs
    before the effect can happen. The Accepted defect is the effect happening after the check, and it cites the
    line where the subject defers the effect.
  - A non-discriminating double: one fake serves both the success and the failure path, or answers any input, so the
    wrong branch or a wrongly forwarded argument also satisfies the assertion.
  - A table row or parameterized case that branches into no assertion.
  - A check of a proxy that does not decide the claimed property: the end points of a path for "the outline stays
    inside the box", when an arc between two inside end points can leave it.
- **Weakened in diff** — diff mode only. The change removed an assertion or a whole test (a deleted test file
  included, Location `<path> (deleted)`), replaced a matcher with a weaker one (an exact match → an existence
  check), or added a skip, while the behavior the assertion checked still exists and no remaining test checks it. A
  skip or a weaker matcher that the diff added is Weakened in diff when it clears that bar; when another test still
  checks the behavior, judge it as Never executes or Weak. Phase 2's nomination of the same line merges into whichever
  finding results.

**Evidence bar:** the **Accepted defect** — the result a plausible defect in the subject produces that still passes
(`Total returns 0: the existence check passes`). Never executes: why the assertion does not run. Weakened in diff: the
line at the merge base, the working-tree code that still has the behavior it checked, and the search that shows no
remaining test checks it.

**Not a finding:**

- A conditional skip (platform, environment variable, a short-run flag).
- A test whose contract is "does not raise or panic": a fuzz target, a parser's accept-any-input test.
- A check that only some error happened, when rejection is the whole contract.
- A loose check next to a specific check on the same value (an existence check, then an exact check of its total), in
  the same test or in a sibling test that shares its action. Tests that share one action (a setup hook or fixture that
  calls the subject) are judged together: a test that checks only the error is not Weak when a sibling checks the
  result. The test still counts as coverage of that value.
- A form the language reference lists as not a finding.
- Weakened in diff, when the change also removed the behavior the assertion checked, or when the removed check was a
  change detector (Brittle Tests). One finding per unit remains when the change left no test that runs a unit with logic
  of its own (Brittle Tests, Action): the Accepted defect is that the unit throws.

**Action:** assert the specific outcome; un-skip, or delete the test and name the test that replaces it.

**Ownership:** a skipped test is here, with or without a reason, unless the language reference delegates its form to a
tool; a skip a diff added is here in every language. slop-hunter does not report them.

### Brittle Tests

A test that a behavior-preserving change turns red, because it asserts on implementation detail, or a check that only
repeats the source.

**Signals:**

- Call-count or call-order assertions on internal calls.
- Assertions on private state when the same outcome is observable through the public API, in the forms the language
  reference names.
- Exact message text when the message is not a contract.
- Log output or a string representation used as a proxy for behavior.
- Generated SQL text.
- A form the language reference adds.
- A snapshot or golden file of private structure, or one so large that a change cannot be reviewed for meaning.
- **Change detectors**: a check that repeats the source. It reads a source file and asserts on its text, asserts that a
  removed symbol, file, or import stays absent, or compares a literal with the same literal in owned code that returns
  it without a decision (the paragraphs of an "about" page, the class list of a static panel). A **decision** is owned
  code that picks, computes, or forwards the value from an input: a branch, a lookup by a property, a value merged from
  the caller. Judge each check of a test on its own.

**Evidence bar:** a **Breaking refactor** — `inline applyDiscount into Total: the call-count assertion fails`. A change
detector needs other evidence. When it repeats a value: the source line of each literal, and a search of the repository
for that literal, with the reason why no hit counts (Not a finding). When it asserts an absence: the assertion, the edit
that turns it red, and a search for a comment or a document that gives a reason for the ban, which finds none.

**Not a finding:** call counts at a boundary that the business cares about (one email, one charge, the number of
attempts a retry policy makes); a test that reads private state that no public behavior shows; a call to a private
function whose result is checked against an independent oracle; a value that a decision picks: a message that users see
(the error for a rejected input), a class, a label, a width (red for an overdue invoice), with the words in the same
string that give the value its meaning (`kg` after a computed weight); a literal in critical code (a minimum TLS
version); a literal that another program reads (a storage key, a wire field, a header, an error code), also when the
search finds no reader; a literal that other production code or configuration takes from this unit, or that a document,
a public interface, or a comment with its reason states (a route, a port); an absence for which a comment or a document
gives a reason (a package whose license the company does not accept); a test that two sources agree (one version number
in two files); a log that is the contract (an audit log); SQL text when producing it is the unit's job (a query
builder); a test's imports, whatever they reach.

A hit of the search does not count in a test, a story, or a fixture: a test that reads the literal turns red itself. Nor
does it count where other code uses the same word or class for itself, or in the stylesheet of a class.

**Action:** assert the observable outcome: the return value, the stored row, the sent message, the error kind. Delete a
change detector: a looser or a stricter check of the same literal still repeats it. Narrow an assertion that also checks
a value that stays to that value (the error code without its wording). Delete the test when no check is left in it, and
the file when no test is left in it, after a helper that other tests use has moved out. Judge the deletions last, and
together: those of all findings, and in diff mode those that the change made. When they leave no test that runs a unit
with logic of its own (a hook, a context read, a data load), keep one test of that unit, because that test also fails
when the unit throws, and report the others.

### Test Double Misuse

A double that misrepresents the code it replaces: it diverges from the real implementation or from the readable contract
of third-party code, nothing binds a double of owned code to the real type, or the subject never reaches it.

**Signals:**

- A divergent double. Example: a fake repository returns an empty result where the real one reports not-found, so the
  subject's not-found path is never exercised.
- A double of owned code not bound to the real type, in the forms the language reference names (Terms: bound double).
- A signature drift that exists now behind a double bound by attribute names only, or behind an unbound double, which
  is a divergence.
- An unreached double: the patch or spy replaces a name the subject never looks up, so the real collaborator runs.

**Evidence bar:** the Divergence field cites the real implementation's lines (`repo.go:52 reports not-found; the fake
returns an empty result`), or for third-party code the readable contract's. The auditor resolves the implementation or
the readable contract behind the replaced interface or module; with neither, there is no finding. Unreached: the
subject's import or call line, and the patch or spy target. An unbound double is a finding only with a drift that exists
now; unbound doubles of owned code with no drift go to Scope as one line per language (`unbound doubles without drift:
<n> files — <dir> (<n>), …`).

**Which category judges a double:**

- The test calls the double directly, or the double is a partial mock that replaces the subject's own member that
  computes the asserted value → Tautological Tests (double echo).
- The subject forwards the double's value, and the test asserts it → no finding (pass-through); Inert and Weak Tests
  (Weak) only when the double answers any input, so a wrongly forwarded argument also passes.
- One fake serves both the success and the failure path → Inert and Weak Tests (Weak).
- It does what the real code cannot → divergent, here.
- A double of third-party code leaves out an outcome that the contract states → Coverage Gaps, under its evidence bar.
- Nothing ties it to the real type → unbound, here.
- The subject never calls it, and nothing asserts a call on it → unreached, here.

**Not a finding:** a faithful double of owned code, whether or not the real code touches I/O; divergence of a double of
third-party code without a readable contract (a remote HTTP API, a closed SDK), of the standard library, or of the
platform; a double of third-party code that only records calls, or leaves out what the subject does not use; a double
that returns an error the real code can return but a test cannot easily provoke; an unreached double that the test
asserts a call on, because that assertion fails. Mocking style is not judged. Mock counts nominate; they are never the
criterion.

**Action:** match the double to the implementation or the contract, bind it to the real type, point the patch or mock at
the name the subject looks up, or use the real collaborator. When the matched double turns the test red, the subject
relies on what the real code never does: the Action names that line as the suspected defect, by its cause and its
effect. When an unreached double lets an external service run, the Action says so; the same defect is not filed again
under Flaky Test Indicators. When a removed double leaves an interface with no second implementation, the Action names
simplicity-hunter's Unnecessary Abstractions check.

**Ownership:** whether a production interface that only a double implements should exist is simplicity-hunter's and
solid-hunter's question; both count the double as a second implementation. A production unit with too many
dependencies is solid-hunter's; this hunter reports the divergent or unbound double at the test, and the two
cross-reference by unit name. invariant-hunter routes a cast on a mock here.

### Test Setup Duplication

The same setup repeated across tests or files. It is judged here because test code has its own rule: values that each
case depends on are repeated on purpose (Not a finding). Copies have **diverged** when they differ in a value or a
step that the code under test reads.

**Signals:**

- Identical or near-identical setup across tests or files: helpers, fixtures, setup hooks.
- Test bodies that differ in one value → a parameterized case.
- Fixture builders duplicated across packages.
- **Data Clumps in test helpers**: the same three or more domain values passed together through several helpers → a
  builder with defaults, so each test states only the values it depends on.

**Evidence bar:** the Location lists every copy in the repository; a copy outside the target scope is marked
`(context)`.

**Not a finding:** repeated values that each case depends on — the reader must see what matters; test infrastructure
parameters (the test handle, a context, a database handle, a client), which are never a clump; size alone.

**Action:** a builder with defaults, a fixture, or a parameterized case.
List the differences between the copies first. The builder holds only what every copy does; each difference stays at
its call site, and a diverged one (above) is named in the finding.

**Ownership:** simplicity-hunter routes test-code duplication here. smell-hunter routes Data Clumps in test helpers
here. Duplication inside a test-support package outside test paths is simplicity-hunter's, as production code. Shared
mutable state between tests is Flaky Test Indicators.

### Flaky Test Indicators

A test whose result depends on time, order, shared state, a real service, or a leaked resource.

**Signals:**

- Fixed sleeps used to synchronize.
- Wall-clock, timezone, or locale dependence; unseeded randomness; an ambient environment read that the test does not
  set. The source may sit in production code that the test drives: the trace (evidence bar) reaches it there.
- Generated test data (Faker-style factories) when the asserted result depends on the generated value: a unique
  constraint, or a relative date that moves with the wall clock.
- Iteration-order dependence: a check on the order of a collection whose iteration order changes between runs.
- Shared mutable state between tests: package or module state, environment variables set without restore,
  singletons, fixtures shared across tests that tests mutate. Also double state that outlives a test (a module-level
  double that a test configures, a global assigned directly, a patch started and never stopped), and suite or
  container state that tests change (suite fields, objects built in a once-per-suite setup). The language reference
  names the forms; a cleanup setting clears a candidate only for the constructs it covers.
- Parallel execution combined with shared state (each language reference lists its forms).
- Calls to real services from tests that the project marks as unit tests (tags, markers, file naming).
- Resources that are never released: temp files outside the runner's managed temp directory, servers and clients that
  are not closed, async sessions in fixtures without teardown, leaked concurrent work.
- A form the language reference adds.
- Retries aimed at a test or its file (each language reference lists its runners' forms). A retry turns an
  intermittent failure green, a real intermittent regression included. It is not a Nondeterminism source by itself:
  it makes the Flaky finding of each test it covers High when that test drives critical code, and that finding's
  Nondeterminism source field names it. A suite-wide retry (a retry setting in the runner config, a rerun option in the
  test command) changes no severity; Scope records it as `suite-wide retry: <setting> at <file:line>`.

**Evidence bar:** the Nondeterminism source field holds two things, as an Oracle trace does for a tautology:

- **The trace** — the source at `file:line`, followed to what the test checks.
- **The values that change the outcome** — the values of the source that change the check's result, or cause an
  exception or a timeout, read from the check and the source.

Example: `due vs the test's own clock read, both cut to the day (billing_test.go:31) ← now + 24h ← the clock read at
billing.go:40; the two reads fall on different days when the run crosses midnight`. A real service: the call, and the
test errors or times out when the service is down or slow. A leaked resource: what else meets it (a fixed port or
path, a later test, a leak check). A guess about the environment ("CI runs at night") may go in the Action; it is not
evidence. A form the language reference adds states its own evidence.

**Not a finding:** a source that reaches no check (a log line, a test deadline, a label nobody asserts); a check that
every value of the source passes (a generated ID checked against its format); a leak that nothing meets (a temp file
under a unique name); the property-based generators and fuzzers the language reference names, which are random on
purpose and report the failing input.

**Action:** inject, isolate, or synchronize, with the remedy the language reference names. A sleep that waits for
concurrent work or a callback → wait on the completion signal the code exposes.

**Ownership:** invariant-hunter routes races, goroutine leaks, and `-race` discipline in tests here; production races
stay invariant-hunter's. smell-hunter routes shared mutable state between tests here.

### Within-skill routing

Precedence decides only between categories that describe the same defect: the same lines and the same cause. A test
with independent defects (a weak assertion and a fixed sleep) gets one finding per defect. Each defect is reported once,
under the first category in this order that describes it:

1. Does the test run, and does its assertion execute? No → Inert and Weak Tests (Absent, Never executes).
2. Is the expected value fixed by the subject, a mirror, the arrangement, a double's configuration, or a self-written
   file? Yes → Tautological Tests.
3. Does a check only repeat the source? Yes → Brittle Tests (change detector), also when the check is weak. The test's
   other checks go on to step 4.
4. Do the test's checks of the behavior, taken together with those of sibling tests that share its action, accept
   the result that a plausible defect in the subject produces? Yes → Inert and Weak Tests (Weak). A double that
   answers any input and an ignored setup error count here, because they widen what the checks accept; a double that
   does what the real code cannot is step 6.
5. Would a behavior-preserving change break it? Yes → Brittle Tests.
6. Does a double do what the code it replaces cannot, stand unbound to the real type of owned code, or go unreached?
   Yes → Test Double Misuse.
7. Does the result depend on a nondeterminism source? Yes → Flaky Test Indicators.
8. Repeated setup → Test Setup Duplication.

Production side: critical behavior that no test drives → Coverage Gaps. Critical behavior that only blind tests drive
→ at those tests, under their category, when they are in the target scope; otherwise a Coverage Gap at the unit that
names them. Never both. The same holds for a critical path that no test drives because a double diverges: Test
Double Misuse at the double when its test is in the target scope, otherwise a Coverage Gap that names the double.
One exception: in diff mode, a fix that no test pins stays a Coverage Gap at the production change, even when the
change added a test; that test gets its own finding only when it is blind or weak for what it does check.
In diff mode, a branch of critical code whose only check the change removed (a test file, a test, or an assertion) →
Inert and Weak Tests (Weakened in diff), never a Coverage Gap. The unit's other untested branches keep their gap.

## Test-code scope

**Inverted relative to most hunters.** Test files are the main surface for six categories; production files are the
anchor for Coverage Gaps. Both are read as context (Phase 1 step 4, Two surfaces). The test paths (Terms) are used
unchanged. A test-support package outside test paths is production by path for every hunter: this hunter reads it as
context and anchors no finding there.

## Severity and Impact

Every finding carries **both**. They answer different questions and routinely diverge.

**Severity — behavioral risk if left as-is.** The shared definitions apply: Critical is exploitable now, causes data
loss, or breaks behavior on production paths; High is a defect with likely user-visible, security, or reliability
impact; Medium is correctness or maintainability risk without imminent impact; Low is hygiene. **The ceiling is
High:** a missing or blind test breaks nothing by itself, so no finding here is Critical. Applied to tests:

- **High** — the finding leaves a behavior of critical code effectively unprotected: no test drives the behavior, or
  every test that drives it is blind; or a flaky test on critical code carries a retry aimed at that test or its file.
- **Medium** — the default for a finding that is neither High nor Low. Protection is weakened, but something still
  catches regressions: a blind test whose behavior other tests also cover; a mirror computation, even as the only
  coverage; a flaky test without a targeted retry; a divergent double whose path another test drives.
- **Low** — hygiene with no effect on what gets detected: setup duplication whose copies have not diverged.

**Impact — how much the change is worth:** how critical the code is; for code that is not critical, how many tests
share the state, the double, or the setup.

- **High** — critical code
- **Medium** — code that is not critical, with a double, state, or setup that many tests share
- **Low** — clears the evidence bar, but the code is not critical and one or two tests reach it

## Audit Workflow

### Phase 1: Gain Context

**Run modes.** Outside **Party mode**, in Claude Code, a run can split its reading over several readers and pair
Codex readers and checkers with them. This needs the Agent tool with a `model` and an `effort`, and a background Bash
command. There, **Context budget.** (step 1) waits until step 4 ends. When step 4 wrote at least one eligible list
and `<hunter>/../hunter-runs/SKILL.md` exists, where `<hunter>` is the directory this SKILL.md was read from, read
that file and follow it. Otherwise **Context budget.** applies as written, and the run goes on in this session.

**Deleted test files (diff mode).** The call that resolves the scope (step 1) also writes `$DELETED` to
`<run>/deleted.txt`; in party mode, write there the path of each `deleted:` line of `scope-meta.txt`. With no
deletions the file is empty: an empty list, not a STOP. Step 2 detects languages from it as well as from the manifest,
so a deleted Python test is seen in a Go-only diff. Deleted paths never enter `scope.txt` or a `<lang>.txt`, so no
scan runs against them; Phase 4 reads the test paths among them at the merge base. A language detected only from
`deleted.txt` loads its reference, for the Test field's evidence path form, and gets no `<lang>.txt` and no split:
steps 4 to 6 and Phases 2, 3, and 5 skip it.

**Deletions-only run** — no eligible file in scope and at least one deleted test path. It is an exception to both
shared empty-scope stops. When `$SCOPE` is empty, the stop in `references/diff-scope.md` does not apply yet: drop the
deleted paths that are not test paths. If none remain, that stop applies unchanged ("Audit completed: 0 findings —
empty diff scope"). Otherwise the run continues: later calls restore `<run>/deleted.txt` instead of
`<run>/scope.txt`, and an empty restore of it is the STOP. Steps 4 to 6 and Phases 2, 3, and 5 do not run; Phase 4
reads each deleted test, and Phase 6 judges it against the working tree. The only possible finding is Inert and Weak
Tests (Weakened in diff), at `<path> (deleted)`.

1. **Resolve the raw manifest.** Scope may be:
   - **Diff**: files changed relative to the base branch — committed, staged, unstaged, untracked. Resolve it with
     `references/diff-scope.md`.
   - **Path**: specific files, folders, or packages — `SCOPE=$(git -c core.quotePath=false ls-files --cached --others
     --exclude-standard -- <paths>)`, which expands folders to files
   - **Codebase**: the entire project (default when unspecified; set `SCOPE=.`)

   **Party mode:** when the orchestrator supplies a scope snapshot, treat `scope.txt` as a **file manifest only**
   (one path per line): `SCOPE=$(cat <snapshot>/scope.txt)`. Read run metadata (base SHA — `$MB` in diff mode —
   surface kind, counts) from `scope-meta.txt` when present. Use the manifest verbatim; the resolution
   above is for standalone runs only.

   **Persist run state.** Shell variables do not survive between tool calls, and `rg … --` with an empty variable
   searches the whole working directory. Create one run directory (`RUN=$(mktemp -d) && echo "$RUN"`) and use the
   printed path literally from then on. Every call starts at the repository root
   (`cd "$(git rev-parse --show-toplevel)"`), because every list holds root-relative paths. Write `$SCOPE` to
   `<run>/scope.txt` and, in diff mode, `$MB` to `<run>/mb`. A later call restores what it uses
   (`SCOPE=$(cat <run>/scope.txt)`); an empty restore is a STOP, never an empty result.

   **Context budget.** If the resolved surface exceeds the context budget, report the file count and ask to narrow.
   Narrowing works: on a 13 600-line Go scope, a whole-codebase run found about half the sites of a run scoped to one
   directory, and splitting the reading over agents did not recover them. With nobody to ask, read alone as far as the
   budget allows, and record what is left in Scope as `not read: <n> files — context budget`. A report without that
   line claims that one reader read every file.

   **Record provenance.** Capture `git rev-parse --short HEAD` and whether the working tree is dirty
   (`git -c core.quotePath=false status --porcelain -- $SCOPE`); both go in the report's Scope section. On a dirty tree,
   line numbers match no commit — state that findings must be re-located by symbol name.

   The raw manifest is **immutable** and language-independent: on a mixed scope it stays whole, so every hunter in a
   party audits the same surface.

   **Whitespace in paths is unsupported.** The newline-delimited manifest plus `-- $SCOPE` shell expansion
   word-splits on spaces; whitespace paths are a declared limitation. Git quotes a path that holds a double quote, a
   backslash or a control character, so no list holds such a path: a declared limitation too.

2. **Detect languages** from file extensions alone: the manifest's, or in codebase mode those of
   `git -c core.quotePath=false ls-files --cached --others --exclude-standard` (Scope records only their counts; the
   language scans still search `.`):
   - `.go` → go
   - `.py`, `.pyi` → python
   - `.ts`, `.tsx`, `.mts`, `.cts` → typescript

   **Supported languages are Go, Python, and TypeScript.** Every other extension — `.js`, `.jsx`, `.mjs`, `.cjs`
   included — is **excluded, not audited**. Record `excluded — no reference for .<ext>: {count} files` in Scope,
   naming each extension.

3. **Load language references.** For every detected language, read `references/test-<lang>.md` from the directory
   this SKILL.md was read from (e.g. `references/test-go.md`). **Fail closed:** if a required reference cannot be
   read, **stop and report**.

4. **Derive per-language eligible subsets** by applying each reference's generated-code and vendoring rules to that
   language's files. These subsets are then immutable. Record in Scope: raw manifest count, each per-language
   eligible subset, exclusions, and `References loaded: {go, python, typescript as present}`.

   Drop from eligibility only what each reference's eligibility section lists, and generated files identified by
   each reference's authoritative **in-file marker** — **never** by filename guessing. Test paths stay eligible: they
   are this hunter's main surface.

   Write each subset to `<run>/<lang>.txt` (`go.txt`, `python.txt`, `typescript.txt`). Codebase mode: the single line
   `.`. Diff and path mode: the eligible files, one per line — `comm -12 <(rg --files --type <t> $EXCLUDE | sort)
   <(printf '%s\n' $SCOPE | sort)` with the loaded reference's `--type` and `$EXCLUDE`, minus files carrying a
   generated-code marker (`| while read -r f; do rg -q -m1 '<marker>' "$f" || echo "$f"; done`, the marker regex built
   from the reference's eligibility section); the reference's generated-file globs are the same scan approximation a
   codebase run uses. Filter before scanning: `rg` applies `--type` and `--glob` only while walking a folder and
   searches every file named on its command line. Each scan call restores its list first — `GO_FILES=$(cat
   <run>/go.txt)` (`PY_FILES`, `TS_FILES`) — and the reference blocks pass it as `rg -H … -- $GO_FILES`: given one file,
   `rg` prints no file name unless `-H` is set.

   Then split each list into its test list and its production list with the reference's split block, which writes
   `<run>/<lang>-tests.txt` and `<run>/<lang>-prod.txt`. A list with no files holds `/dev/null`, so a scan over it
   finds nothing and its restore is never empty.

   If **nothing** eligible remains and no deleted test path does: write `Audit completed: 0 findings — no eligible
   source in scope` and stop before scanning. With deleted test paths left, it is a deletions-only run.

   **Two surfaces.** Findings are reported only against the **target scope** — every finding anchors (`file:line`)
   there. Files outside it are *read* as **context**, in both directions: the tests of an in-scope production file and
   the production code of an in-scope test routinely sit outside any diff. Diff and path scope narrow the manifest,
   never the context reading. In diff mode, production files in scope pull in their tests as context; test-quality
   findings anchor only at in-scope test files.

   **Anchor precedence.** Every finding anchors at one line. Inside the eligible scope (the target scope; in
   a split run, the reader's area) that line is, in order: the category's anchor, as its **Anchor:**
   line or its own text states it (in SKILL.md, or in the language reference for a form); else an anchor rule in
   `references/report-format.md`; else the one site the category's definition names. When that line is outside the
   eligible scope, the hunter's own rule for the case decides first: test-hunter anchors test-quality findings only at
   in-scope test files, and an out-of-scope blind test or divergent double becomes one Coverage Gap at the production
   unit; exception-hunter's Unmatchable Failures needs only its Location, the consumer's match site, in scope, else
   there is no finding; doc-hunter anchors a stale reference outside the scope at the removal site. Otherwise the
   finding anchors at another site the category's definition names, when that site is in the eligible scope; among
   several, the one whose path sorts first, then the lowest line. A line the finding cites only as context is never an
   anchor, and with no eligible site there is no finding at this scope. Eligibility is by file: in diff mode a
   changed-line rule decides which candidates count, not where they anchor, so a declaration whose body changed anchors
   at its declaration line. The deleted-path locations a report format names stay as they are: `<path> (deleted)` and
   `file:line (removed: <name>)`.

5. **Record the test toolchain** per language, with the reference's detection section: the test framework and its
   version, the double library, and anything else that section records (a language version; whether a command
   type-checks the test files). A version comes from the lockfile or installed metadata; with neither, it is recorded
   as `<framework> version: unknown`. A manifest range gives no version, but it decides a gate when every version it
   admits falls on the same side of it. A signal is skipped when its gate is unresolved: neither a version nor a range
   decides it.

6. **Identify the critical code** in scope (Terms). Name each critical unit and why it is critical; Coverage Gaps
   candidates come from reading these units: their branches, limits, error paths, and state transitions, and each
   outcome that the readable contract of a third-party member they call states, whether or not the unit names it. In
   diff and path mode, that is every critical unit in the in-scope production files, not only the changed lines. When
   the in-scope files fit the context budget but their context (tests, real implementations of doubles) does not, read
   each critical unit's tests before other context. Done when every in-scope production file is classed as holding
   named critical units, or none, every branch, limit, error path, state transition, and third-party outcome of each
   named unit is listed as a Coverage Gaps candidate, and each third-party package that a named unit calls is on the
   `contracts read` line or on a `contract not read` line in Scope.

### Phase 2: Scan for Candidates

Scans and counts **nominate**; nothing is a finding until Phase 6 has read the test and the code it drives. For each
loaded reference, run its Phase 2 scan block: test-quality scans on the test list, coverage-pragma scans on the
production list. Diff mode nominates from the working tree over the manifest files: whether a test can fail is a
property of the current code. The diff itself is Phase 4's.

Done when every scan in each loaded reference's Phase 2 block has run and every hit is listed as a candidate.

### Phase 3: Map Tests and Production Code

Map both directions, project-wide:

- For each in-scope critical production unit: the tests that drive it — symbol references, route paths, command
  names, the distinguishing input of each branch. The search runs over the whole repository, not only the test list,
  so a test outside the shared test paths still counts as coverage. Also search every entry point in the language
  reference's Coverage mapping blind spots list. A unit with no test reference of its own is mapped through its
  callers, up to an entry point that tests drive; the branch's distinguishing input then decides whether a test
  reaches the branch. Each search and its result go in the Test search field.
- For each in-scope test: the production code it drives, the real implementation behind each double of owned code, and
  the readable contract, when there is one, behind each double of third-party code.

Open the contract of every third-party package that a critical unit calls or a test in scope replaces, also when the
double only records calls: whether a double does what the contract rules out shows only beside the contract. Scope names
each package with the file opened: `contracts read: stripe (types/PaymentIntents.d.ts), …`. Read only the members that
the subject calls, each of them whole: its parameters, options, callbacks, return values, and errors, also those that
the call leaves out. Read each package once per run.

A unit whose tests cannot be traced (reached only through an entry point the search cannot resolve: DI, reflection, a
generated client) is recorded in Scope as `unresolved coverage: <unit> — <reason>`. It is not a finding. A call chain
up to a tested entry point resolves, so it is mapped, not recorded.

A test counts as coverage only when it runs and can fail. A file that no command runs (Never executes) is no
coverage, nor is a form the language reference lists as not coverage (an expected-failure test, for example).

Done when every Coverage Gaps candidate has a Test search result (the tests that drive that branch, or none) or its
unit has an `unresolved coverage` line, and every in-scope test has the production code it drives and, for each double
of owned code, its real implementation or a note that it is unresolved, and each third-party package that a double
replaces is on the `contracts read` line or on a `contract not read` line in Scope.

### Phase 4: Read the Diff — diff mode only

Read the removed lines in test files for assertions the change removed or weakened, the added lines for new skips,
each deleted test path in `<run>/deleted.txt` at the merge base, and the changed lines in production files:

```bash
cd "$(git rev-parse --show-toplevel)" || exit 1
MB=$(cat <run>/mb); [ -n "$MB" ] || exit 1                          # STOP: empty restore
TESTS=$(cat <run>/*-tests.txt 2>/dev/null | grep -vx /dev/null)     # none in a deletions-only run
PROD=$(cat <run>/*-prod.txt 2>/dev/null | grep -vx /dev/null)
[ -z "$TESTS" ] || git -c core.quotePath=false diff -U0 "$MB" -- $TESTS   # removed assertions, added skips
[ -z "$PROD" ] || git -c core.quotePath=false diff -U0 "$MB" -- $PROD     # changed production behavior
git show "$MB:<deleted test path>"                                  # once per deleted test path
```

Each removed or weakened assertion, added skip, and deleted test is a Weakened in diff candidate: find the production
code it checked, and run Phase 3's search for the remaining tests that drive that code here, also when Phase 3
skipped that language or did not run. Each changed hunk in critical code is
a Coverage Gaps candidate for the reverted-change signal. Path mode skips this phase.

Done when every removed assertion, added skip, and deleted test path is listed as a candidate with the production code
it checked and the remaining tests that drive that code, and every changed hunk in critical code is listed.

### Phase 5: Execute Tests — on request only

**Default: static.** Every category's evidence is reasoned from code; execution only supports it. Without a request in
the prompt, record `test execution: not requested` and skip this phase. On request, read `references/test-execution.md`
and follow it.

### Phase 6: Evaluate Each Finding

For each candidate, in the working tree: apply the general Not-a-finding list and the category's own Not-a-finding
line first; apply the within-skill routing, and if it moved the candidate, the routed category's Not-a-finding line
too; clear the category's evidence bar; then apply the gated signals the loaded reference names.

**Siblings.** A scan nominates a pattern; a finding has a reason (a fixture too small to reach the guard, a schema
field with no lower bound). When a candidate becomes a finding, search for that reason in the same test file and in
the production files that the finding cites. Each hit is a new candidate, and this phase judges it like any other.
A confirmed sibling with the same Action joins the finding's Location; one with another Action gets its own finding. A
sibling outside the target scope is context: it joins the Location marked `(context)` and anchors no finding.

Work in this order, so that a run the context budget cuts short has judged what matters most: candidates at critical
units first, then tests with a targeted-scan hit, then tests that only the census nominates. When the budget ends
first, Scope records `not assessed: <n> tests, <m> units — context budget`, so the report says that it is partial.

Assign **Severity and Impact** to every finding. Nothing is held back; `Audit completed: N findings` counts every
reported finding.

Done when every candidate is a reported finding, dropped under a named Not-a-finding case or a failed evidence bar,
skipped on an unresolved version gate, handed off to its owning hunter, or counted in the `not assessed` line.

### Phase 7: Produce Report

Save as `YYYY-MM-DD-test-hunter-audit-{model-name}.md` — `{model-name}` is the executing model's short name (e.g.
`fable-5`) — in the session folder of the work under review: the folder under `docs/process/` that holds its spec or
plan, else a new `docs/process/YYYY-MM-DD-<what was audited>/`, in the main checkout when you run in a git worktree. A
caller-specified output path or return mode (e.g. a party-mode orchestrator) overrides this default.

Read `references/report-format.md` for the report template and per-category fields.
When the report merges separate runs of this hunter, read `references/merge-runs.md`.

**Delegated to tools.** Each loaded reference's `## Delegated to tools` section names, one line per tool, the classes of
defect this hunter leaves to that tool. Do not hunt those classes or run the tool, and do not read its configuration to
learn which rules are on. Check only whether the tool is set up, with one `rg` per tool: its configuration file, its
section in a shared file (`[tool.ruff]` in `pyproject.toml`), or its name in a CI workflow. Start `## Recommendations
(Priority Order)` with the bold label `**Tooling.**`, the sentence `This hunter does not check the classes below.`, and
every line of the loaded sections, each prefixed `not found, adopt:` or `found, confirm these are on:`. A line that
states a condition prints only when the condition holds. The block prints on every run, also when every tool is set up:
a tool can be set up with a rule off, and naming the rule costs one line.

## Operating Constraints

- **Report only.** The audit report is the deliverable; source files stay untouched. A requested test run is the one
  command that may write, and Scope lists every path it changed.
- **Never install.** A requested test run uses only tools the project already has; mutation tools never run.
- **Evidence required.** Every finding cites `file:line` with the exact test or production code, and its category's
  evidence fields are filled from the code read. A Hidden defect, Accepted defect, or Breaking refactor is reasoned from
  that code and names the lines it follows from.
  A consequence (a wrong drawing, a wrong amount) names the reader at `file:line` that turns the wrong value into it,
  or the public export that hands the value to callers. Trace it from the public entry point, with input that its
  validators accept; a finding about validation traces the rejected input to its rejection. A claim about other tests
  ("only the snapshots catch it", "the other rows fail") names the search for tests of that value, and works the
  defect through each test it names. A description of another test's oracle ("hand-worked") is an Oracle trace.
  A code comment, a fixture value, or a value that a command printed is quoted exactly, with its `file:line` or
  command.
- **Proposed assertions are worked.** An assertion that an Action proposes states its expected value from an
  independent oracle (Terms), never from the subject's current output. Work it through the code read, for the test's
  input, and cite the lines. It holds on the current output, unless the finding names a production defect. It fails on
  a named wrong outcome: the finding's Accepted defect or Hidden defect; for a Coverage Gap, a wrong result of the
  untested branch. A replacement for a Brittle Test passes after the Breaking refactor. When the code read does not
  settle the value, write `value not worked`.
- **One defect, one finding.** The within-skill routing decides the category; a defect owned by another hunter is
  cross-referenced to it and not scored here.
