# Slop Hunter — report format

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

Language-only categories appended by a language reference (Go: Unnecessary Error Wrapping) use the fields that
reference supplies.

**Order.** Severity Critical → High → Medium → Low, then Impact High → Medium → Low, then the category order of Fields
below, then the language-only categories, in their reference's order, then the path of the anchor. Number the findings
from 1 in that order. A bare `#<n>` names the finding with that number; `r<i> #<n>` in a `Read split:` sub-line names a
finding of a reader's report.

**Finding.** One block per finding, each part a paragraph, in this order:

1. The heading `### #<n> · <Severity> severity · <Impact> impact · <Category>`.
2. `**Location:**` each `file:line` that the finding cites. The first is its anchor, with its path from the repository
   root.
3. The category's fields (Fields below). A field holds a name, a count, or what is wrong in one or two sentences.
4. The evidence: the shortest excerpt of the text that the finding cites and that shows the issue, in a fenced block,
   with `…` for lines left out. Then, only when the finding rests on it, the configuration or instruction that the
   finding uses as evidence, quoted to the sentence that matters.
5. `**Action:**` what to change.

**Code in a block.** Every name, path and expression is in backticks. Code of more than one statement that the
Action adds or rewrites goes in a fenced block after the sentence that introduces it. An Action that changes three or
more sites lists one site per bullet.

A block holds no reasoning that cleared the finding: no rule names, no other reading, no trace, no remedy check that
found nothing.

```md
# Slop Hunter Audit — {date}

## Scope

- Surface: {diff / path / codebase}
- Commit: {short SHA}{, dirty working tree — line numbers match no commit; re-locate findings by symbol name}
- {Base: {ref} → merge base {short SHA} — only for diff scope}
- Files (raw manifest): {count or list}
- Eligible: {per-language counts or lists}
- {Exclusions: {list — vendored / lockfile / md-only / generated-by-marker} — only when a file was dropped}
- References loaded: {go, python, typescript as present}
- {excluded — no reference for .<ext>: {count} files — only when such files exist, naming each extension}
- {Deleted in diff: {list} — only for diff scope with deletions}
- {baseline uncertain: <concern> — one line per concern, only when there is one}
- {not read: {n} files — context budget}
- {Read split: {the line that hunter-runs writes} — only in a split run}
- {Run modes: split failed — {its message} — only when the run-mode split failed}
- Audit completed: {N} findings

## Findings

### #1 · Medium severity · Medium impact · Trivially Dead Code

**Location:** `handler.go:55`

**Code:** `//nolint:errcheck` with no reason

~~~go
defer f.Close() //nolint:errcheck
~~~

**Action:** State the reason.

### #2 · Low severity · Medium impact · Style Drift

**Location:** `store/order.go:12`

**Pattern:** `func CreateOrder(…)`

**Convention:** `New*` constructors — nearby code (`store/user.go`, `store/item.go`)

~~~go
func CreateOrder(db *sql.DB) *OrderStore {
~~~

**Action:** Rename to `NewOrder`.

## Recommendations (Priority Order)

{the Tooling block of Delegated to tools.}
```

## Fields

Each category's fields come after `**Location:**`, in this order, each as `**<field>:** <value>`.

### Redundant Comments

`**Comment:**` `// Initialize the slice`.

### Verbose Documentation

`**Symbol:**` `createUser()`; `**Redundant part:**` `@param name - the name`, `@returns the user`.

### Style Drift

`**Pattern:**` `func CreateOrder(…)`; `**Convention:**` the convention and the baseline source that yields it: a
configuration file, a repository instruction, nearby code, or the style guide (`New*` constructors — nearby code).

### Trivially Dead Code

`**Code:**` `# TODO: fix this` — no owner, ticket, or condition.

### Hedging and Narration

`**Pattern:**` `logger.debug('entering process')`.
