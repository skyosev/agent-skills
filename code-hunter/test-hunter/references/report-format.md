# Test Hunter — report format

The report is, in order: `## Scope`; `## Findings`, one list of every finding sorted by Severity, then by Impact;
`## Recommendations (Priority Order)`, which holds the Tooling block of **Delegated to tools.**, then each
recommendation entry of this format whose condition holds, and no finding: the order of the findings is the
priority order. A hunter with no Tooling block and no recommendation entry ends the report after its findings.
Unbraced Scope lines appear on every run that reaches scanning; a `{braced}` line appears only when its condition
holds. A run that stops early (empty scope, no eligible source) writes the Scope lines resolved so far and its
`Audit completed` line, nothing else. A run with no findings writes no "none found" line; a thin report is a valid
result.

In a `{braced}` Scope line or braced part of a line, a closing clause that starts `— only` or `— one` states when the
line appears or how many such lines there are. It is a note for you, never part of the line.

A deletions-only run's Scope holds the lines of Phase 1 steps 1 to 3, `References loaded`, `Deleted in diff`, and
`Audit completed`. Findings and Recommendations follow as on any other run.

**Test toolchain lines.** `Test framework` lists, per language, the framework and its version with the version's
source, and the `go` line for Go; `Doubles` lists, per language, the double library. An unknown version names the
signals it skipped: `pytest version: unknown — skipped: async test that no plugin handles`.

**Test execution line.** `not requested` / `ran — <command>` / `ran — <command>: <n> failed` / `skipped — no test
command` / `skipped — command updates snapshots` / `errored — timed out` / `errored — <message>`. After a run,
every path whose status or content changed is listed.

**Order.** Severity High → Medium → Low, then Impact High → Medium → Low, then the category order of Fields below, then
the path of the anchor. Number the findings from 1 in that order. A bare `#<n>` names the finding with that number;
`r<i> #<n>` in a `Read split:` sub-line names a finding of a reader's report.

**Finding.** One block per finding, each part a paragraph, in this order:

1. The heading `### #<n> · <Severity> severity · <Impact> impact · <Category>`.
2. `**Location:**` each `file:line` that the finding cites. The first is its anchor, with its path from the repository
   root. A deleted test is `<path> (deleted)`. The missing `-race` finding gives the bare test file path, with no
   line. A confirmed sibling joins the Location, and one outside the target scope is marked `(context)`. A Test
   Setup Duplication finding lists every copy in the repository.
3. The category's fields (Fields below). A field holds a name, a kind of its list, a value, or what is wrong in one
   or two sentences.
4. The evidence: the shortest excerpt of the code that the finding cites and that shows the issue, in a fenced block,
   with `…` for lines left out; a deleted test's excerpt is read at the merge base. Then what the category's evidence
   bar asks beyond its fields. Then, only when the finding rests on it, the comment, fixture value or command output
   that the finding uses as evidence, quoted exactly with its `file:line` or command. When the within-skill routing
   chose this category over another for the same defect, the evidence names the other in one clause.
5. `**Action:**` the test to add, rewrite or delete, and the defect it catches or the drift it prevents.

**Evidence fields** follow each category's evidence bar in SKILL.md, or the language reference's for a form it adds.

**Code in a block.** Every name, path and expression is in backticks. Code of more than one statement that the
Action adds or rewrites goes in a fenced block after the sentence that introduces it. An Action that changes three or
more sites lists one site per bullet.

A block holds no reasoning that cleared the finding: no rule names, no other category beyond the one clause that the
within-skill routing asks for, no search beyond the one the Test search field records, no Not-a-finding line that
found nothing.

**Coverage recommendation.** When no command or configuration in the repository collects coverage, one Low entry
under Recommendations, after the Tooling block, with no finding: `**Coverage (Low).** Adopt {tools}.` It names a
coverage tool with branch counts: coverage.py with `--branch` (Python), Vitest or Jest coverage (TypeScript), and
`go test -coverprofile` for Go, which counts statements only. Coverage Gaps stay with this hunter.

