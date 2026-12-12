# Exception Hunter — report format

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

**Language versions line.** The versions Phase 1 step 5 recorded, with the file each came from. A version that could
not be read is `unknown`.

**Transport boundaries line.** Only when an Untranslated Boundary Errors (`outward`) finding exists: each framework
with its boundary files, and the non-request entry points.

**Tracker line.** Only when Sentry is found. `skipped — attachStacktrace on` when every event carries a stack.

**Policy line.** Present only when repository instructions withdrew a pattern; quotes the instruction and names the
category and sites it withdrew.

**Order.** Severity Critical → High → Medium → Low, then Impact High → Medium → Low, then the category order of Fields
below, then the path of the anchor. Number the findings from 1 in that order. A bare `#<n>` names the finding with
that number; `r<i> #<n>` in a `Read split:` sub-line names a finding of a reader's report.

**Finding.** One block per finding, each part a paragraph, in this order:

1. The heading `### #<n> · <Severity> severity · <Impact> impact · <Category>`.
2. `**Location:**` each `file:line` that the finding cites, the sites that its fields name included. The first is
   its anchor, with its path from the repository root.
3. The category's fields (Fields below). A field holds a name, a value of its list, or what is wrong in one or two
   sentences. Its content follows the category's evidence bar in SKILL.md, or the language reference's for a form it
   adds or a one-language category; Fields below gives only its form.
4. The evidence: the shortest excerpt of the code that the finding cites and that shows the issue, in a fenced block,
   with `…` for lines left out. Then, only when the finding rests on it, the comment or record that the finding uses
   as evidence, quoted to the sentence that matters.
5. `**Action:**` what to change.

**Code in a block.** Every name, path and expression is in backticks. Code of more than one statement that the
Action adds or rewrites goes in a fenced block after the sentence that introduces it. An Action that changes three or
more sites lists one site per bullet.

A block holds no reasoning that cleared the finding: no rule names, no other reading beyond the cross-reference that
**One site, one finding.** asks for, no trace, no remedy check that found nothing.

```md
# Exception Hunter Audit — {date}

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
- Language versions: {go 1.22 (go.mod) | requires-python >=3.11 | tsconfig lib es2022; node 20 (engines)}
- {Transport boundaries: {framework — files; non-request entry points}}
- {Tracker: {@sentry/* version; attachStacktrace} — message-event check ran}
- {Policy: "{quoted instruction}" — withdraws {category} at {sites}}
- {not read: {n} files — context budget}
- {Read split: {the line that hunter-runs writes} — only in a split run}
- {Run modes: split failed — {its message} — only when the run-mode split failed}
- Audit completed: {N} findings

## Findings

### #1 · Critical severity · High impact · Overbroad Handling

**Location:** `repo/order.py:41`, `svc/order.py:22`

**Handler:** `except Exception: return None`

**Written for:** NotFound (`None` read as "no order")

**Also catches:** `OperationalError` from `session.execute`, and caller `create_order()` inserts a second order

~~~python
try:
    return session.execute(q).scalar_one()
except Exception:
    return None
~~~

**Action:** `except NoResultFound: return None`

### #2 · Critical severity · Medium impact · Swallowed Errors

**Location:** `jobs/sync.py:40`

**Code:** `except OSError: return []`

**Kind:** `defaulted`

**Failure dropped:** `load_batch` raises `OSError` when the share is down, and `sync_all` marks the empty batch as
synced

~~~python
except OSError:
    return []
~~~

**Action:** Let the `OSError` propagate, so that `sync_all` fails the run.

## Recommendations (Priority Order)

{the Tooling block of Delegated to tools.}
```

## Fields

Each category's fields come after `**Location:**`, in this order, each as `**<field>:** <value>`.

### Swallowed Errors

`**Code:**` `except OSError: return []`; `**Kind:**` one of `dropped`, `logged-only`, `defaulted`, `skipped`,
`overridden`, `never-raised`; `**Failure dropped:**` `load_batch` raises `OSError` when the share is down, and
`sync_all` marks the empty batch as synced.

### Orphaned Async Failures

`**Code:**` `pool.submit(send_mail, user)`; `**Spawn form:**` a kept task never read, `executor.submit`, or
`Thread`; `**Consequence:**` the future is never read, so a failed send is lost.

### Overbroad Handling

`**Handler:**` `except Exception: return None`; `**Written for:**` the expected failure and its evidence (the narrow
type, the mapped value, a comment, or the name): NotFound, `None` read as "no order"; `**Also catches:**`
`OperationalError` from `session.execute`, and caller `create_order()` inserts a second order.

### Broken Error Chains

`**Code:**` `return errors.New(err.Error())`; `**Lost:**` one or more of `cause`, `stack`, `traceback`.

### Unmatchable Failures

`**Failure site:**` `raise RepositoryError(str(e))` at `repo/order.py:30`; `**Consumer:**`
`if "duplicate" in str(e)` at `svc/order.py:57`; `**Matches by:**` one of `message text`, `nil check`,
`builtin type`, `generic class`, `exception group`.

### Untranslated Boundary Errors

`**Direction:**` `inward` or `outward`; `**Failure:**` `ErrOrderNotFound` from `svc.Get`; `**Boundary:**`
`writeError` maps every error; `**Produces → should:**` the status pair for a wrong status (500 → 404), or `—` for
`inward` and for a transport error that a non-request entry point reaches, whose Boundary field names that entry
point.

### Double Handling

`**First handling:**` `log.Printf("load: %v", err); return err`; `**Second handling:**` `api/middleware.go:30`
logs every returned error.

### Poor Error Context

`**Code:**` `return nil, errors.New("user not found")`; `**Missing:**` one of `input`, `step`, `distinct text`,
`fixed text`, with who holds it: `input`: `id`, held by `Get`.

### Panic and Exit Misuse

`**Pattern:**` `panic("bad body")` in `go process(body)`; `**Reachable from:**` the entry point (`POST /orders`) or
`internal only`; `**Recovered by:**` the `recover` between the panic and the process boundary, or `none`.
