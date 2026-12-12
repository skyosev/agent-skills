# Boundary Hunter — report format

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

**Layer map and Prohibitions lines.** `Layer map: {source} — {mapping}` (e.g. `Layer map: CLAUDE.md — domain <
application < infra`) or `Layer map: none`. `Prohibitions: {contract type, file}` per source, or `Prohibitions: none`.
When **both** are none, add `Dependency Direction Violations and External Type Leaks not evaluated — no boundary
source`; those two categories then have no findings.

**Graph line.** `Graph: {N nodes, M edges, E erased, U units} from {go list / import scan}` — one per
language when several are in scope. Erased counts type-only edges (`import type`, `TYPE_CHECKING`, compiler-elided).

**Emit line.** TypeScript only: `Emit: TypeScript {version} — {verbatimModuleSyntax / default elision / not
established}`, read from the installed package or the lockfile, and `tsconfig.json`. `not established` (a
bundler-only build with no readable emit settings) withdraws cycle Kind with a `Limitation` line per cycle.

**Enumeration line.** Present whenever consumers were found by reading rather than by scan — which is the normal
case. States what was searched (import forms read, string references searched, the use-as-interface search) and how
the set was closed.

**Limitation lines.** One per **open (published) unit** whose Dead Exports were withdrawn:
`Limitation: {unit} open; {the signal that opened it}; consumer set not closed`. One per **cycle with no eligible
in-scope anchor** (every in-scope edge is a JavaScript file): `Limitation: cycle {path} — no eligible in-scope edge`.
One per **cycle whose Kind could not be established**: `Limitation: cycle {path} — emit pipeline not established`. One
per candidate withdrawn because a consumer set or a tier could not be closed.

**Policy line.** Present only when repository instructions or a contract configuration explicitly permitted an edge or
sanctioned a coupling; quotes the instruction or names the rule, and names the category and sites it withdrew. A
conflict — instructions forbid, a configuration permits — is *not* a Policy line: the finding stands and its evidence
names the conflict.

**Order.** Severity Critical → High → Medium → Low, then Impact High → Medium → Low, then the category order of Fields
below, then the path of the anchor. Number the findings from 1 in that order. A bare `#<n>` names the finding with
that number; `r<i> #<n>` in a `Read split:` sub-line names a finding of a reader's report.

**Finding.** One block per finding, each part a paragraph, in this order:

1. The heading `### #<n> · <Severity> severity · <Impact> impact · <Category>`.
2. `**Location:**` each `file:line` that the finding cites. The first is its anchor, with its path from the repository
   root. A Leaked Internals finding lists the export and each consumer that its Consumer field names. A Cyclic
   Dependencies finding lists each edge of the cycle and the sites that its Failure field names; it anchors at any
   eligible in-scope edge, the first in sorted path order when several qualify: a cycle has no privileged closing
   edge. Generic Boundary Names and the Go exposure form have no natural `file:line`: anchor at the Go package clause
   of the unit's first file in sorted order (`pkg/crypto/impl/impl.go:1`), at `__init__.py:1`, or at `index.ts:1`,
   else at line 1 of the unit's first file in sorted order.
3. The category's fields (Fields below). A field holds a name, a count, a value of its list, or what is wrong in one
   or two sentences.
4. The evidence: the shortest excerpt of the code that the finding cites and that shows the issue, in a fenced block,
   with `…` for lines left out. Then what the category's entry in Fields below adds to the evidence. Then, only when
   the finding rests on it, the instruction, contract or log that the finding uses as evidence, quoted to the sentence
   that matters. Then the fan-in that sets Impact. When within-skill precedence chose one reading of an edge or a
   member over another, the evidence names the other readings in one clause.
5. `**Action:**` the edit and what it removes. An Action that changes a published surface, a serialized shape or an
   initialization order names the risk.

**Code in a block.** Every name, path and expression is in backticks. Code of more than one statement that the
Action adds or rewrites goes in a fenced block after the sentence that introduces it. An Action that changes three or
more sites lists one site per bullet.

A block holds no reasoning that cleared the finding: no rule names, no other reading beyond the one clause that
**Within-skill precedence** asks for, no trace, no remedy check that found nothing.

**Layering recommendation.** When the Layer map line names a map and the Prohibitions line is `none`, one Low
recommendation entry, after the Tooling block, with no finding: `**Layering (Low).** {source} — {mapping}: enforce it
with {rules}.` The rules are those of each loaded language reference: golangci-lint `depguard` (Go), import-linter
`layers` (Python), dependency-cruiser `forbidden` or eslint-plugin-boundaries `boundaries/dependencies` (TypeScript).

