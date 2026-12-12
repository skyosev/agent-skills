---
name: exception-hunter
description: Audit Go, Python, or TypeScript code for failure handling that hides, misreports, or loses failures — swallowed errors, orphaned async work, overbroad handlers, broken error chains, unmatchable failures, untranslated boundary errors, double handling, poor error context, panic and exit misuse. Defaults to the codebase.
disable-model-invocation: true
---

# Exception Hunter

Audit code for **failure handling that hides, misreports, or loses failures** — a failure that is raised,
propagated, caught, or converted by accident instead of on purpose: `except Exception: return None` in a `find_order`
whose caller then creates a second order, an `ErrOrderNotFound` that the transport boundary maps to 500, a panic on
request input in a goroutine that a handler spawns. Goal: **every failure reaches
code that acts on it, keeps the cause and the identity its readers need, and gets the status its kind calls for.**

In this skill, an **exception** is any failure a callee reports, in the form each language reference's Language facts
name. A panic is not an exception; it is named a panic.

**Not covered (owned by other hunters):** nil dereferences (a result used before its error is checked included),
zero-value traps, context misuse, races, exhaustiveness of a data variant set (a `default` arm that does nothing) (→
invariant-hunter); type-system bypasses (one inside a `catch` included), an unnarrowed catch binding (no hunter owns
them); redundant wrapping words, linter suppressions (→ slop-hunter); duplicated error-handling code, reinvented
`errors.Is` / `errors.As` walks, hand-rolled `errors.Join` (→ simplicity-hunter; `if err != nil` repetition is never
complexity); scattered `.catch()` calls (no hunter owns them); not-implemented panics, throws, and raises in
implementors, silent zero returns in one implementor of a contract type (→ solid-hunter's Broken Substitution);
documentation of the failures callers match — `Raises:`, `@throws`, Go sentinels — when the design is sound (→
doc-hunter); `init()` that can fail (→ smell-hunter's `init()` Abuse); import edges, external types in exported
signatures, a provable `ImportError` from an import cycle (→ boundary-hunter); error handling inside tests, missing
error-path tests (→ test-hunter); internal detail in error responses and logs, auth decisions that fail open on an error
(→ security-hunter). Where ownership is *contested*, the category's **Ownership:** note in What to Hunt is
authoritative.

Hunter names are unsuffixed. A hunter not installed under that name is installed per language
(`perf-hunter-py`, `perf-hunter-ts`): route to the one matching the finding's language.

## Quick Reference

Category names are canonical: the heading here, in What to Hunt, and in the report are identical. Each language
reference holds its forms of each category, scans, version gates, transport frameworks, and the classes it leaves to
tools.

| Category | Core signal | Required evidence | Action |
| -------- | ----------- | ----------------- | ------ |
| Swallowed Errors | A received failure that no code acts on | The failure dropped, and what the caller gets instead | Propagate, or recover with a stated reason |
| Orphaned Async Failures *(Python)* | Async work whose failure has no observer | The spawn site, and that no await, result read, or handler exists | Await, keep and read the task or future, or use a group |
| Overbroad Handling | A handler that acts on failures it was not written for | The expected failure, and one other failure that reaches the handler | Narrow the catch to the expected failure; let the rest propagate |
| Broken Error Chains | Wrapping or reporting that drops the cause, stack, or traceback | What is lost | Keep the cause, stack, or traceback in the wrap and the log call |
| Unmatchable Failures | A caller must tell a failure apart and cannot, except by text or a wrong type | The consumer and how it matches | A sentinel, type, or class the caller matches by identity |
| Untranslated Boundary Errors | A failure crosses a layer in the wrong vocabulary | Direction, the failure, the boundary; for `outward`, the status produced and the status its kind calls for | Translate in the adapter; map at the transport boundary |
| Double Handling | One failure handled at more than one layer | Both handling sites | Log at the boundary or return; not both |
| Poor Error Context | The final message cannot name the failing step or input | The missing step or input, and who holds it | Add the operation and the identifying input once, at the layer that holds it |
| Panic and Exit Misuse *(Go, Python)* | A panic or process exit for a failure that external input or the environment can cause | The entry point that reaches it, and what recovers it | Return an error; panic only on violated internal invariants; exit only from the entry point |

## Core Principles

1. **Scans nominate; reading decides.** Nothing is a finding until Phase 3 has read the handler, the
   failure's source, and the path to the boundary.
2. **Every handler has a job.** Recover, translate, add context, or report at a boundary. A handler that does none of
   these is the finding. A handler that does its job for failures it was not written for is Overbroad Handling.
3. **Handle once.** One layer reports a failure; the others pass it on with context.
4. **Expected failures carry identity when a caller branches on them.** A sentinel, a type, or a class, never
   message text.
5. **Translate at the edges.** The adapter translates external failures; the transport boundary maps domain failures
   to statuses; nothing in between decides either. One exception: a transport error raised in a unit that only the
   request path reaches (Untranslated Boundary Errors).
6. **Respect the language.** Each language reference states how its failures wrap, chain, and match. Severity follows
   what the language actually loses.

## Terms

- **Handler** — code that receives a failure: a catch block or callback, an error check, a panic recovery, a
  framework error handler.
- **Expected failure** — the failure a handler was written for. Evidence, in order: the narrow type it names, the
  value it maps the failure to (an empty value that callers read as not-found), a comment, the function's name
  (`find_or_create`).
- **Adapter** — a unit that calls an external library's operations (opens the session, runs the query, sends the
  request) for the rest of the code. It is the adapter for the calls it makes, and translating their failures is its
  job. A library can have several (an order repository and a user repository). A unit that matches a failure from a
  call another unit made is outside the adapter, however many adapters exist. A unit that imports the library only
  to catch its exception types is not an adapter. When no unit wraps the library for others, each caller is the
  adapter for its own calls, and there is no inward finding (Untranslated Boundary Errors does not ask to create a
  layer).
- **Transport boundary** — code that turns a result into a protocol response: an HTTP handler, middleware, or
  registered exception handler; a gRPC method or interceptor; a queue consumer's ack or nack; a CLI's exit code.
- **Process boundary** — where a failure has no caller to go to: the program's entry function, the top function of
  work it spawns, a worker loop, a task runner.
- **Write path** — code whose failure leaves persisted or sent state wrong: a DB write or commit, a file write or
  close, a message publish, a payment or e-mail call.
- **Message event** — a Sentry event with a message and no stack trace or exception, so Sentry groups it by message.
  Sentry groups an event by its stack trace first, then by exception type and value, and by message only when
  neither exists; the message fallback uses the text without its parameters when it has them (Sentry event-grouping
  docs). Each language reference names its message-event form, or says it has none.
- **Cancellation** — a stop the caller asked for, not a failure: the caller's cancel of the current work, a deadline
  the caller set (the incoming request's), an HTTP client disconnect; each language reference names its forms. A
  timeout this code sets for its own outbound call is a failure, not a cancellation.
- **Target scope** — the files a finding may anchor at; every other file is read as context (Phase 1 step 4, Two
  surfaces).

## What to Hunt

A category that more than one language has is stated here in terms every language shares: definition, signals,
evidence bar, Severity, and Ownership. Its forms in each language — the syntax that signals it, its Action, an
evidence or Severity rule a form fixes — are in that language reference's per-category content, Not-a-finding list,
and Applicability note. A one-language category points to its reference for its signals, Not-a-finding cases,
evidence bar, and Action.

### Swallowed Errors

A failure the code received — caught, checked, or rejected — and then neither handled, propagated, nor reported. The
caller gets a success-shaped result.

**Kinds** (the report's Kind field):

- `dropped` — nothing happens.
- `logged-only` — logged, then the code continues as on success.
- `defaulted` — replaced by an empty, false, or zero value.
- `skipped` — `continue` in a loop; only the first of several collected errors returned; collected results whose
  failures are never read; a form the language reference adds.
- `overridden` — a later statement replaces it, or a panic recovery discards it.
- `never-raised` — an error built and never raised.

**Signals:** the kinds above; each language reference's scans carry the markers.

**Not a finding:**

- A best-effort operation whose comment states why the failure is safe to drop, and the code confirms it: a logger
  flush, a metrics or telemetry emit, a cache fill. The comment is a claim to verify.
  It is a finding on a write path whatever the comment says, and with no comment.
- A degraded fallback that logs at warn level and says why in a comment (a stale cache served while the origin is
  down).
- Loop termination by contract, in the forms the language reference names.
- A single, named failure whose suppression is the intent (a delete-if-exists).
- A process-boundary catch-all that logs once and continues the loop with the next independent item (a queue
  consumer that nacks the message).

**Evidence bar:** the Failure dropped field names the callee and the failure it can report. For `defaulted`, it also
names what the caller does with the default (the empty value → the caller creates a new order). For a justifying
comment, it names the code that confirms or contradicts it.

**Action:** propagate; or recover with a comment that states why the failure is safe.

**Ownership:** suppressing the current task's own cancellation (caught and not re-raised) is here: it breaks the
caller's cancellation. A return of neither a value nor a failure, with no failure received, is not here: it is an
absence contract (doc-hunter's Undocumented Contracts; a nil dereference that follows is invariant-hunter's Nil Pointer
Risks). The same return in one implementor of a contract type that promises a value or a failure is solid-hunter's
Broken Substitution.

### Orphaned Async Failures *(Python)*

Async work started with no path for its failure to reach code that acts on it. Signals, Not-a-finding cases,
evidence bar, and Action: `references/exception-python.md`.

### Overbroad Handling

A handler written for one failure that also catches others and treats them the same way.

**Signals:**

- A catch-all mapped to one meaning, such as a not-found value or failure: a lost connection becomes a missing
  record.
- A `try` body with several calls whose failures need different handling, under one handler. The line count is not
  evidence.
- A retry that catches failures it cannot fix by retrying: one with no failure filter, or a filter that accepts every
  failure (the language reference names its forms, and a library default where one applies); a retry around a
  non-idempotent write. Attempt limits, backoff, and jitter are not judged.
- A cancellation (Terms; a deadline counts only when the caller set it) logged at error level. No other log-level
  choice is judged.

**Not a finding:**

- A catch-all at a transport or process boundary that logs once and converts to a 500, a nack, or an exit code. A
  cancellation it logs at error level is still a finding (routing rule 6).
- A catch-all inside the adapter that translates every failure into the adapter's own failure and keeps the cause.
  It claims no narrower meaning; the same handler raising a not-found failure is a finding.
- A `try` body whose failures all need the same handling.
- A retry around an idempotent call whose every failure the code shows is transient.

**Evidence bar:** the Written for field names the expected failure and which evidence from Terms gave it (the narrow
type, the mapped value, a comment, or the name). With none, it is not Overbroad Handling: routing rule 1 decides.
The Also catches field names one other failure that reaches the handler: a statement in the `try` body, or a failure
the callee documents or returns.

**Action:** narrow the handler to the expected failure, by the match the language reference names; let every other
failure propagate; classify before retrying.

**Ownership:** a handler with no expected failure that drops everything is Swallowed Errors (within-skill routing).

### Broken Error Chains

Existing information about a failure — its cause, stack, or traceback — is lost while the failure is wrapped,
converted, or reported.

**Signals:**

- A custom error type that receives the failure it wraps and does not hand it on to the language's chain
- A new failure built from the old one's message text
- A failure converted into a Result or error object without its cause
- A form the language reference adds

**Not a finding:** a custom error type that drops a cause no call site passes to it.

**Evidence bar:** the Lost field names what is gone (`cause`, `stack`, `traceback`).

**Action:** keep the cause in the wrap or the custom type, in the form the language reference names; log the error
itself, not its message.

**Ownership:** wrapping-message *redundancy* (a wrap whose words add nothing, a wrap at every layer) is slop-hunter's
Unnecessary Error Wrapping. How a caller matches the failure is Unmatchable Failures. The three compose: wrap with the
cause, wrap once, match by identity.

### Unmatchable Failures

A caller needs to tell a failure apart, and the failure gives it no identity to match: only its message text, or an
identity check that wrapping breaks.

**Signals:**

- Matching by message text
- A generic failure at a site whose caller must branch on its kind
- A form the language reference adds

**Not a finding:**

- A documented code field (an OS error code, an RPC status code, an HTTP status on a response error; the language
  reference names its forms). Matching a library's code outside its adapter is Untranslated Boundary Errors.
- A generic failure that no caller branches on. Not every failure needs a class.

**Evidence bar:** the Consumer field names the caller that branches on the failure, or the boundary that cannot map it
and so returns 500. No consumer → no finding. Location is the consumer's match site. A form the language reference
adds states its own evidence and Location. Only the Location must be in the target scope; the other site is read as
context.

**Action:** an identity the caller matches — a sentinel, a type, or a class — in the form the language reference
names.

**Ownership:** documenting which failures callers match is doc-hunter's Undocumented Contracts; doc-hunter reports it
only when the design is sound. A sibling hand-rolling a walk of the cause chain is simplicity-hunter's Reinvented
Primitives. Base classes and an `Error` suffix with no consumer are style, never a finding here.

### Untranslated Boundary Errors

A failure crosses a layer in the vocabulary of the wrong layer. Two directions (the report's Direction field):

- `inward` — an external library's failure, type, or code is caught or matched outside its adapter.
- `outward` — the transport boundary maps a failure to the wrong status, or a non-transport unit decides the status:
  - an expected domain failure reaching the generic 500 (NotFound → 500);
  - every failure mapped to one 4xx, which hides real 500s;
  - gRPC `Internal` (or `Unknown`) for a not-found or invalid-argument failure;
  - a transport error (the language reference lists its forms) raised in a unit that a non-request entry point (a
    worker, a CLI command, a scheduled job) also reaches. The worker or CLI gets an HTTP error it cannot map.

**Not a finding:**

- Matching inside the adapter. That is the adapter's job.
- A library that no unit wraps for others: each caller is the adapter for its own calls (Terms). The skill does
  not ask to create layers.
- A transport error raised on the request path in a unit that no non-request entry point reaches. The language
  reference's Transport frameworks say how the request path maps it, so no repository policy is needed to allow it.
- A status choice the kind leaves open (400 or 422 for invalid input, 401 or 403 at the edge between them) that
  follows the convention of the project's other handlers.

**Evidence bar:** `inward`: the library the failure comes from, the adapter that exists for it, and the catch site
outside it. `outward` wrong status: the failure's origin, the boundary path it takes, the status it produces, and the
status it should produce. The status is wrong when the kind fixes it (an expected failure → never 500 or `Internal`;
not-found → 404 or `NotFound`; conflict → 409 or `AlreadyExists`), or when this site disagrees with a convention the
other handlers share. `outward` transport error: the raise site and the non-request entry point that reaches it.

**Action:** translate the external failure into a domain failure in the adapter; map domain failures to statuses at
the transport boundary only (one registered handler or one mapping function).

**Ownership:** an import edge from a domain unit to an in-repo infrastructure unit is boundary-hunter's Dependency
Direction Violations. An external type in an inward unit's exported signature is boundary-hunter's External Type
Leaks. Internal detail in an error response body (stack, SQL, path, the failure's message sent to the client) is
security-hunter's. Error-response shape and `Content-Type` are not judged. Here: the failure's translation and its
status.

### Double Handling

One failure handled at more than one layer, so it is logged several times or caught and re-raised for nothing.

**Signals:**

- Log and propagate: the handler logs the failure, then returns or raises it.

**Not a finding:**

- A log line that records a different event: a retry attempt at debug or warn level, a degraded fallback.
- A log at a process boundary (Terms), where returning is impossible.

**Evidence bar:** the First handling and Second handling fields. For log-and-propagate, the second site is the layer
that logs the same failure again: the boundary handler, or the framework's documented default where the language
reference's Transport frameworks state one.

**Anchor:** the first handling site: the inner handler that logs and propagates, or that catches and re-raises.

**Action:** return (with context) or log at the boundary; not both.

**Ownership:** duplicated error-handling code across functions is simplicity-hunter's.

### Poor Error Context

The final message cannot name the failing step or the failing input, or it puts identifying values where a grouping
tracker needs fixed text.

**Signals:**

- A message that names no input.
- Two return sites in one function or module with the same message text.
- A message event (Terms) whose message is interpolated. Under default message grouping, interpolated ids can split
  one failure into many Sentry issues. A fingerprint the code sets overrides that grouping: not a finding (the
  language reference names where the code sets one). Grouping rules configured in Sentry itself are not checked.

**Not a finding:**

- A fixed message whose callers on the path add the input (a sentinel that the caller wraps with the id). The context
  belongs at the layer that holds it, and that layer supplies it.
- A wrap that would repeat what the inner failure already says.
- A failure that must stay unwrapped by contract, in the forms the language reference names.
- A missing step, where the language's failures carry a stack or traceback that names it. Each language reference
  lists the Missing values it uses.
- Interpolated values in an error value: Sentry groups those by stack.

**Evidence bar:** the Missing field names what is missing (`input`, `step`, `distinct text`, `fixed text`) and who holds
it (the caller's variable). For a message event, the Scope's Tracker line.

**Action:** add the operation and the identifying input once, at the layer that holds it, in the form the language
reference names, or as a field of a custom error that a reader uses; for a message event, fixed text with the values
as event data.

**Ownership:** words that add nothing (a wrap that only says "error", `"failed to X: failed to Y"`) are slop-hunter's
Unnecessary Error Wrapping. Here: information that is missing.

### Panic and Exit Misuse *(Go, Python)*

A panic or process exit for a failure that external input or the environment can cause, or a panic recovery used to
carry on.

**Signals:**

- A panic for a failure that external input or the environment can cause: input validation; an I/O, DB, or network
  failure; library code on a caller's input
- A panic recovery that continues normal execution
- A panic in spawned work with no recovery in it
- A process exit outside the entry point
- A form the language reference adds

**Not a finding:** a not-implemented panic or throw in an implementor: solid-hunter's Broken Substitution.

**Evidence bar:** the Reachable from field names the entry point (a handler, an exported function, an initializer) or
`internal only`. The Recovered by field names the recovery between the panic and the process boundary, or `none`,
including one the transport framework performs; the language reference names those, and when a panic is therefore
Critical.

**Action:** return an error for anything external callers reach; keep a panic for unreachable code and violated
internal invariants, with a message that names what was found; recover only at the top of spawned work and in request
middleware; exit only from the entry point.

**Ownership:** an initializer that can fail is smell-hunter's `init()` Abuse; the panic inside it is here only when
external input reaches it.

### Within-skill routing

One site, one finding. The rules, in order:

1. **Expected failure decides Overbroad vs Swallowed.** A handler with an expected failure (Terms) that also
   catches others → Overbroad Handling. A handler with none that drops the failure → Swallowed Errors.
   A catch-all that returns the empty value in `find_by_id` → Overbroad (the empty value means not-found). The same
   handler in `sync_all` → Swallowed (`defaulted`). At a transport boundary, a catch-all that maps every failure to
   one 4xx → Untranslated Boundary Errors (`outward`), whatever its expected failure.
2. **Log then default is Swallowed.** A handler that logs and returns a default is `logged-only` or `defaulted`, never
   Double Handling. Double Handling needs the failure to propagate after the log.
3. **External identity outside the adapter is Untranslated, unless the handler is also wrong.** An external library's
   failure matched by text or code outside its adapter → Untranslated Boundary Errors (`inward`). An internal failure
   matched by text → Unmatchable Failures. A failure that reaches the generic 500: no identity to map → Unmatchable
   Failures; an identity the boundary does not map → Untranslated Boundary Errors (`outward`). A handler outside the
   adapter that also drops the external failure or maps failures it was not written for → Swallowed Errors or Overbroad
   Handling (rule 1); its Action also moves the translation into the adapter. Untranslated Boundary Errors (`inward`)
   takes the handler only when it is otherwise correct.
4. **A dropped cause or stack wins over Poor Error Context.** A wrap that drops the cause and names no input →
   Broken Error Chains; the Action also adds the input.
5. **Spawned work.** A spawned function that drops a failure it received → Swallowed Errors. A panic in spawned work
   → Panic and Exit Misuse.
6. **Cancellation** (Terms: the current task's own, or the caller's deadline). Caught and not re-raised →
   Swallowed Errors. Logged at error level, then propagated or handled → Overbroad Handling.
7. **A justifying comment** is judged with its site, in the category of the site. It is never a separate finding.
8. **A log call that drops the stack**, or a message event with an interpolated message, in a handler that is a
   Swallowed Errors or Double Handling finding → that category; its Action also logs the error with its stack, which
   also ends the message event. Broken Error Chains or Poor Error Context takes the log call only when the handler is
   otherwise correct.
9. **A panic recovery that carries on.** Its value discarded → Swallowed Errors (`overridden`). Its value read, then
   normal execution continues → Panic and Exit Misuse.
10. **A catch-all that converts every failure into one narrower failure without its cause** → Overbroad Handling; its
    Action also keeps the cause. Broken Error Chains takes the conversion only when the catch claims no narrower
    meaning (an adapter catch-all that raises or returns the adapter's own failure), in the forms the language
    reference names.

## Applicability

Seven categories apply in Go, Python, and TypeScript. Orphaned Async Failures applies in Python only, and Panic and
Exit Misuse in Go and Python only; in Python it covers exit calls only. Each language reference's Applicability
table states the language's markers.

## Test-code scope

**Test files are excluded from every category.** Error handling inside a test (a `try` / `catch` that makes the test
pass whatever happens) is test-hunter's Inert and Weak Tests; an ignored `err` in a test is no hunter's. A missing test
for an error path is test-hunter's Coverage Gaps. Test paths are listed in each language reference. The exclusion is by
path: a helper imported by production code from a non-test path is audited; a production helper under `tests/` is not.

## Severity and Impact

Every finding carries **both**. They answer different questions and routinely diverge.

**Severity — behavioral risk if left as-is.** It measures consequence, not confidence.

- **Critical** — the finding names the triggering failure, the wrong outcome (data loss; corrupted or duplicated state;
  success reported for a failed write; a process crash from external input), and why nothing contains it. Examples:
  a broad suppression around a write whose caller reports success; a catch-all that returns the empty value in
  `find_order`, whose caller creates a new order on it, so a DB outage creates duplicates; a panic from request input
  that no recovery contains.
- **High** — a silent wrong result or a wrong status awaiting the first failure: a read path that swallows a failure
  and returns empty; any error mapped to not-found or 404; a swallowed cancellation of the current task (the task can
  no longer be cancelled); an expected domain failure that reaches the generic 500; an Orphaned Async Failure off the
  write path; a form the language reference marks High.
- **Medium** — the failure is handled correctly, and diagnosing it costs more than it should: a cause, stack, or
  traceback lost; a failure logged twice; a message with no input crossing a module boundary; an untranslated
  external failure with correct behavior today; a transport error raised in a unit that a worker or CLI also reaches.
- **Low** — hygiene: a cancellation logged at error level; an interpolated message event.

Critical needs the caller's behavior. A caller outside the target scope is read as context; when it cannot be found,
the finding states the consequence as unknown and takes High at most.

**Impact — how much the change is worth:** defect exposure reduced, cognitive burden reduced, surface affected.
Contextual; never derived from occurrence count.

- **High** — substantial reduction on code read or changed often
- **Medium** — clear improvement on a moderately reached surface
- **Low** — clears the evidence bar but touches a small, rarely hit surface

## Audit Workflow

### Phase 1: Gain Context

**Run modes.** Outside **Party mode**, in Claude Code, a run can split its reading over several readers and pair
Codex readers and checkers with them. This needs the Agent tool with a `model` and an `effort`, and a background Bash
command. There, **Context budget.** (step 1) waits until step 4 ends. When step 4 wrote at least one eligible list
and `<hunter>/../hunter-runs/SKILL.md` exists, where `<hunter>` is the directory this SKILL.md was read from, read
that file and follow it. Otherwise **Context budget.** applies as written, and the run goes on in this session.

1. **Resolve the raw manifest.** Scope may be:
   - **Diff**: files changed relative to the base branch — committed, staged, unstaged, untracked. Resolve it with
     `references/diff-scope.md`.
   - **Path**: specific files, folders, or packages — `SCOPE=$(git -c core.quotePath=false ls-files --cached --others
     --exclude-standard -- <paths>)`, which expands folders to files
   - **Codebase**: the entire project (default when unspecified; set `SCOPE=.`)

   **Party mode:** when the orchestrator supplies a scope snapshot, treat `scope.txt` as a **file manifest only**
   (one path per line): `SCOPE=$(cat <snapshot>/scope.txt)`. Read run metadata (base SHA — `$MB` in diff mode —
   surface kind, counts) from `scope-meta.txt` when present. Use the manifest verbatim; the resolution
   above is for standalone runs only.

   **Persist run state.** Shell variables do not survive between tool calls, and `rg … --` with an empty variable
   searches the whole working directory. Create one run directory (`RUN=$(mktemp -d) && echo "$RUN"`) and use the
   printed path literally from then on. Every call starts at the repository root
   (`cd "$(git rev-parse --show-toplevel)"`), because every list holds root-relative paths. Write `$SCOPE` to
   `<run>/scope.txt` and, in diff mode, `$MB` to `<run>/mb`. A later call restores what it uses
   (`SCOPE=$(cat <run>/scope.txt)`); an empty restore is a STOP, never an empty result.

   **Context budget.** If the resolved surface exceeds the context budget, report the file count and ask to narrow.
   Narrowing is the only known recovery: on a 13 600-line Go scope, a whole-codebase run found about half the sites of
   a run scoped to one directory, and splitting the reading over agents did not recover them. With nobody to ask, do
   one of two things and say which in Scope: read alone as far as the budget allows and record what is left as
   `not read: <n> files — context budget`, or split the reading over sub-agents and record the split as
   `Read split: <n> agents by <directory|file list> — merged by this session`. A report with neither line claims that
   one reader read every file.

   **Record provenance.** Capture `git rev-parse --short HEAD` and whether the working tree is dirty
   (`git -c core.quotePath=false status --porcelain -- $SCOPE`); both go in the report's Scope section. On a dirty tree,
   line numbers match no commit — state that findings must be re-located by symbol name.

   The raw manifest is **immutable** and language-independent: on a mixed scope it stays whole, so every hunter in a
   party audits the same surface.

   **Whitespace in paths is unsupported.** The newline-delimited manifest plus `-- $SCOPE` shell expansion
   word-splits on spaces; whitespace paths are a declared limitation. Git quotes a path that holds a double quote, a
   backslash or a control character, so no list holds such a path: a declared limitation too.

2. **Detect languages** from file extensions alone: the manifest's, or in codebase mode those of
   `git -c core.quotePath=false ls-files --cached --others --exclude-standard` (Scope records only their counts; the
   language scans still search `.`):
   - `.go` → go
   - `.py`, `.pyi` → python
   - `.ts`, `.tsx`, `.mts`, `.cts` → typescript

   **Supported languages are Go, Python, and TypeScript.** Every other extension — `.js`, `.jsx`, `.mjs`, `.cjs`
   included — is **excluded, not audited**. Record `excluded — no reference for .<ext>: {count} files` in Scope,
   naming each extension.

3. **Load language references.** For every detected language, read `references/exception-<lang>.md` from the
   directory this SKILL.md was read from (e.g. `references/exception-go.md`). **Fail closed:** if a required
   reference cannot be read, **stop and report**.

4. **Derive per-language eligible subsets** by applying each reference's generated-code and vendoring rules **plus
   the test-path exclusion** to that language's files. These subsets are then immutable. Record in Scope: raw
   manifest count, each per-language eligible subset, exclusions with the test paths listed, and
   `References loaded: {go, python, typescript as present}`.

   Drop from eligibility only: vendored trees, lockfiles, Markdown-only inputs, test paths, and generated files
   identified by each reference's authoritative **in-file marker** — **never** by filename guessing.

   Write each subset to `<run>/<lang>.txt` (`go.txt`, `python.txt`, `typescript.txt`). Codebase mode: the single line
   `.`. Diff and path mode: the eligible files, one per line — `comm -12 <(rg --files --type <t> $EXCLUDE | sort)
   <(printf '%s\n' $SCOPE | sort)` with the loaded reference's `--type` and `$EXCLUDE`, minus files carrying a
   generated-code marker (`| while read -r f; do rg -q -m1 '<marker>' "$f" || echo "$f"; done`, the marker regex built
   from the reference's eligibility section); the reference's generated-file globs are the same scan approximation a
   codebase run uses. Filter before scanning: `rg` applies `--type` and `--glob` only while walking a folder and
   searches every file named on its command line. Each scan call restores its list first — `GO_FILES=$(cat
   <run>/go.txt)` (`PY_FILES`, `TS_FILES`) — and the reference blocks pass it as `rg -H … -- $GO_FILES`: given one file,
   `rg` prints no file name unless `-H` is set.

   The lists are `$GO_FILES`, `$PY_FILES`, and `$TS_FILES`. A language with no eligible file gets no `<lang>.txt`.

   If **nothing** eligible remains: write `Audit completed: 0 findings — no eligible source in scope` and stop
   before scanning.

   **Two surfaces.** Findings are reported only against the **target scope** — every finding anchors (`file:line`)
   there. Files outside it, test files included, are *read* as **context**: callers, the boundary a failure reaches,
   the adapter, the framework's registered handlers. Diff and path scope narrow the manifest, never the context
   reading.

   **Anchor precedence.** Every finding anchors at one line. Inside the eligible scope (the target scope; in
   a split run, the reader's area) that line is, in order: the category's anchor, as its **Anchor:**
   line or its own text states it (in SKILL.md, or in the language reference for a form); else an anchor rule in
   `references/report-format.md`; else the one site the category's definition names. When that line is outside the
   eligible scope, the hunter's own rule for the case decides first: test-hunter anchors test-quality findings only at
   in-scope test files, and an out-of-scope blind test or divergent double becomes one Coverage Gap at the production
   unit; exception-hunter's Unmatchable Failures needs only its Location, the consumer's match site, in scope, else
   there is no finding; doc-hunter anchors a stale reference outside the scope at the removal site. Otherwise the
   finding anchors at another site the category's definition names, when that site is in the eligible scope; among
   several, the one whose path sorts first, then the lowest line. A line the finding cites only as context is never an
   anchor, and with no eligible site there is no finding at this scope. Eligibility is by file: in diff mode a
   changed-line rule decides which candidates count, not where they anchor, so a declaration whose body changed anchors
   at its declaration line. The deleted-path locations a report format names stay as they are: `<path> (deleted)` and
   `file:line (removed: <name>)`.

5. **Record the failure-handling context** per language (report-format.md says which Scope lines print):
   - **Language versions** that gate a remedy or a consequence, from the sources each reference's version gates name;
     a version that cannot be read is `unknown`. A remedy is proposed only when the recorded version supports it.
     With a version `unknown`, the Action names the version the remedy needs.
   - **Transport boundaries:** the transport frameworks and their boundary files (handlers, middleware, registered
     exception handlers; each reference's Transport frameworks section), and the non-request entry points (workers,
     CLI commands, scheduled jobs) from which Phase 3 traces transport errors. With no entry point recorded, every
     transport-error candidate closes at once.
   - **Tracker:** the Sentry setup that decides message events (Terms), or none.

6. **Read repository instructions** (`CLAUDE.md`, `AGENTS.md`, `.cursor/rules/`) for a stated error policy: panic in
   constructors or initializers, a named adapter layer, a sanctioned best-effort list. A stated policy is respected; one
   that withdraws a pattern is named in the report's `Policy:` line. Only a panic policy has an override: a panic
   that external input reaches is a finding whatever the policy says (Panic and Exit Misuse).

### Phase 2: Scan for Candidates

For each language that has a `<run>/<lang>.txt`, run the loaded reference's Phase 2 scan block over that list,
restored in the same call (Phase 1 step 4). Every hit is a candidate. Diff mode nominates from the working tree of
the manifest files, not from added lines: error handling is a property of the current code.

**Boundary pass.** Each recorded transport boundary's error mapping (the registered handler or mapping function;
with none, each handler's error branch) is also one candidate, so a wrong status needs no regex hit.

Done when every scan in each loaded reference's Phase 2 block has run, every boundary mapping is listed, and every
hit is listed as a candidate.

### Phase 3: Trace Each Candidate

For each candidate, read the handler, the `try` body or the callee, and the path to the boundary: who calls it, where
the failure is logged, what status it produces. This is where Overbroad Handling finds the second failure, Double
Handling finds the second handling site, Unmatchable Failures finds its consumer, and Untranslated Boundary Errors
finds its boundary. Tracing reads beyond the manifest in every mode.

Done when every candidate is either dismissed at its site by a named Not-a-finding case or reference Phase 4
question, or has its handler, its failure's source, and its path to the boundary read.

### Phase 4: Evaluate Each Candidate

For each candidate: apply the category's **Not a finding:** lines and the loaded reference's Not-a-finding list;
apply the within-skill routing (if it moved the candidate, apply the routed category's lines too); cross-reference a
candidate that an **Ownership:** note gives to another hunter; clear the category's evidence bar; check repository
policy (Phase 1 step 6). Run each loaded reference's Phase 4 block.

Assign **Severity and Impact** to every finding. Nothing is held back; `Audit completed: N findings` counts every
reported finding.

Done when every candidate is a reported finding, dismissed by a named Not-a-finding case, or handed off to its
owning hunter.

### Phase 5: Produce Report

Save as `YYYY-MM-DD-exception-hunter-audit-{model-name}.md` — `{model-name}` is the executing model's short name (e.g.
`fable-5`) — in the session folder of the work under review: the folder under `docs/process/` that holds its spec or
plan, else a new `docs/process/YYYY-MM-DD-<what was audited>/`, in the main checkout when you run in a git worktree. A
caller-specified output path or return mode (e.g. a party-mode orchestrator) overrides this default.

Read `references/report-format.md` for the report template, the order of the findings, and the fields of each category.

**Delegated to tools.** Each loaded reference's `## Delegated to tools` section names, one line per tool, the classes of
defect this hunter leaves to that tool. Do not hunt those classes or run the tool, and do not read its configuration to
learn which rules are on. Check only whether the tool is set up, with one `rg` per tool: its configuration file, its
section in a shared file (`[tool.ruff]` in `pyproject.toml`), or its name in a CI workflow. Start `## Recommendations
(Priority Order)` with the bold label `**Tooling.**`, the sentence `This hunter does not check the classes below.`, and
every line of the loaded sections, each prefixed `not found, adopt:` or `found, confirm these are on:`. A line that
states a condition prints only when the condition holds. The block prints on every run, also when every tool is set up:
a tool can be set up with a rule off, and naming the rule costs one line.

## Operating Constraints

- **Report only.** The audit report is the deliverable; source files stay untouched, so `git status` shows only the
  report file after the run.
- **Evidence required.** Every finding cites `file:line` with the exact code, and the category's fields,
  named in `references/report-format.md`, are filled from code read, never inferred.
- **Comments are claims; the code is evidence.** A justifying comment ("the caller retries", over a handler that drops
  the failure) is checked against the code — here, the callers — never trusted.
- **One site, one finding.** When two categories describe the same code, the within-skill routing picks one, and the
  other is cross-referenced.
- **Hand off.** A candidate another hunter owns is cross-referenced to that hunter and not scored here.
