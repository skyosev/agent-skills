# SOLID Hunter — report format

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

**Architecture style line.** Always present: `struct-based` / `class-based` / `mixed` / `functional (limited
findings)`.

**Policy line.** Present only when repository instructions withdrew a pattern; quotes the instruction and names the
category and sites it withdrew.

**Enumeration line.** Present whenever implementors were found by reading consumers rather than by scan (SKILL.md Phase
3). States what was searched (the implementor search the language reference names, and the consumers read) and names the
gap.

**Order.** Severity Critical → High → Medium → Low, then Impact High → Medium → Low, then the category order of Fields
below, then the path of the anchor. Number the findings from 1 in that order. A bare `#<n>` names the finding with
that number; `r<i> #<n>` in a `Read split:` sub-line names a finding of a reader's report.

**Finding.** One block per finding, each part a paragraph, in this order:

1. The heading `### #<n> · <Severity> severity · <Impact> impact · <Category>`.
2. `**Location:**` each `file:line` that the finding cites. The first is its anchor, with its path from the repository
   root. A Rigid Extension Points finding lists every dispatch site.
3. The category's fields (Fields below). A field holds a name, a count, a value of its list, or what is wrong in one
   or two sentences.
4. The evidence: the shortest excerpt of the code that the finding cites and that shows the issue, in a fenced block,
   with `…` for lines left out. Then what the category's entry in Fields below adds to the evidence. Then, only when
   the finding rests on it, the comment, commit or record that the finding uses as evidence, quoted to the sentence
   that matters.
5. `**Action:**` what to change, and what the change adds as well as what it removes. A remedy whose net benefit
   cannot be argued is not recommended: the Action names the cost of the defect instead. Then what the category's
   entry in Fields below adds to the Action.

**Code in a block.** Every name, path and expression is in backticks. Code of more than one statement that the
Action adds or rewrites goes in a fenced block after the sentence that introduces it. An Action that changes three or
more sites lists one site per bullet.

A block holds no reasoning that cleared the finding: no rule names, no other reading beyond the one clause that the
within-skill routing asks for, no trace, no remedy check that found nothing.

```md
# SOLID Hunter Audit — {date}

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
- Architecture style: {struct-based / class-based / mixed / functional (limited findings)}
- Composition roots: {list}
- {Enumeration: searched {the language reference's implementor search} + consumers of {interface}; structural implementors outside those consumers, external packages included, not found}
- {Policy: "{quoted instruction}" — withdraws {category} at {sites}}
- {not read: {n} files — context budget}
- {Read split: {the line that hunter-runs writes} — only in a split run}
- {Run modes: split failed — {its message} — only when the run-mode split failed}
- Audit completed: {N} findings

## Findings

### #1 · High severity · High impact · Broken Substitution (LSP)

**Location:** `store/readonly.go:41`, `cmd/api/main.go:52`

**Implementor:** `ReadOnlyStore`

**Abstraction:** `Store` (`Save` documented "persists and returns the assigned ID")

**Violation:** `throws not-implemented`; registered as `Store` in `cmd/api/main.go:52`, reached by `POST /orders`

~~~go
func (s *ReadOnlyStore) Save(o Order) (int64, error) {
	return 0, errors.New("not implemented")
}
~~~

Fat Interfaces also clears here; Broken Substitution is reported because a consumer holds it as `Store`.

**Action:** Implement `Reader` only, so that `ReadOnlyStore` stops claiming `Store`. Adds nothing; removes the
stub and the `Store` registration.

### #2 · Medium severity · High impact · Rigid Extension Points (OCP)

**Location:** `send/dispatch.ts:24`, `admin/preview.ts:12`, `queue/retry.ts:61`, `report/usage.ts:33`

**Discriminant:** `kind: 'email' | 'sms' | 'push'`

**Dispatch sites:** `send/dispatch.ts:24`, `queue/retry.ts:61`, `report/usage.ts:33`, `admin/preview.ts:12`

**Shared responsibility:** yes — every arm picks a provider client

~~~ts
switch (msg.kind) {
  case 'email': return emailClient.send(msg);
  …
~~~

**Action:** Build a `Record<Kind, Sender>` once; the arms select a value only. Openness: `a1b2c3d` added `'push'`
and edited all four sites. Adds one table, removes four per-variant edits.
```

## Fields

Each category's fields come after `**Location:**`, in this order, each as `**<field>:** <value>`.

### Responsibility Sprawl (SRP)

`**Unit:**` `OrderService` (class); `**Actors:**` each actor: orders team, billing, notifications;
`**Members per actor:**` the members that belong to each actor: CRUD: `create`, `update`, `cancel` / invoicing:
`render_invoice`, `pdf` / mail: `send_confirmation`. The Action also carries the change scenario that crosses the
actors.

### Rigid Extension Points (OCP)

`**Discriminant:**` `kind: 'email' | 'sms' | 'push'`; `**Dispatch sites:**` the project-wide list, not a count;
`**Shared responsibility:**` `yes` or `heterogeneous`, with what the arms share. The Action also carries the
openness evidence beside the remedy: the commit or the diff hunk that added a variant and touched these sites.

### Broken Substitution (LSP)

`**Implementor:**` `ReadOnlyStore`; `**Abstraction:**` `Store`, with the promise it makes; `**Violation:**` one of
`throws not-implemented`, `silent no-op`, `narrowed input`, `widened errors`, `compensating branch`, with the
promised behavior it breaks and how the abstraction is reached.

### Fat Interfaces (ISP)

`**Interface:**` `DataStore`; `**Members:**` 12. The evidence also names each affected consumer and the subset it
calls, first; a stubbing implementor or fake follows as support. Never an average: an average hides which consumer
proves the split. `ReportService` (`svc/report.go:20`) calls `Get`, `List`; `ImportJob` (`job/import.go:14`) calls
`Put`, `Delete`; the seam is live through the fx provider at `app/module.go:31`; `InMemoryStore` stubs 7.

### Concrete Dependency Chains (DIP)

`**Unit:**` `UserService`; `**Dependency:**` `SmtpMailer()` in `__init__` (an SMTP connection); `**Form:**`
`self-instantiation` or `global read`. The Action also states what the caller cannot control today.
