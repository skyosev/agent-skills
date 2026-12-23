---
name: senior-review
description: Strict senior-engineer review of a pull request, branch, path or codebase for design, over-engineering, failure handling, naming, tests and spec fit, saved as a report; then start the next step that the user picks.
disable-model-invocation: true
---

# Senior Review

Review the scope as a strict senior engineer and write a report. Every finding cites `file:line`, quotes the code, and proposes a concrete fix with its trade-off. The code stays unchanged until the user picks *fix* in the closing step. "Pull request" also stands for a merge request on GitLab.

## 1. Pin the scope

The prompt names the surface:

| The prompt names | Surface |
|---|---|
| one or more pull requests, by number or URL | the diff of each one, from its own base |
| "the PR", "the MR" or "the branch", with or without "current" | the branch that is checked out: the diff of its pull request, or of the branch when it has none |
| a path | the path. Look up no pull request |
| nothing | the whole codebase. Look up no pull request |

An empty diff ends the review here, without a report. A diff finding must be caused by the diff: untouched code is in scope only where the diff makes it wrong (a caller of a changed function, a sibling the diff forgot).

### The diff of a pull request

The host is GitHub when its name holds `github` or the path of the URL holds `/pull/`, else GitLab. Without a URL, it is the host of `origin`. Without an argument, both look-ups take the branch that is checked out.

| | GitHub | GitLab |
|---|---|---|
| Look up | `gh pr view [<number, URL or branch>] --json number,url,state,title,body,author,assignees,baseRefName,baseRefOid,headRefName,headRefOid` | `glab mr view [<number, URL or branch>] -F json` |
| Target branch | `baseRefName` | `target_branch` |
| `TARGET`, a commit of the target branch | `baseRefOid` | `diff_refs.base_sha` |
| `TIP`, the head commit | `headRefOid` | `diff_refs.head_sha` |
| The answer that means "no pull request" | `no pull requests found for branch` | `no open merge request available` |

In the commands below, `origin` stands for the remote whose URL is the repository of the pull request. In a clone of a fork it can be another one.

When the branch of the pull request is checked out and `HEAD` is not `TIP`, first settle which side is ahead. Fetch `TIP` by its id when it is not here, and ask `git merge-base --is-ancestor` in both directions. A count of the commits does not tell: after a force-push, an old checkout holds a commit that the pull request lacks.

- **`TIP` is an ancestor of `HEAD`:** the commits after it are not pushed. Review them too: `TIP` is then `HEAD`, and `TARGET` is `origin/<target branch>` after `git fetch origin <target branch>`.
- **`HEAD` is an ancestor of `TIP`:** the checkout is behind. `TIP` stays.
- **Neither:** one side was rebased. Ask which one to review, and name both commits.

Then print the commits and the diff:

```sh
{ git cat-file -e "$TARGET^{commit}" && git cat-file -e "$TIP^{commit}" || git fetch origin "$TARGET" "$TIP"; } &&
BASE=$(git merge-base "$TARGET" "$TIP") &&
git log --oneline "$BASE..$TIP" &&
git diff "$BASE..$TIP"
```

### The diff of a branch without a pull request

```sh
git fetch origin && git remote set-head origin --auto &&
BASE=$(git merge-base origin/HEAD HEAD) &&
git log --oneline "$BASE..HEAD" &&
git diff "$BASE..HEAD"
```

A branch whose look-up gives a merged or closed pull request takes this diff too, because its new commits are not in the old one. The closing message names the old pull request, so that the user can ask for it by number or URL.

Run each of the two blocks as one chain. A failed fetch then ends it, where separate commands would go on with an `origin/HEAD` of an earlier day.

### When the surface is in doubt

- **A look-up gives any error other than "no pull request"**, such as a time-out or a missing login, or empty `diff_refs`, as a merge request has in its first seconds: show the answer. For a pull request that the user named, stop. For a branch, ask whether to try again or to review it against the default branch.
- **A commit cannot be fetched, or no remote is the repository of the pull request:** stop and say so. The review is of that commit, and a newer one does not replace it.
- **There is no `origin`, it cannot be reached, or it names no default branch:** ask which branch is the base.

### The commits to read

The review is about the code at the head commit of each diff, and for a path or the codebase at `HEAD` as it is now, also when the branch moves while you work. The checkout is good enough only when it is at that commit and `git status --porcelain` lists no file that you read or test. Else read with `git show <commit>:<path>`, `git grep <pattern> <commit>` and `git diff <merge base>..<head>`, and run tests in a temporary `git worktree add --detach <directory> <commit>` that you remove.

Changes that are not committed are not part of the surface. Review the committed text of such a file, and name the file under `Exclusions` as one with local changes.

## 2. Load standards, spec and languages

