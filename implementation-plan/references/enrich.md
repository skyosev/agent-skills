# Enrich the plan

A lean plan records the decisions: files, signatures, task order. Enrichment adds the **shape** of each piece: the seams between components, what a file is responsible for, which tests it holds and what each one proves, and the decisions the source document forces. The implementer writes the code. An enriched plan that holds it has become a **transcript** of the program. Code appears only where "The line between shape and code" allows.

Your plan has passed the checklist. Names and decisions of the source document and of existing code stay as they are: when one looks wrong, add it to `## Questions for Reviewer` and keep using it. Your own names, signatures, task boundaries and order you correct in place.

Write everything in the plan's own language (TS, Go, Python, …), test framework and naming conventions. Read them from the existing code and tests.

## Seams

A seam is an abstraction that lets one side of a boundary change without editing the other: a dependency injected through a constructor or parameter, or a contract between tasks. Write it in the project language's own form, for example a TS `interface` or function type, a Python `Protocol`, a Go `interface` declared in the consuming package, a Rust `trait` etc.

A **code task** has at least one code step (§3 of the skill). Under the Interfaces block of each code task, and of any other task with a contract with another task, add a `> **Seams:**` block. It holds two kinds of entry.

**Contracts with other tasks.** List the exact declaration of every type and signature this task consumes from, or provides to, another task, or the exact path, heading or wording that the other task relies on. They are declared, not injected: a task calls another task's pure function directly.

**Injected dependencies.** For each one, give:
- the **exact declaration**, copied verbatim or written by you;
- **who implements it** in production, and **who consumes it**;
- **what the tests substitute** for it.

A dependency is **effectful** when it touches time, network, filesystem, database, randomness, environment or a process, directly or through another module that does. Declare each effectful dependency of the task's code in the Seams block. The signature in the Interfaces block already takes it (§3 of the skill). When it does not, correct the Interfaces block, except for a signature that the source document fixes.

Pure, deterministic code is called directly, never injected. A code task without a contract and without an effectful dependency gets `> **Seams:** none — pure` and the reason. A task without code and without a contract has no block.

## What an enrichment block contains

A step gets a block when its implementer could write more than one reasonable thing from it. The block stands directly beneath its step, indented with the text of the step. Pick the recipe that matches the step. Each item is a short line of prose or an exact value.

| Step kind | Enrichment contains |
|---|---|
| **Test file / test step** | A test outline in the project's own convention: groups, then test names. For example, `describe`/`it` (JS), a pytest class with `test_` functions, Go `TestXxx` with `t.Run` subtests, or JUnit methods. Each test name states the behavior ("draws the shared edge heavy when either neighbour is focused"). Under each name, one line: *given* (the input, using the source document's exact values) → *expect* (the exact result). Name any shared fixture helper and say what it builds, in one line. |
| **New source file** | Its responsibility in one sentence. The exported signatures, copied exactly from the Interfaces block. What it depends on and what depends on it. Invariants it must hold (purity, no mutation, bounds). |
| **Implement step** | Only the **decisions** the signature and the test outline leave open, each with its reason (e.g. "two passes, so that pane order can't change the output"). Behavior the tests already pin is referenced ("pinned by Step 1"), not restated. No open decisions means no block. |
| **Modify existing file** | Where the change goes (symbol name), what behavior changes, and what must stay as it is. |
| **Run / verify step** | A block only when the lean step lacks the command or the expected result. Then add just that. |
| **Any other step** (it changes no code) | The exact value, wording or ordering that the implementer would otherwise guess, each with its reason, and a check that can be run, with the result that means it passed. A line that only restates the step adds nothing. |
| **Commit step** | No block. |

## Two sections you add to the plan

