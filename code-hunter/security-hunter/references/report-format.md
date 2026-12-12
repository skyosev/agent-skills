# Security Hunter — report format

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

**Boundaries line.** The boundaries Phase 1 step 5 recorded, by kind, with counts and files.

**Auth line.** How authentication is applied (global middleware, per-route decorators or middleware, a framework
default, or `none found`) and the files that apply it.

**Language versions line.** The language versions Phase 1 step 5 recorded, with the file each came from; then, after
`resolved:`, only the library versions Phase 3 looked up for a candidate, with the lockfile each came from. A version
that could not be read is `unknown`.

**Deployment evidence line.** Each environment setting the Phase 1 scan found, with its file, or `none found`.

**Untraced line.** Only when the context budget stopped a trace: the count of candidates whose trace was cut short.
They are not findings.

**Policy line.** Only when repository instructions state a security policy that covers a reported finding: the quoted
instruction and the numbers of the findings it covers. Each covered finding keeps its Severity, and its evidence ends
with `accepted by policy`.

**Secrets are truncated** everywhere in the report, the code excerpts included: the secret part of the value keeps its
recognizable prefix and the next four characters, then `…`; the non-secret parts around it (scheme, user, host, port,
database, the variable name) may stay, so `postgres://app:s3cr…@prod-db:5432/app` is the rule applied to a connection
string. The report never reproduces a credential.

**Order.** Severity Critical → High → Medium → Low, then Impact High → Medium → Low, then the category order of Fields
below, then the path of the anchor. Number the findings from 1 in that order. A bare `#<n>` names the finding with
that number; `r<i> #<n>` in a `Read split:` sub-line names a finding of a reader's report.

**Finding.** One block per finding, each part a paragraph, in this order:

1. The heading `### #<n> · <Severity> severity · <Impact> impact · <Category>`.
2. `**Location:**` each `file:line` that the finding cites. The first is its anchor, with its path from the repository
   root: the site that the category's **Anchor:** line in SKILL.md names, else the one site its definition names. An
   Injection finding lists the sink, then the source and each hop of its Path. An Auth Gaps finding lists the peer
   route that its evidence names. A Dependency and Supply-Chain Risks finding anchors at the manifest, Dockerfile or
   CI line.
3. The category's fields (Fields below). A field holds a name, a kind of its list, a value, or what is wrong in one
   or two sentences.
4. The evidence: the shortest excerpt of the code that the finding cites and that shows the issue, in a fenced block,
   with `…` for lines left out. Then, for Auth Gaps and for Dependency and Supply-Chain Risks, what the category's
   evidence bar asks. Then, only when the finding rests on it, the instruction or deployment line that the finding
   uses as evidence, quoted to the sentence that matters. When the within-skill routing chose this category over
   another, the evidence names the other in one clause. A finding that the Policy line covers ends with
   `accepted by policy`.
5. `**Action:**` the edit, in a form that the category's **Action:** and the language reference name.

*The evidence field* in SKILL.md is, per category, the last field: Credential (Hardcoded Secrets), Path (Injection),
Reaches (Unvalidated Boundary Input), Effective in (Insecure Configuration), Channel (Sensitive Data Exposure), Used
for (Weak Cryptography), Bound (Resource Exhaustion); for Auth Gaps and for Dependency and Supply-Chain Risks, the
evidence (Finding, item 4).

**Evidence fields** follow each category's evidence bar in SKILL.md; the Path field ends with the auth in front of the
boundary.

**Code in a block.** Every name, path and expression is in backticks. Code of more than one statement that the
Action adds or rewrites goes in a fenced block after the sentence that introduces it. An Action that changes three or
more sites lists one site per bullet.

A block holds no reasoning that cleared the finding: no rule names, no other category beyond the one clause that the
within-skill routing asks for, no trace beyond the hops of the Path field, no Not-a-finding line that found nothing.

**Recommendation-only entries.** Each is a Low entry under Recommendations, after the Tooling block, with no finding;
`Audit completed` counts findings only:

- `**Rate limiting (Low).** No limiter applies to the credential routes {routes, each with its file:line}; a gateway
  may provide the limit.` Only when the repository applies no limiter anywhere.
- `**Taint analyzer (Low).** Adopt {tool} for Injection.` Only when the repository runs no taint analyzer (one `rg`
  for its configuration, or its name in a CI workflow). The tool is the taint tool that each loaded language reference
  names, Semgrep Community Edition (within one function), or CodeQL (across functions; free for public repositories).
  This hunter still reports Injection.

```md
# Security Hunter Audit — {date}

## Scope

- Surface: {diff / path / codebase}
- Commit: {short SHA}{, dirty working tree — line numbers match no commit; re-locate findings by symbol name}
- {Base: {ref} → merge base {short SHA} — only for diff scope}
- Files (raw manifest): {count or list}
- Eligible: {per-language counts or lists}; all-file list: {count}
- Exclusions: {list — vendored / lockfile / md-only / generated-by-marker / test paths (secrets excepted)}
- References loaded: common{, go, python, typescript as present}
- {excluded — no reference for .<ext>: {count} files — only when such files exist, naming each extension}
- {Deleted in diff: {list} — only for diff scope with deletions}
- Boundaries: {14 HTTP routes (api/*.go) | 2 webhooks (hooks/) | 1 gRPC service (rpc/) | 1 CLI (cmd/)}
- Auth: {global middleware api/mw/auth.go | per-route decorators (views/*.py) | NestJS APP_GUARD (app.module.ts) | none found}
- Language versions: {go 1.22 (go.mod) | requires-python >=3.11 (pyproject.toml) | node 20 (engines)}{; resolved: lxml 5.2 (poetry.lock), jsonwebtoken 9 (api/package-lock.json)}
- Deployment evidence: {DJANGO_SETTINGS_MODULE=app.settings.prod (Dockerfile) | NODE_ENV=production (compose.yaml) | none found}
- {Untraced: {N} candidates (budget)}
- {Policy: "{quoted instruction}" — accepted by policy: {category} findings {#, #} at {boundary}}
- {not read: {n} files — context budget}
- {Read split: {the line that hunter-runs writes} — only in a split run}
- {Run modes: split failed — {its message} — only when the run-mode split failed}
- Audit completed: {N} findings

## Findings

### #1 · Critical severity · High impact · Hardcoded Secrets

**Location:** `config/db.go:12`

**Code:** `postgres://app:s3cr…@prod-db:5432/app`