```md
# Test Hunter Audit — {date}

## Scope

- Surface: {diff / path / codebase}
- Commit: {short SHA}{, dirty working tree — line numbers match no commit; re-locate findings by symbol name}
- {Base: {ref} → merge base {short SHA} — only for diff scope}
- Files (raw manifest): {count or list}
- Eligible: {per-language counts or lists, each split into test list and production list}
- Exclusions: {list — vendored / lockfile / md-only / generated-by-marker}
- References loaded: {go, python, typescript as present}
- {excluded — no reference for .<ext>: {count} files — only when such files exist, naming each extension}
- {Deleted in diff: {list} — only for diff scope with deletions}
- Test framework: {per language — `go: testing + testify v1.9.0 (go.mod), go 1.25` / `python: pytest 8.4.1 (uv.lock), pytest-asyncio 0.24 strict` / `typescript: vitest 4.1.12 (pnpm-lock.yaml)`}
- Doubles: {per language — `go: hand-written fakes, gomock` / `python: unittest.mock` / `typescript: vi.fn`}
- {Type-check of tests: {typescript, per group of test files — `src/**/*.test.ts: yes — tsc --noEmit -p tsconfig.test.json (package.json "typecheck")` / `e2e/**: no`}}
- {<framework> version: unknown — skipped: {gated signals}}
- Critical units: {count} — {names}
- Test execution: {not requested / ran — <command> / ran — <command>: <n> failed / skipped — no test command / skipped — command updates snapshots / errored — timed out / errored — <message>}
- {Paths changed by the test run: {list}}
- {Failed tests: {list} — only when the run had failures}
- {no tests found: <lang>}
- {unresolved coverage: {unit} — {reason}}
- {collection not resolved: {pattern or files}}
- {type-check of tests not resolved: {files}}
- {coverage profile not used: {reason}}
- {unbound doubles without drift: {n} files — {dir} ({n}), … — one per language}
- {contracts read: {package} ({file opened}), … — every third-party package that a critical unit calls or a test in scope replaces}
- {contract not read: {package} — {what is missing} — one per package}
- {suite-wide retry: {setting} at {file:line}}
- {not assessed: {n} tests, {m} units — context budget}
- {not read: {n} files — context budget}
- {Read split: {the line that hunter-runs writes} — only in a split run}
- {Run modes: split failed — {its message} — only when the run-mode split failed}
- Audit completed: {N} findings

## Findings

### #1 · High severity · High impact · Coverage Gaps

**Location:** `billing/refund.py:41`, `tests/test_refund.py:9`

**Unit:** `compute_refund` — money calculation: a wrong amount is refunded to the customer

**Untested behavior:** partial refund after tax

**Test search:** `rg -w compute_refund`: `tests/test_refund.py:9`, blind: its expected value comes from
`compute_refund` itself

~~~python
def compute_refund(order, returned):
    …
    net = round(returned.net, 2)
~~~

**Action:** Add a case with a hand-worked value: 40.00 net returned and 20% tax give 48.00. It catches a refund that
rounds before tax; suspected at `refund.py:52`, and the test confirms or clears it.

### #2 · High severity · High impact · Tautological Tests

**Location:** `order_test.go:41`

**Test:** `TestTotal`

**Oracle trace:** `want ← Total(order)` (subject on both sides)

**Hidden defect:** any change to `Total`, such as dropping the discount, stays green

~~~go
want := Total(order)
assert.Equal(t, want, Total(order))
~~~

**Action:** Replace `want` with `1750`, from the worked example `2 × 1000 − 250`. It catches a wrong discount in
`Total`.

### #3 · High severity · High impact · Inert and Weak Tests

**Location:** `auth_test.go (deleted)`

**Test:** `TestRefundRequiresScope`

**Kind:** Weakened in diff

**Accepted defect:** `ErrorIs(err, ErrForbidden)` at merge base `auth_test.go:31`; the deny path is still at
`auth/policy.go:58` (authorization decision: a wrong allow lets a viewer issue refunds); `rg -w Authorize`:
`policy_test.go:12`, allow path only; route `"/v1/refunds"`: none

~~~go
err := svc.Refund(viewerCtx, req)
require.ErrorIs(t, err, ErrForbidden)
~~~

**Action:** Restore the test, or name the test that replaces it. It catches a deny path that lets a viewer refund.

### #4 · Medium severity · Low impact · Flaky Test Indicators

**Location:** `worker_test.go`

**Test:** `worker_test.go`

**Pattern:** policy: no -race

**Nondeterminism source:** no `-race` in `Makefile:14` (`go test ./...`); `worker.go:40` starts a goroutine

~~~make
test:
	go test ./...
~~~

**Action:** Add `-race` to the `test` target. It catches a data race between the worker goroutine and the test.

## Recommendations (Priority Order)

{the Tooling block of Delegated to tools.}

{the Coverage entry — only when no command or configuration in the repository collects coverage}
```

## Fields

Each category's fields come after `**Location:**`, in this order, each as `**<field>:** <value>`. `**Test:**` names
the test in the language reference's evidence path form; the missing `-race` finding gives the file path, and a
collection finding (Never executes) the excluded files.

### Coverage Gaps

`**Unit:**` the unit, and why it is critical: the wrong result and who pays for it; `**Untested behavior:**` the
branch, limit, error path or state transition, or the outcome of third-party code with the contract's line and the owned
line that leaves the wrong result; `**Test search:**` `none` or the tests found, with each search run (Phase 3), and for
blind tests why each is blind.

### Tautological Tests

`**Test:**`; `**Oracle trace:**` the expected value followed back to its source, ending with the kind in parentheses
(`want ← Total(order) (subject on both sides)`); `**Hidden defect:**` the defect that follows from the trace, or
`any — no owned code runs`.

### Inert and Weak Tests

`**Test:**`; `**Kind:**` `Absent`, `Never executes`, `Weak`, or `Weakened in diff`; `**Accepted defect:**` the result a
plausible defect produces that still passes, or for Never executes why the assertion does not run.

### Brittle Tests

`**Test:**`; `**Coupling:**` the implementation detail it asserts (`apply_discount` call count), or for a change
detector each literal it repeats, with its source line and the search for it with the reason why no hit counts, or the
absence it asserts, with the search for a reason; `**Breaking refactor:**` the behavior-preserving change that turns it
red, or for a change detector `none: {the edit that turns it red}` (`none: any edit of the heading`, `none: importing
moment again`).

### Test Double Misuse

`**Test:**`; `**Double:**` the double (`fakeRepo.Find`, `patch("pkg.billing.charge")`); `**Divergence:**` the real
implementation's lines, or the readable contract's, and what the double does that they cannot, or for an unreached
double the subject's import or call line and the patch target.

### Test Setup Duplication

`**Pattern:**` the repeated setup (`Same order builder`), and each diverged copy.

### Flaky Test Indicators

`**Test:**`; `**Pattern:**` the construct (`time.Sleep(100 * time.Millisecond)`, `policy: no -race`);
`**Nondeterminism source:**` the trace from the source at `file:line` to what the test checks, and the values that
change the outcome.
