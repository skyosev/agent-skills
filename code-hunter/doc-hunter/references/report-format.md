# Doc Hunter — report format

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

**Doc style line.** Per language: `go: godoc`; `python: google (ruff pydocstyle convention)` or `python: numpy
(dominant in nearby docstrings)`; `typescript: TSDoc` or `JSDoc`.

**Library units line.** Only for each library unit and each unit with an Undocumented Contracts candidate:
`{unit} library|closed — {evidence}`. A TypeScript entry that maps to no source file is the evidence of a closed unit:
`packages/sdk closed — exports "./dist/index.js" maps to no source file`.

**Order.** Severity High → Medium → Low, then Impact High → Medium → Low, then the category order of Fields below,
then the path of the anchor. Number the findings from 1 in that order. A bare `#<n>` names the finding with that
number; `r<i> #<n>` in a `Read split:` sub-line names a finding of a reader's report.

**Finding.** One block per finding, each part a paragraph, in this order:

1. The heading `### #<n> · <Severity> severity · <Impact> impact · <Category>`.
2. `**Location:**` each `file:line` that the finding cites, the sites that its fields name included. The first is
   its anchor, with its path from the repository root. A finding for stale references outside the scope anchors at
   the removal site: `file:line (removed: <name>)`, or `<path> (deleted)` for a deleted file.
3. The category's fields (Fields below). Each category's evidence bar in SKILL.md says what a field holds; Fields
   gives only its form.
4. The evidence: the shortest excerpt of the code that the finding cites and that shows the issue, in a fenced block,
   with `…` for lines left out. Then what the category's entry in Fields below adds to the evidence. Then, only when
   the finding rests on it, the comment, commit or doc that the finding uses as evidence, quoted to the sentence that
   matters. When the within-skill routing chose one category over another at a site, the evidence names the other
   reading in one clause.
5. `**Action:**` the text to add, correct or delete, or the name to change. It quotes only what the Why-search found.

**Code in a block.** Every name, path and expression is in backticks. Code of more than one statement that the
Action adds or rewrites goes in a fenced block after the sentence that introduces it. An Action that changes three or
more sites lists one site per bullet.

A block holds no reasoning that cleared the finding: no rule names, no other reading beyond the one clause that the
**Within-skill routing** asks for, no trace, no Why-search step beyond the Why-search field.

```md
# Doc Hunter Audit — {date}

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
- Doc style: {per language — `go: godoc` / `python: google (ruff pydocstyle convention)` / `typescript: TSDoc`}
- {Library units: {unit} library|closed — {evidence}}
- History: {full / shallow / unavailable}
- {not read: {n} files — context budget}
- {Read split: {the line that hunter-runs writes} — only in a split run}
- {Run modes: split failed — {its message} — only when the run-mode split failed}
- Audit completed: {N} findings

## Findings

### #1 · High severity · High impact · Undocumented Contracts

**Location:** `order/apply.go:18`, `order/apply.go:31`, `billing/invoice.go:52`

**Symbol:** `order.Apply`

**Contract clause:** mutates `order.Items` (removes rejected lines)

**Established at:** `order/apply.go:31`

**Caller evidence:** `billing/invoice.go:52` reuses the order after `Apply` and bills the removed lines

~~~go
func Apply(o *Order) error {
	…
	o.Items = accepted
~~~

**Action:** Add the doc comment "Apply removes rejected lines from o.Items."

### #2 · High severity · High impact · Misleading Comments and Names

**Location:** `store/user.go:40`, `store/user.go:47`, `api/user.go:22`

**Kind:** `false`

**Claim:** "returns ErrNotFound"

**Contradicted at:** `store/user.go:47` `return nil, nil`; `api/user.go:22` checks `errors.Is(err, ErrNotFound)`

~~~go
// FindUser returns ErrNotFound when no user has the id.
…
	return nil, nil
~~~

**Action:** Code or text is wrong; the author decides. `api/user.go:22` relies on the text.

### #3 · Medium severity · Medium impact · Unexplained Business Rules

**Location:** `laytime/weather.go:88`

**Code:** `if hours > 6`

**Open question:** Which clause or policy sets 6 h?

**Why-search:** names: none; comment: none; link: none; repo docs: none; history: 2 commits ("fix weather"), no
reason

~~~go
if hours > 6 {
	deduct(period)
}
~~~

**Action:** State the source of the 6-hour threshold; none was found in code, docs or history.

### #4 · Low severity · Low impact · Misleading Comments and Names

**Location:** `handlers/legacy.go:30 (removed: handleLegacy)`, `router.go:12`

**Kind:** `stale`

**Claim:** `[handleLegacy]`

**Contradicted at:** `router.go:12`

~~~go
// Routes falls back to [handleLegacy] for v1 paths.
~~~

**Action:** Update the comment at `router.go:12` to name the replacement handler.

## Recommendations (Priority Order)

{the Tooling block of Delegated to tools.}
```

## Fields

Each category's fields come after `**Location:**`, in this order, each as `**<field>:** <value>`.

The `**Why-search:**` field of the three missing-why categories has one entry per step, in step order, under the
step's label: `names`, `comment`, `link`, `repo docs`, `history`. The history entry is a quoted reason with its
hash, or one of `history: <n> commits, no reason`, `history: 20 commits, no reason (cap)`, `history: shallow, …`,
`history: skipped — line not committed`, `history: errored — <message>`, `history: unavailable`.

### Unexplained Business Rules

`**Code:**` `if hours > 6`; `**Open question:**` the question (Which clause or policy sets 6 h?), or
`answered: <hash>` when only history answered it; `**Why-search:**`.

### Non-Obvious Algorithms

`**Code:**` `2 * R * asin(sqrt(a))`; `**Technique:**` its name (`haversine`), or `unidentified`; `**Why-search:**`.

### Unexplained Workarounds

`**Code:**` `time.Sleep(200 * time.Millisecond)` before `client.Read`; `**Kind:**` one of `defect`, `imposed order`,
`timing`, `platform branch`; `**Missing:**` `cause` or `removal condition`; `**Why-search:**`.

### Undocumented Contracts

`**Symbol:**` `order.Apply`; `**Contract clause:**` the clause; for kind `enforceable` it starts with `enforceable:`
and quotes the comment; `**Established at:**` the line that creates the behavior; `**Caller evidence:**` the caller
that ignores or contradicts the clause, else the Library unit, else why a caller cannot see the clause.

### Misleading Comments and Names

`**Kind:**` one of `stale`, `false`, `expired`, `name`; `**Claim:**` the text, quoted, or the name;
`**Contradicted at:**` the line or lines that contradict it. A finding at a removal site lists there each stale
reference outside the scope.