**Credential:** connection-string: production Postgres (host `prod-db` in `compose.yaml`)

~~~go
const dsn = "postgres://app:s3cr…@prod-db:5432/app"
~~~

**Action:** Read `DATABASE_URL` from the environment, and rotate the password: the repository's history holds it.

### #2 · Critical severity · High impact · Injection

**Location:** `api/users.go:48`, `api/users.go:41`, `api/users.go:45`

**Sink:** sql: `db.Query(fmt.Sprintf(…))`

**Source:** `r.URL.Query().Get("id")` at `api/users.go:41`

**Path:** `users.go:41` → `users.go:45` (no check) → `users.go:48`; no auth on `GET /users`

~~~go
id := r.URL.Query().Get("id")
…
rows, err := db.Query(fmt.Sprintf("SELECT * FROM users WHERE id = %s", id))
~~~

**Action:** Parameterize: `db.Query("SELECT * FROM users WHERE id = $1", id)`.

### #3 · Critical severity · Medium impact · Auth Gaps

**Location:** `api/admin.ts:14`, `api/admin.ts:22`

**Endpoint:** `DELETE /admin/users/:id`

**Kind:** no-auth

~~~ts
router.delete("/admin/users/:id", deleteUser);
…
router.delete("/admin/orders/:id", requireAdmin, deleteOrder);
~~~

The peer `DELETE /admin/orders/:id` at `admin.ts:22` uses `requireAdmin`; this route has none.

**Action:** `router.delete("/admin/users/:id", requireAdmin, deleteUser)`.

### #4 · High severity · High impact · Resource Exhaustion

**Location:** `api/upload.go:31`

**Resource:** memory

**Triggered by:** any client posting to `POST /upload` (public)

**Bound:** `io.ReadAll(r.Body)` with no `MaxBytesReader`; no body limit in the deployment evidence

~~~go
data, err := io.ReadAll(r.Body)
~~~

**Action:** `r.Body = http.MaxBytesReader(w, r.Body, 10<<20)` before the read.

## Recommendations (Priority Order)

{the Tooling block of Delegated to tools.}

{the Rate limiting entry — only when the repository applies no limiter anywhere}

{the Taint analyzer entry — only when the repository runs no taint analyzer}
```

## Fields

Each category's fields come after `**Location:**`, in this order, each as `**<field>:** <value>`.

### Hardcoded Secrets

`**Code:**` the literal, truncated (`postgres://app:s3cr…@prod-db:5432/app`); `**Credential:**` the kind
(`connection-string`, `authorization`) and the system it unlocks.

### Injection

`**Sink:**` the kind and the call (`sql: db.Query(fmt.Sprintf(…))`); `**Source:**` the boundary field and its
`file:line`; `**Path:**` each hop as `file:line`, then the auth in front of the boundary.

### Unvalidated Boundary Input

`**Boundary:**` the route (`POST /orders`); `**Field:**` the input (`req.body` (whole)); `**Reaches:**` the sink or
decision and what a wrong value does there (`Order.create(req.body)`: `total` is writable, so a client sets its own
price).

### Insecure Configuration

`**Setting:**` `cors`, `cookie`, `csrf`, `debug`, `perms`, `headers`, `trust-proxy`, `ws-origin`, `hosts`;
`**Value:**` the value (`DEBUG = True`); `**Effective in:**` the file the deployment loads (`app.settings.prod`
(`DJANGO_SETTINGS_MODULE` in `Dockerfile`)), `unconditional`, or `unknown`.

### Auth Gaps

`**Endpoint:**` the route (`DELETE /admin/users/:id`); `**Kind:**` `no-auth`, `client-claim`, `idor`,
`fail-open`, `unverified-signature`, `session`. The evidence holds what the kind's evidence bar asks: for
`no-auth`, the peer route and its chain.

### Sensitive Data Exposure

`**Data:**` the datum and how the finding knows it is sensitive (`token` (reset link)); `**Channel:**` `log`,
`response`, `url`, `client-storage`, `storage`, `public-env`, with the call (`url: GET /reset?token=…` logged by
the access log).

### Weak Cryptography

`**Primitive:**` the call (`math/rand`); `**Used for:**` the value's role (`session id`, `password storage`).

### Resource Exhaustion

`**Resource:**` `memory`, `cpu`, `concurrency`, `time`, `attempts`; `**Triggered by:**` the boundary and the
client-controlled dimension; `**Bound:**` the missing limit and the framework default checked.

### Dependency and Supply-Chain Risks

`**Issue:**` `no-lockfile`, `unpinned`, `vcs-dependency`, `local-replace`, `checksum-bypass`, `remote-install`,
`cdn-script`. The evidence names what is missing (the lockfile names searched for).