- **Standards**: every file in the repo that documents how code is written: `CLAUDE.md` / `AGENTS.md` at the root and in each directory holding reviewed files, `CONTRIBUTING.md`, `CODING_STANDARDS.md`, testing guides. A rule covers its own directory and below. A documented repo rule overrides the lens in step 3 where they conflict.
- **Spec** (diff scope): issue references in commit messages, the title and body of the pull request from the look-up of step 1, a path the user passed, a spec under `docs/` matching the branch name (in a git worktree, also under the main checkout's `docs/process/`). When none exists, the Spec section is skipped and Scope says so.
- **Languages**: hold each file to its own language's idioms and conventions. A language's verbose idioms (Go's explicit error checks, Java's checked exceptions) are idioms, not findings.

## 3. Apply the lens

Read every file in scope and apply every section below to it. Fowler smell names in parentheses are labels to use in findings.

For a large scope, dispatch one subagent per lens section, pasting it that section, the scope with the commits to read and how to read them (step 1), and the standards list.

### Design

- **Fix the state, not the reader.** A reader guards against state that should never exist (empty, half-built, duplicate) instead of the writer preventing it at creation or normalizing it in the constructor. An invariant the data store could declare (primary key, unique key, NOT NULL with a valid default) is enforced in application code instead. A view returns a value every query must patch. A guard that explains when the bad state is harmless, or relies on an invariant enforced elsewhere, marks the fix in the wrong place.
- **Reshape, don't add beside.** A new function sits next to an existing one and every caller calls both as a pair, each taking its own lock or doing its own lookup. A branch returns a placeholder (empty value, stub object) that callers never read, so the return type is wrong.
- **One owner per decision** (Duplicated Code). The same default, fallback, conversion, validation, parse, constant or lookup appears in two layers. Data is encoded only to be decoded again. Data the caller already holds is fetched again by ID. Two functions or types differ in one field. A stored value is derivable from data already held. Code turned lenient to absorb input that is wrong at its source (a misspelled config key, a bad manifest).
- **Dependencies point inward.** Domain code imports I/O, a file format, a framework or a service. A domain type is named after the tool that fills it. Storage-only fields (`created_at`, join keys) sit on domain types no domain rule reads them from. Shared code holds one integration's or vendor's names, statuses or special cases. A business decision lives in a query or loader. An interface is declared beside its only implementation instead of in its consumer, with more methods than the consumer calls. A check or loop sits in the composition root instead of the component it concerns.
- **Idiomatic code.** A pattern fights the language: hidden dependencies (globals, init side effects) where explicit ones are idiomatic, inheritance where composition fits, a module layout nested deeper than its responsibilities.
- Also label: Feature Envy, Data Clumps, Primitive Obsession, Repeated Switches, Shotgun Surgery, Divergent Change, Message Chains, Refused Bequest. These are judgement calls: write "possible Feature Envy".

### Over-engineering: name the consumer

Every parameter, field, method, endpoint, config value, flag, migration and fallback has a consumer: code that reads it, or a stated requirement.

- A parameter every caller passes as nil, zero or the same constant.
- A field written but never read, or read only by tests.
- A guard, filter or special case lacking either an input on which it changes the result, or code that writes that input. A test that builds the input by hand is not that writer.
- Public visibility with no caller outside the module; a test is not that caller.
- A layer that only forwards (Middle Man): a wrapper around one call, a type that only delegates, a once-called helper hiding no detail. A factory, manager or registry with one product. Configuration or plugins for behaviour that never varies. A generic solution for one concrete case (Speculative Generality).
- An old flow left in place after a new one replaced it.
- Defaults copied from a ported dependency (timeout, retry count, sampling) that nobody chose.
- A migration, backfill or compatibility shim with no real data or clients to act on.
- A public contract (API field, event, file format) with real clients changed by removal or rename instead of by addition plus deprecation.
- Tell-tales: "for completeness", "for parity", "in case we need it later", a suppressed unused-code warning, an unexplained copied number.

### Failure handling

- **Make failure and absence explicit.** An error discarded, or logged followed by `return 0` / empty. Not-found returned as an empty value. A `default` branch that silently does nothing, with no comment saying why. Any error treated as not-found. Input from outside the process (request, file, message) able to crash it instead of becoming a validation error. Expected failures (not found, invalid, conflict) sharing one generic error instead of distinct types mapped at the boundary (404, 400, 409; only the unexpected becomes 500). A missing value stored as zero where zero is also valid; a nullable type where no reader treats absence differently. Only the first element of a list handled.
- **Errors say what and where.** An error returned unchanged across a module boundary. A message naming no input (file, row, ID, key). Two return sites with identical text. Identifying values in message text where an error tracker groups by message (they belong in structured fields). One failure logged and returned, so several layers log it. A log level that does not match how expected the event is.

### Names and comments

- **Names tell the truth.** A name the behaviour has outgrown (`Get` returning a list, `disabled` meaning "active only"). One concept with different names across database, code, API and docs. A prefix repeating the package or enclosing type. A message or doc true for only one of the cases it covers.
- **Comments say what the code cannot.** A comment restating the code or walking through the algorithm. Task history ("now uses", "changed to", "on client feedback"). An `IMPORTANT` or "used by X" claim that the code contradicts: verify it. An external constraint (vendor bug, protocol rule, regulation) without its source; a workaround without its removal condition. An invariant a type, assertion or test could enforce. A doc comment missing units, side effects or errors the signature cannot state.

### Tests: each can go red

For each test, name the code change that turns it red. Flag the test when none exists.

- Asserts call counts, call order or mock calls where the caller-visible outcome (return value, stored row, sent message) is the contract.
- Expected value computed by the code under test, or round-tripped through the same structs that parse it.
- Asserts a value the test itself assigned, or that a double returns what it was told; a double that answers any argument where the subject passes its result through.
- Failure path untested: that later steps did not run and nothing was stored.
- Test data stating more than the case depends on, where a shared builder or fixture exists.
- Depends on state another test created.
- Production code reshaped to suit a test.
- Tests a removed symbol stays removed, a source file's text, the language's own library, or that a non-nullable ID is not null. A test title that names a behaviour the assertions don't check.
- Coverage and level: critical paths and edge cases untested; unit tests for logic, integration tests for boundaries, end-to-end for critical flows; mocks at internal seams coupling tests to implementation; brittle setup. The project's testing guide, when one exists, is followed.

### Diff scope only

**Every hunk serves the change.**

- A hunk the stated goal does not need: a changed deploy trigger, a reformatted file, a rename in otherwise untouched code.
- A removed or weakened assertion with no reason in the PR description.
- Debug code, commented-out code, comments or TODOs the change made untrue.
- A field, handler or setting silently dropped by a merge or automated migration: check every removed line.
- A missing sibling: the change adds a variant (enum value, message type, state) or changes how a concept is built, and a place that lists or builds its siblings was not updated. Search for those places.

**Spec**, when one was found: requirements missing or partial; behaviour nobody asked for (scope creep); requirements implemented wrongly. Quote the spec line.

### Repo standards

A violation of a rule loaded in step 2: cite the file and quote the rule.

## 4. Verify each finding

Re-open the cited code and _refute_ the finding: search for the consumer you claim is missing, the earlier layer you claim duplicates the decision, the test you claim is absent. Keep only findings that survive. Also drop: in diff scope, issues the diff did not cause; what a linter or compiler already enforces; code silenced on purpose with a stated reason; the language's own idioms; nitpicks a senior engineer would let pass.

## 5. Write the report

Save as `YYYY-MM-DD-senior-review-{model}.md` in the session folder of the work under review: the folder under `docs/process/` that holds its spec or plan, else a new `docs/process/YYYY-MM-DD-<what was reviewed>/`, in the main checkout when you run in a git worktree. A report name is used once: when the file exists, add `-2`, then `-3`. A second report under the old name would replace the first one and continue its review rounds.

Write a heading, section or list only when it holds at least one item; a clean area is simply absent from the report.

````md
# Senior Review — {date}

## Scope

- Surface:
  - diff {merge base}..{head commit}, branch {name} into {target branch}, {URL of the pull request}{, {n} commits not pushed}
  - diff {merge base}..{head commit}, branch {name}, no pull request
  - {path or "codebase"} at {commit}, branch {name}
- Files: {count, or list when under 15}
- Standards read: {files}
- Spec: {source, or "none found"}
- Exclusions: {what was skipped and why}

## Spec

- **Missing**: {requirement} — "{quoted spec line}" (finding {n})
- **Scope creep**: {behaviour} at `file:line` (finding {n})
- **Wrong**: {requirement} at `file:line` — "{quoted spec line}" (finding {n})

## Must-fix

### 1. {Rule or smell}: {one-line claim}

`path/to/file.ext:42`
```{lang}
{the exact code}
```
**Why:** {consequence, concretely}
**Fix:** {the change}
**Trade-off:** {what it costs, or "none"}

## Should-fix

## Consider
````

Severity:
- **Must-fix**: wrong behaviour, data loss, a hidden failure, a missing spec requirement, a critical path with no test able to fail.
- **Should-fix**: a design violation that makes the next change harder, over-engineering, a misaligned test level, a non-idiomatic pattern.
- **Consider**: minor simplifications, naming, test ergonomics, documentation gaps.

Number findings across the whole report. Each line under `Spec` is also a finding with a Fix, and ends with the number of that finding.

`Surface` has one line for each diff, path or codebase, in the form of the template that fits it: later steps read the commits, the branches and the pull request from it. Write each commit as its full id, because a fetch takes no short one. Write `branch none` when no branch is checked out. With several pull requests, each finding names its own after its place, as in `path/to/file.ext:42` (!12), and cites the code at the head commit of that one.

## 6. Closing step

End your turn with the closing message and, below it, the question which step comes next, with numbered options. Put the recommended one first and mark it. AskUserQuestion does not fit here, because the user must read the message first. The pick is the confirmation, so start it yourself, also when you recommended another one.

When the user returns from a review loop, first read [`after-review-loop.md`](../review-loop/references/after-review-loop.md). It says how the loop ended, what you answer first, and what then decides the recommendation. Then look each pull request of the report up again: its head commit, its state and its assignees can have changed.

### Recommend

Take the first row that matches. The first row holds the *review* condition.

| State | Recommend |
|---|---|
| No finished loop on the report as it stands now | *review the report* |
| In the last loop, the last review of a reviewer says `Open severity: high` or `critical` | *review the report* |
| The report has no finding | *stop here* |
| One pull request, not the user's | *put it on the pull request as drafts*, or *stop here* when that pick is not in the list |
| Several pull requests, at least one not the user's | *stop here* |
| Only pull requests of the user, or none (a path, the whole codebase, a branch without one) | *fix the findings* |

A pull request is the user's when the account of the user on its host wrote it or is assigned to it:

| | Account | Compare with |
|---|---|---|
| GitHub | `login` of `gh api --hostname <host> user` | `author.login`, `assignees[].login` |
| GitLab | `username` of `glab api --hostname <host> user` | `author.username`, `assignees[].username` |

When a row needs the owner and the pull request or the account cannot be read, such as without a login, recommend *stop here*, name the cause, and say that `next` runs this closing step again.

A Fix that leaves a decision open changes nothing here, and you do not ask about it yet: a draft states the decision for the author, and *fix* asks the user for it.

### The picks in the list

- *Review the report* and *stop here*: always.
- *Put it on the pull request as drafts*: when the report has a finding and names exactly one pull request. When its `Surface` counts commits that are not pushed, the pull request must hold them by now: fetch its head commit, and `git merge-base --is-ancestor <reviewed head> <head of the pull request>` succeeds. Otherwise leave the pick out, and say in the message that the pull request lacks these commits and that they must be pushed first. A merged pull request keeps the pick, and the message says that it is merged.
- *Fix the findings*: when the report has a finding.

### Closing message

```text
Senior review written: docs/process/2026-03-02-invoice-export/2026-03-09-senior-review-opus-5-5.md
MR !12 · 2 must-fix · 7 should-fix · 3 consider

Must-fix:
1. The export drops the last page of every result
2. A failed upload is logged and reported as done

Recommended: review the report.
Why: no other agent has checked these findings.

1. Review the report (recommended)
2. Put it on the merge request as drafts
3. Fix the findings
4. Stop here
```

The second line names the surface, then each severity that has a finding, or `no findings`. `Must-fix:` lists the titles of those findings, when there are any. On the return from a review loop, [`after-review-loop.md`](../review-loop/references/after-review-loop.md) gives the first two lines, and the list of must-fix findings stays out.

### Review the report

Read [`start-review-loop.md`](../review-loop/references/start-review-loop.md) and follow it on the report.

### Put it on the pull request as drafts

Read [`pr-comments`](../pr-comments/SKILL.md), because the Skill tool cannot load it, and follow it with the URL of the pull request and the path of the report.

### Fix the findings

First ask the user each decision that the Fix of a finding leaves open, and write the answer in that Fix. When the user must read more than the question itself, end your turn with that text and the question below it, with numbered options.

Then ask who fixes: this session, a fresh sub-agent or a new session. Without a tool for sub-agents, offer the other two. All three get this instruction. For a new session, print it as the prompt:

```text
Read <absolute path of the report>. Fix its findings, each as its Fix says, <where>. Leave the checkout of the user on its branch: use a git worktree when you need another one. First check each finding against the code as it is now. Leave a finding that no longer holds or that needs a decision, and say why. Report, for each finding, what you changed and which check shows it.
```

`<where>` comes from `Surface`. The first row that matches wins:

| Surface | `<where>` |
|---|---|
| Several pull requests | `each on the branch of the pull request that it names, in this order: <branches, each one after the branch that it targets>. Carry a change only into the branches that target the changed branch, directly or through another one` |
| The branch is merged, gone or the default branch, or it is `none` | `on a new branch from <default branch on origin>` |
| Any other branch | `on the branch <name>` |

### Stop here

Print the command for each other pick in the list, so that a new session can go on:

- `/review-loop <path of the report>` (in Claude Code inside tmux)
- `/pr-comments <URL of the pull request> <path of the report>`
- the instruction of *Fix the findings*
