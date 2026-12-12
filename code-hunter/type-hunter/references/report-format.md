# Type Hunter — report format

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

**No Toolchain lines.** Linters report only the narrow forms that SKILL.md's No toolchain step names; the Scope block
carries none, and no type-checker configuration is recorded.

**Enumeration line.** Present when any instantiation or duplicate was found by reading rather than by scan. States
what was searched (explicit type arguments, call sites read, declaration census) and how the set was closed.

**Limitation lines.** One per withdrawn exported symbol whose consumer set could not be closed inside the tree, and
one per candidate withdrawn because a consolidation path or instantiation set could not be verified (see Drop vs
withdraw in SKILL.md Terms; a dropped candidate gets no line):
`Limitation: {symbol} published from {entry point}; consumer set not closed` or `Limitation: {symbol} — {what could
not be verified}`.

**Policy line.** Present only when repository instructions withdrew a pattern; quotes the instruction and names the
category and sites it withdrew.

**Order.** Severity Critical → High → Medium → Low, then Impact High → Medium → Low, then the category order of Fields
below, then the path of the anchor. Number the findings from 1 in that order. A bare `#<n>` names the finding with
that number; `r<i> #<n>` in a `Read split:` sub-line names a finding of a reader's report.

**Finding.** One block per finding, each part a paragraph, in this order:

1. The heading `### #<n> · <Severity> severity · <Impact> impact · <Category>`.
2. `**Location:**` each `file:line` that the finding cites. The first is its anchor, with its path from the repository
   root. A Duplicated Type Declarations finding lists the derived declaration, then the source.
3. The category's fields (Fields below). A field holds a name, a count, a value of its list, or what is wrong in one
   or two sentences.
4. The evidence: the shortest excerpt of the code that the finding cites and that shows the issue, in a fenced block,
   with `…` for lines left out. Then what the category's entry in Fields below adds to the evidence. Then, only when
   the finding rests on it, the comment, commit or record that the finding uses as evidence, quoted to the sentence
   that matters. When within-skill precedence chose one category over another at the site, the evidence names the
   other reading in one clause.
5. `**Action:**` the consolidation path or the replacement, and what it removes. An Action that changes serialization
   or a published surface names the risk.

**Code in a block.** Every name, path and expression is in backticks. Code of more than one statement that the
Action adds or rewrites goes in a fenced block after the sentence that introduces it. An Action that changes three or
more sites lists one site per bullet.

A block holds no reasoning that cleared the finding: no rule names, no other reading beyond the one clause that
**Within-skill precedence** asks for, no trace, no remedy check that found nothing.

```md
# Type Hunter Audit — {date}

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
- {Enumeration: searched explicit type arguments + call sites of {symbol}; declaration census of {kinds}; set closed by {how}}
- {Limitation: {symbol} published from {entry point}; consumer set not closed}
- {Limitation: {symbol} — {what could not be verified}}
- {Policy: "{quoted instruction}" — withdraws {category} at {sites}}
- {not read: {n} files — context budget}
- {Read split: {the line that hunter-runs writes} — only in a split run}
- {Run modes: split failed — {its message} — only when the run-mode split failed}
- Audit completed: {N} findings

## Findings

### #1 · Medium severity · High impact · Duplicated Type Declarations

**Location:** `api/user.ts:12`, `domain/user.ts:4`

**Types:** `UserSummary` ← `User` (`domain/user.ts:4`)

**Source:** sibling

**Overlap:** 2/2

**Path:** `Pick<User, 'id' | 'name'>`

~~~ts
export interface UserSummary { id: string; name: string }
~~~

**Action:** Replace the hand-listed interface with the derive. It removes one declaration that every handler imports.

### #2 · Medium severity · Medium impact · Generics That Never Vary

**Location:** `cache/cache.go:8`

**Symbol:** `Cache[T]`

**Parameter:** `T any`

**Instantiations:** `Cache[User]` `svc/user.go:31`, `svc/session.go:12`; `Cache[fakeOrder]`
`cache/cache_test.go:19` (test)

~~~go
type Cache[T any] struct { items map[string]T }
~~~

**Action:** Remove `T`, so that `Cache` holds `User`. The test's `fakeOrder` becomes a `User` fake.
```

## Fields

Each category's fields come after `**Location:**`, in this order, each as `**<field>:** <value>`.

### Duplicated Type Declarations

`**Types:**` `UserSummary` ← `User` (`domain/user.ts:4`); `**Source:**` one of `sibling`, `runtime value`, `schema`,
never a generated or external type; `**Overlap:**` `mapped/total`: the members of the derived declaration that map
onto the source, over the derived declaration's member count; `**Path:**` the derive expression or `delete X`. For a
schema derive, the evidence also names the role: accepted input, decoded output, or serialized data. For a repeated
inline expression, Types lists the sites and Path is the alias.

### Generics That Never Vary

`**Symbol:**` `Cache[T]`; `**Parameter:**` `T any`; `**Instantiations:**` the project-wide list, `(test)` marked,
never a summary such as "always `User`": a summary hides the test instantiation that the Action must address. A long
list is accepted.

### Loose Type Parameter Constraints

`**Symbol:**` `Max[T]`; `**Declared:**` the current constraint (`T any`); `**Body requires:**` the operation or the
bridge: `>`, bridged by `any(a).(int)` at `util/max.go:6`. For the TypeScript `const` form, Body requires names the
re-narrowing consumer.

### Over-Powered Type Constructs

`**Type:**` `DeepMerge<A, B>`; `**Construct:**` 4-level conditional + recursion; `**Simpler form:**` the replacement
(`A & B`). The evidence also states that the simpler form holds equal precision on every enumerated use.

### Enum Construct Mechanics

`**Group:**` `Active`, `Inactive`, `Suspended`; `**Construct:**` untyped `iota` block; `**Defect:**` the mechanical
defect and the paying consumer (`file:line`): untyped constants are accepted where an `int` is, and `SetStatus(3)` at
`api/order.go:44` compiles.

### Alias vs Named Type Mechanics

`**Declaration:**` `UserId: TypeAlias = str`, `OrderId: TypeAlias = str` (`ids.py:4`); `**Mixing site:**` the Python
call site where one alias meets the other. For Go it is `—`, and Declaration carries the alias.

### Embedding Antipatterns

`**Struct:**` `Client`; `**Embedded:**` `*http.Client`; `**Promoted surface:**` `promoted / used`, with the used
subset named: 6 / 1, consumers call `Do` only.

### Reinvented Utility Types

`**Type:**` `MakeOptional<T>`; `**Built-in:**` `Partial<T>`; `**TS version:**` the lockfile version, shown to satisfy
gate 1: 5.4.