- `## Enrichment Decisions` stands at the end of the task file that it concerns. It holds anything the source document does not settle that you had to choose (a glyph set the source document didn't list, how truncation is counted, what happens on overlap). It also logs each value that you took from general knowledge. One line each: the decision, its reason, and which tests or checks pin it. What more than one task relies on is in `## Plan Decisions` of the index. `## Global Constraints` holds only what the source document says.
- `## Questions for Reviewer` stands at the end of the index, and each item names its task. It holds names of the source document or of existing code that you think are wrong, contradictions between the source document and the existing code, and gaps you couldn't settle.

## The line between shape and code

The test: could this line be pasted into a source file and compile? If so, it belongs in the plan only when it is an exported signature, a seam or type declaration, an exact value from the source document, or part of a critical-code block. Anything else is transcript.

| Shape (belongs in plan) | Code (implementer writes) |
|---|---|
| Test name "truncates a long title with … and keeps the corner". given width 8, title `terminal` → top row `┌─ te… ┐` | The test body, assertion calls, fixture literals |
| "Accumulate edges per cell, then map them to glyphs. Junctions fall out of the merge, with no adjacency detection." | The accumulator's type, key format, loop bounds, helper names |
| "`glyphFor` is total: an empty set gives `' '`" | The lookup table, bit encoding, `if` chains |

## Critical-code blocks

Some code is critical: the signature and the test outline do not determine it, and a reasonable implementer could get it subtly wrong. Examples: a non-obvious algorithm or formula, an ordering or concurrency sequence, a security check, a regex, a wire format, a migration statement. For that code, add a block under the implement step:

````markdown
  > **Critical code** (why: <the specific way an implementer would get it wrong>):
  > ```<language>
  > <the critical part of the code>
  > ```
````

The `why` names a concrete failure, for example "`raise_for_status` treats 3xx as success; the source document says non-2xx fails". The block holds only the lines where that failure would happen. Elide everything around them with `…`. A block that would contain a whole function body is not critical code. Write its decisions as one-liners instead. Code a competent implementer would write correctly from the tests also gets a one-line decision instead.

## Example

The example is TypeScript with vitest.

The lean task produces `class TokenBucket { constructor(capacity: number, refillPerSec: number, clock: Clock = systemClock); take(): boolean }`, and its Step 1 reads `Create test/limits/tokenBucket.test.ts`. The enriched version:

```markdown
**Interfaces:**
- Produces: `class TokenBucket { constructor(capacity: number, refillPerSec: number, clock: Clock = systemClock); take(): boolean }`

> **Seams:**
> - `export interface Clock { now(): number }` (ms). Production: `systemClock` (wraps `Date.now`). Consumer: `TokenBucket`. Tests: a `FakeClock` whose time they set.

- [ ] **Step 1: Create `test/limits/tokenBucket.test.ts`**

  > **Enrichment:** helper `bucket(capacity, refillPerSec)` returns the bucket and its `FakeClock`.
  > `describe("TokenBucket.take")`
  > - `it("allows bursts up to capacity")`: capacity 3 → three `take()` calls return true, the fourth returns false
  > - `it("refills at the configured rate")`: drain, advance the clock 500 ms at 2/s → exactly one `take()` succeeds
  > - `it("never refills above capacity")`: advance the clock 10 s idle → still only 3 succeed
  > - `it("rejects a non-positive capacity")`: `bucket(0, 1)` throws `RangeError`
```

## Self-check

- Every existing call of a changed signature still works, or its update is in the plan.
- Every code task has a Seams block, and so has every other task with a contract with another task.
- Every dependency a test fakes, stubs or mocks reaches the code through a declared seam.
- Every test step lists its test names, each with given → expect.
- Every input that a line of Review Focus names has its own given → expect, or its own check, in the task that the line names.
- Code appears only as signatures, declarations, values of the source document, or critical-code blocks, each with a concrete `why` and holding only the lines where that failure would happen.
- Run, verify and commit steps that already named their command carry no block.
- Every step that changes no code, except a commit step, has its exact content and a check.
- Each step works exactly as it is written, for an implementer who has the repository, the index and this task file, and opens a new shell for each command block. A command block sets every variable that it uses, except one that the environment already holds, such as a token: the step names that one. Each file, folder and process that a step needs is in the repository, is named in the step as a condition, or is made by an earlier command or step. Where a step leaves the order or the nesting of two constructs open, and the tool or the test framework accepts only one, the plan states it.
