# Invariant Hunter — report format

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

Language-only categories appended by a language reference (Go: Nil Pointer Risks, Zero-Value Traps, Context Misuse,
Race Conditions) use the fields that reference supplies.

**Policy line.** Present only when repository instructions withdrew a pattern; quotes the instruction and names the
category and sites it withdrew.

**Order.** Severity Critical → High → Medium → Low, then Impact High → Medium → Low, then the category order of Fields
below, then the language-only categories, in their reference's order, then the path of the anchor. Number the findings
from 1 in that order. A bare `#<n>` names the finding with that number; `r<i> #<n>` in a `Read split:` sub-line names a
finding of a reader's report.

**Finding.** One block per finding, each part a paragraph, in this order:

1. The heading `### #<n> · <Severity> severity · <Impact> impact · <Category>`.
2. `**Location:**` each `file:line` that the finding cites. The first is its anchor, with its path from the repository
   root.
3. The category's fields (Fields below). A field holds a name, a value of its list, or what is wrong in one or two
   sentences. Its content follows the category's evidence bar in SKILL.md, or the language reference's for a
   language-only category.
4. The evidence: the shortest excerpt of the code that the finding cites and that shows the issue, in a fenced block,
   with `…` for lines left out. Then what the category's entry in Fields below adds to the evidence. Then, only when
   the finding rests on it, the comment or record that the finding uses as evidence, quoted to the sentence that
   matters.
5. `**Action:**` what to change, with its cascading effects: removing a fallback trips `noUnusedParameters`;
   requiring a field breaks a fixture.

**Code in a block.** Every name, path and expression is in backticks. Code of more than one statement that the
Action adds or rewrites goes in a fenced block after the sentence that introduces it. An Action that changes three or
more sites lists one site per bullet.

A block holds no reasoning that cleared the finding: no rule names, no other reading beyond the cross-reference that
**One site, one finding.** asks for, no trace, no remedy check that found nothing.

```md
# Invariant Hunter Audit — {date}

## Scope

- Surface: {diff / path / codebase}
- Commit: {short SHA}{, dirty working tree — line numbers match no commit; re-locate findings by symbol name}
- {Base: {ref} → merge base {short SHA} — only for diff scope}
- Files (raw manifest): {count or list}
- Eligible: {per-language counts or lists}
- Exclusions: {list — vendored / lockfile / md-only / generated-by-marker / test paths}
- References loaded: {go, python, typescript as present}
- {excluded — no reference for .<ext>: {count} files — only when such files exist, naming each extension}
- {Deleted in diff: {list} — only for diff scope with deletions}
- {Policy: "{quoted instruction}" — withdraws {category} at {sites}}
- {Limitation: {type} in open unit {unit} permits omission of {field}; Loose Optionality withdrawn}
- {not read: {n} files — context budget}
- {Read split: {the line that hunter-runs writes} — only in a split run}
- {Run modes: split failed — {its message} — only when the run-mode split failed}
- Audit completed: {N} findings

## Findings

### #1 · High severity · High impact · Unguarded Type Assertions

**Location:** `api/users.py:42`

**Assertion:** `cast(User, payload)`

**Guard:** none

~~~python
user = cast(User, payload)
~~~

**Action:** Parse `payload` with `User.model_validate`.

### #2 · Medium severity · High impact · Loose Optionality

**Location:** `model/node.ts:12`

**Field:** `Node.parent?: Node`

**Proposed:** `parent: Node`

~~~ts
parent?: Node;
~~~

Set by `createRoot`, `createChild` and `fromJSON`; no later write or `delete` found in the repository.

**Action:** Require `parent` at construction, and drop the four `??` sites. The `Node` fixtures without a parent no
longer compile.

## Recommendations (Priority Order)

{the Tooling block of Delegated to tools.}
```

## Fields

Each category's fields come after `**Location:**`, in this order, each as `**<field>:** <value>`.

### Unguarded Type Assertions

`**Assertion:**` `switch n := v.(type)` over `Node` (open) with no `default`; `**Guard:**` none, and the zero `Box`
is returned.

### Loose Optionality

`**Field:**` `Node.parent?: Node`; `**Proposed:**` `parent: Node`. The evidence also gives the
construction-and-mutation argument: set by `createRoot`, `createChild` and `fromJSON`; no later write or `delete`
found in the repository.

### Defensive Access in Non-Boundary Code

`**Expression:**` `user.name or ""`; `**Guaranteed by:**` `load_user()` sets `name` on every path.

### Leaky Discriminated Unions

`**Union:**` `Shape`; `**Discriminant:**` `kind`; `**Defect:**` one of `parallel flag`, `no exhaustiveness arm`,
`leaking field`, `cast past discriminant`.

### Runtime Checks Promotable to Types

`**Invariant:**` address validated; `**Current:**` `validate_email()` re-run per call; `**Proposed:**` `Email`
produced only by `parse_email()`; `**Complexity:**` `low`, `medium` or `high` when the Action promotes; when it
keeps the check at runtime, the reason: `trust boundary`, `serialization`, or `type complexity: <what>`.
