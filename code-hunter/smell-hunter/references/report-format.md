# Smell Hunter — report format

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

Language-only categories appended by a language reference use the fields that reference supplies.

**Order.** Severity Critical → High → Medium → Low, then Impact High → Medium → Low, then the category order of Fields
below, then the language-only categories, in their reference's order, then the path of the anchor. Number the findings
from 1 in that order. A bare `#<n>` names the finding with that number; `r<i> #<n>` in a `Read split:` sub-line names a
finding of a reader's report.

**Finding.** One block per finding, each part a paragraph, in this order:

1. The heading `### #<n> · <Severity> severity · <Impact> impact · <Category>`.
2. `**Location:**` each `file:line` that the finding cites. The first is its anchor, with its path from the repository
   root. A Data Clumps finding lists every signature of the clump.
3. The category's fields (Fields below). A field holds a name, a count, or what is wrong in one or two sentences.
4. The evidence: the shortest excerpt of the code that the finding cites and that shows the issue, in a fenced block,
   with `…` for lines left out. Then what the category's entry in Fields below adds to the evidence. Then, only when
   the finding rests on it, the comment, commit or record that the finding uses as evidence, quoted to the sentence
   that matters.
5. `**Action:**` what to change.

**Code in a block.** Every name, path and expression is in backticks. Code of more than one statement that the
Action adds or rewrites goes in a fenced block after the sentence that introduces it. An Action that changes three or
more sites lists one site per bullet.

A block holds no reasoning that cleared the finding: no rule names, no other reading beyond the one clause that
**Within-skill precedence** asks for, no trace, no remedy check that found nothing.

```md
# Smell Hunter Audit — {date}

## Scope

- Surface: {diff / path / codebase}
- Commit: {short SHA}{, dirty working tree — line numbers match no commit; re-locate findings by symbol name}
- Files (raw manifest): {count or list}
- Eligible: {per-language counts or lists}
- Exclusions: {list — vendored / lockfile / md-only / generated-by-marker — or `none`}
- References loaded: {go, python, typescript as present}
- {excluded — no reference for .<ext>: {count} files — only when such files exist, naming each extension}
- {Deleted in diff: {list} — only for diff scope with deletions}
- {not read: {n} files — context budget}
- {Read split: {the line that hunter-runs writes} — only in a split run}
- {Run modes: split failed — {its message} — only when the run-mode split failed}
- Audit completed: {N} findings{ — empty diff scope / — no eligible source in scope, only when that stop applied}

## Findings

### #1 · Medium severity · High impact · Shotgun Surgery

**Location:** `order/mapper.go:60`

**Concept:** "Add a field to `Order`"

**Areas touched:** 5 (`order`, `api`, `db`, `ui`, `cfg`)

**Commits:** `a1b2c3d`, `e4f5g6h`

~~~go
dst.CouponCode = src.CouponCode …
~~~

**Action:** Generate the mappers from the schema.

### #2 · Medium severity · Medium impact · Feature Envy

**Location:** `orders/format.go:42`

**Function:** `FormatOrder()`

**Envied type:** `billing.Invoice`

**Own/Foreign:** 0/5

~~~go
inv.Total + inv.Tax …
~~~

**Action:** Move to `billing`.

## Recommendations (Priority Order)

{the Tooling block of Delegated to tools.}
```

## Fields

Each category's fields come after `**Location:**`, in this order, each as `**<field>:** <value>`.

### Feature Envy

`**Function:**` `FormatOrder()`; `**Envied type:**` `billing.Invoice`; `**Own/Foreign:**` 0/5.

### Data Clumps

`**Parameters/Fields:**` `host, port, scheme`; `**Suggested type:**` `Endpoint`. The evidence also gives the number
of signatures that carry the group: 3 signatures.

### Shotgun Surgery

`**Concept:**` "Add a field to `Order`"; `**Areas touched:**` 5 (`order`, `api`, `db`, `ui`, `cfg`);
`**Commits:**` `a1b2c3d`, `e4f5g6h`.

### Temporal Coupling

`**Unit:**` `Server`; `**Required order:**` `init()` → `start()`.

### Comments as Deodorant

`**Comment:**` `# Parse and validate the user input`.

### Temporary Field

`**Type:**` `Processor`; `**Field:**` `lastResult`; `**Used in:**` `Process()` only.

### Primitive Obsession

`**Parameter/Field:**` `userId`; `**Current type:**` `string`; `**Suggested type:**` `UserId` (branded). The evidence
also names the misuse that the type would prevent: swappable with `orderId`.

### God Module

`**Module:**` `utils.py`; `**Lines:**` 800; `**Responsibilities:**` string ops + date ops + I/O.

### Mutable Global State

`**Symbol:**` `var defaultClient`; `**Mutated by:**` `SetClient()`.

### Anemic Domain Model

`**Entity:**` `Order`; `**Misplaced transition:**` ship / cancel; `**Owning service:**` `OrderService`. The evidence
also cites each external field assignment: `order.status = "shipped"` at `svc.py:88`.

### Class Abuse

`**Class:**` `UserService`; `**Methods:**` 1 public; `**State:**` none.