```md
# Boundary Hunter Audit — {date}

## Scope

- Surface: {diff / path / codebase}
- Commit: {short SHA}{, dirty working tree — line numbers match no commit; re-locate findings by symbol name}
- {Base: {ref} → merge base {short SHA} — only for diff scope}
- Files (raw manifest): {count or list}
- Eligible: {per-language counts or lists}
- Exclusions: {list — vendored / lockfile / md-only / generated-by-marker / test paths}
- References loaded: {go, python, typescript as present}
- {excluded — no reference for .<ext>: {count} files — only when such files exist, naming each extension; JavaScript files are graph nodes only, never anchors}
- {Deleted in diff: {list} — only for diff scope with deletions}
- Layer map: {source} — {mapping} | none
- Prohibitions: {contract type, file} | none
- {Dependency Direction Violations and External Type Leaks not evaluated — no boundary source}
- Graph: {N nodes, M edges, E erased, U units} from {source}
- {Emit: TypeScript {version} — {flag / default elision / not established}}
- {Enumeration: read every import of {unit} (named, default, namespace, aliased, wildcard); searched string references in pyproject.toml, settings/*.py; use-as-interface search for {method}; set closed by {how}}
- {Limitation: {unit} open; README documents `go get` — consumer set not closed}
- {Policy: "{quoted instruction or rule}" — withdraws {category} at {sites}}
- {not read: {n} files — context budget}
- {Read split: {the line that hunter-runs writes} — only in a split run}
- {Run modes: split failed — {its message} — only when the run-mode split failed}
- Audit completed: {N} findings

## Findings

### #1 · Critical severity · High impact · Cyclic Dependencies

**Location:** `b.py:1`, `a.py:2`, `a.py:12`

**Cycle:** `a.py → b.py → a.py`

**Failure:** provable from `a` (`[project.scripts] cli = a:main`): `b.py:1` reads `X`, defined at `a.py:12` after
`import b` at `a.py:2`

~~~python
# a.py
import b
…
X = 3
~~~

Fan-in 9: nine modules import `a`.

**Action:** Move `X` into a third module that `a` and `b` both import. It removes the edge from `b.py` to `a.py`, and
the cycle with it. Risk: the move changes the initialization order of `a`, which then defines `X` before it imports
`b`.

### #2 · High severity · High impact · Dependency Direction Violations

**Location:** `domain/order.go:7`

**Edge:** `domain/order` → `infra/postgres`

**Basis:** map: domain → infra, `CLAUDE.md`

~~~go
import "example.com/app/infra/postgres/internal/rows"
~~~

Fan-in 12: twelve packages import `domain/order`. Also a deep import of `infra/postgres/internal`.

**Action:** Move the `OrderRow` mapping into `infra`, and pass the domain type in from `cmd/api`. It removes the edge
from `domain/order` to `infra/postgres`, and the deep import with it.

### #3 · Medium severity · High impact · Leaked Internals

**Location:** `server/server.go:14`, `other.go:40`

**Unit:** `server`

**Export:** `Server`

**Exposed member:** `Cache map[string]*Conn` — a connection cache is implementation, not the server's promise

**Consumer:** `other.go:40` reads

~~~go
type Server struct {
	Cache map[string]*Conn
	…
}
~~~

Fan-in 30: thirty packages import `server`.

**Action:** Unexport the field, and expose `Conn(id)`. It removes the map from the surface of `server`. Risk: the
field leaves the published surface, so a consumer outside the repository that reads `Cache` breaks.

## Recommendations (Priority Order)

{the Tooling block of Delegated to tools.}

{the Layering entry — only when the Layer map line names a map and the Prohibitions line is none}
```

## Fields

Each category's fields come after `**Location:**`, in this order, each as `**<field>:** <value>`.

### Dead Exports

`**Unit:**` `pkg/auth`; `**Export:**` the symbol, or for the consolidated barrel form the representative symbol and
`Occurrences: N`; `**Form:**` `zero consumers`, `test only`, or a form the language reference adds;
`**Consumers:**` `0`, `test only: {file}`, `package-local: N sites` (Go), or `string: {file:line}`, never a bare count
where a form applies.

### Leaked Internals

`**Unit:**` `server`; `**Export:**` `Server`; `**Exposed member:**` the member **and** the rewrite-test reason
(`Cache — a cache is implementation, not the unit's promise`); `**Consumer:**` `{file:line} reads` or
`{file:line} mutates`. Mutation is what makes the finding High.

### Deep Imports

`**Consumer unit:**` `billing`; `**Imported path:**` `../auth/internal/tokens`, or `—` for the Go exposure form;
`**Public entry:**` what should have been imported (`auth` (`auth/index.ts`)), or `none yet — exposure` for the Go
exposure form; `**Form:**` `crossing`, or a form the language reference adds.

### Dependency Direction Violations

`**Edge:**` `domain/order` → `infra/postgres`; `**Basis:**` `map: {tier} → {tier}, {source}` or `prohibition:
{contract type}, {file}, "{rule}"`. Nothing else is a basis. For an edge of a type-only cycle, the evidence also names
the cycle.

### Cyclic Dependencies

`**Cycle:**` the path, with each erased edge that is not part of the runtime cycle marked (`a.ts → b.ts → a.ts`,
`c.ts → a.ts (erased)`); `**Failure:**` `provable from {entry}: {file:line}` or `observed: {log or test}`. For a cycle
provable from an entry not shown to be a production entry, the evidence also names the load order that makes it work
today.

### External Type Leaks

`**Unit and boundary source:**` the unit and why it is judged inward: its tier and the map, or the prohibition;
`**External type:**` the type with its package, not only the symbol (`pgx.Tx` (`github.com/jackc/pgx/v5`));
`**Form:**` `signature`, `re-export`, `mapper output`, or a form the language reference adds.

### Generic Boundary Names

`**Unit:**` `pkg/util`; `**Capabilities:**` the two or more unrelated capabilities found under the name (string
padding; HTTP retry; money rounding). One capability is no finding.
