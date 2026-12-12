---
name: type-hunter
description: Audit Go, Python, or TypeScript code for type structure debt — duplicated type declarations, generics that never vary, loose type parameter constraints, over-powered type constructs, enum and alias construct mechanics, Go embedding antipatterns, reinvented TypeScript utility types. Defaults to the codebase.
disable-model-invocation: true
---

# Type Hunter

Audit code for **type structure debt**: a type declared more than once by hand, more generic than its uses, or built
with a construct more powerful than its uses need at **equal precision**. Examples: one shape declared twice by hand,
a type parameter every instantiation binds to the same type, a constraint that hides what the body does with `T`, a
constant group with no named type, an exported struct promoting `Lock` and `Unlock` to every importer.

**Not covered (owned by other hunters):** primitives standing in for domain concepts where no named construct exists
yet, values travelling together with no type, a file accumulating unrelated types (→ smell-hunter); package organization
(→ boundary-hunter's Generic Boundary Names); canonical import paths (→ boundary-hunter's Deep Imports); the *crossing*
beside a cross-layer mirror (→ boundary-hunter's External Type Leaks; see Cross-layer mirror); optionality, unguarded
narrowing, exhaustiveness on an `if` / `else` chain, `as const` adoption for a value with no parallel declaration (→
invariant-hunter's Runtime Checks Promotable to Types), validation of external input into an enum, never-checked zero
sentinels (→ invariant-hunter); exhaustiveness of a TypeScript `switch` or a Python `match`, `any` / `Any` as a *value*
type, `satisfies` in place of an `as T` (no hunter owns them); repeated logic and repeated runtime values, abstractions
with one call site, reinvented runtime primitives (→ simplicity-hunter); runtime control flow (no hunter owns it); a
struct embedding an interface it implements only partly, interface width (→ solid-hunter); test design (→ test-hunter;
type structure inside test files is out of scope, see Test-code scope); documentation restating types (→ slop-hunter);
content validation at trust boundaries (→ security-hunter). Where ownership is *contested*, the category's
**Ownership:** note in What to Hunt is authoritative.

Hunter names are unsuffixed. A hunter not installed under that name is installed per language
(`perf-hunter-py`, `perf-hunter-ts`): route to the one matching the finding's language.

## Quick Reference

Category names are canonical: the heading here, in What to Hunt, and in the report are identical. A language tag
marks a category that applies only there; each language reference's Applicability table states, per category,
whether it applies and why.

| Category | Core signal | Action |
| -------- | ----------- | ------ |
| Duplicated Type Declarations | One shape declared twice by hand, where one declaration could follow the other, a runtime value, or a schema | Derive with the named mechanism, or delete one copy and use the survivor |
| Generics That Never Vary | A type parameter bound to one concrete production type across every instantiation | Remove the parameter; use the concrete type |
| Loose Type Parameter Constraints | A constraint that does not express what the body does with `T` | Tighten to the operation the body performs |
| Over-Powered Type Constructs *(Python, TypeScript)* | A type-level construct more powerful than any existing use needs | Replace with the simpler construct at equal precision |
| Enum Construct Mechanics | An existing constant group or enum built with the wrong construct, with a consumer that pays for it | The language reference's fix for the defect |
| Alias vs Named Type Mechanics *(Go, Python)* | An alias where a distinct type was meant | A distinct type |
| Embedding Antipatterns *(Go)* | An embedding that promotes API surface the outer type's consumers should not have | Unexported field; delegate the used methods |
| Reinvented Utility Types *(TypeScript)* | A hand-rolled type equal to a built-in utility | Replace with the built-in |

## Core Principles

1. **Scans nominate; reading decides.** Scan hits, occurrence counts, member counts, and parameter counts *nominate*
   candidates. Nothing is a finding until every site its evidence bar names has been read.

2. **Respect the language.** Recommend only constructs the audited language expresses and the project's version gates
   permit; the language reference carries the calibration.

## Terms

- **Declaration vs value** — the simplicity/type ownership test. Repeated *logic or runtime values* across functions
  is simplicity-hunter's Duplication. Two *type declarations* of one shape — interface, type alias, struct, dataclass,
  `TypedDict`, Pydantic model, enum, union — are this skill's Duplicated Type Declarations, whatever the language. A
  hand-written union parallel to a runtime array is a declaration duplicating a value, so it is here.
- **Source kind** — where the canonical declaration lives: *sibling type* (the other hand-written declaration),
  *runtime value* (a constant array or object), *schema* (a model of a schema library the project already has).
  Named in the report's Source field.
- **Consolidation path** — the concrete fix a Duplicated Type Declarations finding must name; one of two. (a) A
  *type-level derivation* that preserves the shape, by a mechanism the language reference names. (b) *Delete and
  use*: one copy is deleted and the other used directly, which requires that every former site of the deleted copy
  accepts the surviving one. **A finding requires one of the two**; where neither exists for the variant at hand, the
  candidate is dropped.
- **Cross-layer mirror** — a hand-written declaration mirroring a generated, ORM, SDK, or protobuf type, with or
  without a mapper and whatever the mapper does. Never duplication here, because the only "fix" this skill could name
  puts the external type where boundary-hunter says it must not go. boundary-hunter's External Type Leaks judges the
  **crossing** — the external type used inward beside the mirror, or a mapper output still carrying it; the mirror
  itself is never a finding there, and a same-layer clone is nobody's finding by design. Generated files are still read
  as context to identify a mirror. Duplication is between two *hand-written* declarations whose consolidation path
  exists.
- **Instantiation** — one concrete binding of a type parameter, found project-wide by reading call sites and
  declarations, not by regex: call sites rarely write type arguments, because the compiler or checker infers them.
- **Closed consumer set** — invariant-hunter's per-symbol rule, reused for every usage-based narrowing (Generics That
  Never Vary, Over-Powered Type Constructs, Embedding Antipatterns' used-subset argument, Duplicated Type
  Declarations' delete-and-use of an exported copy). An exported symbol whose unit is closed is judged in tree, export
  alone being no limit; one whose unit is open has instantiations or callers outside the tree that cannot be
  enumerated, and is **withdrawn**. The question is asked per exported symbol, from the unit that exports it; no
  repository-wide classification. Closed and open follow boundary-hunter's **Published unit**
  definition, copied here: **any evidence of documented import use opens the set** (mixed → open → withdrawn).
  **Closed** (judged in tree): Go — a `main` package; an `internal/` path; a package of a module that contains a `main`
  package **and** whose repository documents no import use (no `go get <module path>` line or quoted `"<module path>…"`
  import path in a README or doc, no `doc.go` on a non-main package, no `examples/` directory). TypeScript — a workspace
  package with `private: true`, or a unit not reachable from any `package.json` `exports` / `main`. Python — a
  `_`-prefixed or `internal` package; a distribution with a `Private :: Do Not Upload` classifier; a repository whose
  entry is a web or framework application (`manage.py`, `wsgi.py`, `asgi.py`). **Open** (withdrawn): Go — a module with
  no `main` package and a public module path, or any documented import use; TypeScript — reachable from `exports` /
  `main` without `private: true`; Python — a package a `[project]` / `[tool.poetry]` distribution declares with a public
  import path and none of the closing signals. `__main__.py` and `[project.scripts]` are **not** application signals —
  libraries ship CLIs that way. No release workflows or tags are read.
- **Drop vs withdraw** — two outcomes for a candidate that is not reported. **Drop:** the evidence shows there is no
  finding (no consolidation path exists, a second production instantiation exists, the body is opaque); nothing is
  recorded. **Withdraw:** the evidence could not be completed (a consumer set not closed, a site that could not be
  read, an instantiation set that could not be enumerated); one Scope `Limitation` line is recorded. A repository
  policy that removes a pattern is recorded as its `Policy:` line instead. Neither is ever a Low finding: Severity is
  not a confidence scale.
- **Existence vs construct** — the smell/type ownership test for enums and aliases. No named construct yet (raw
  string compared, bare `str` parameter) → smell-hunter's Primitive Obsession, whose reference names the remedy. A
  constant group, enum, or alias *exists* and is built with the wrong construct → here. Because this skill fires only
  where a construct exists, it never contradicts smell-hunter's remedy on the same site.
- **Equal precision** — the bar every "simpler form" must clear (Over-Powered Type Constructs, Reinvented Utility
  Types, and Duplicated Type Declarations' derivation): on every enumerated use the replacement accepts the same
  inputs, rejects the same inputs, and produces the same or a narrower result. If any use needs the power, no finding.

## What to Hunt

A category that more than one language has is stated here in terms every language shares: definition, signals,
evidence bar, Severity, and Ownership. Its forms in each language — the syntax that signals it, the consolidation
paths, the Action's constructs, version gates — are in that language reference's per-category section. A
one-language category points to its reference for all of it.

Each category's **Not a finding:** line, and the per-category not-findings in each language reference, list what does
**not** justify a finding on those grounds alone and, where one exists, what would.

### Duplicated Type Declarations

One shape declared twice by hand, where one declaration could follow the other, a runtime value, or a schema.

**Signals** — every one of them *nominates*; none is a threshold:

- Two type declarations with matching member names and types in different files
- Create / update / summary / patch variants hand-listed from an entity; a readonly variant added field by field
- A runtime array or object beside a hand-written union of its values
- A schema beside a manual type of the same shape
- Two declarations of one value set: parallel constant groups or enums, a literal union beside an enum
- The same complex inline type expression (a nested generic, a long function type) repeated at independent sites

**Evidence bar:** name the concept both declare; map every member of the derived declaration onto the source (subset,
superset, or a modifier change: optional, readonly, nullable) — the Overlap field says `mapped/total`; name the
consolidation path (derive or delete-and-use) at equal precision, with every former site of a copy to be deleted read;
show neither copy is a generated or external type. For a repeated inline expression: the independent sites, and that
naming it once reduces concepts.

**Not a finding:** separate request and response types at an API boundary that differ by validation, serialization
tags, or consumer — *is* a finding when both are hand-written, live in one layer serving one boundary, and a
consolidation path at equal precision exists. Two types sharing some members, each with its own members.

**Anchor:** the derived declaration: the one the Action derives from the other, or deletes.

**Action:** derive from the source with the mechanism the language reference names, or delete the copy and use the
survivor; when no consolidation path fits, drop. For a repeated inline expression: name it once.

**Severity:** High when the copies have already diverged for the same concept with both live (a member present in
one, absent or differently typed in the other, both consumed); the divergence is named in the evidence.

**Ownership:** the declaration-vs-value test (see Terms). simplicity-hunter keeps repeated logic and repeated runtime
values, and its own rule "duplication derivable from an existing source of truth" for values; two declared types of one
shape, a declared union beside a runtime array, and a manual type beside a schema are here. Values travelling together
with no type are smell-hunter's Data Clumps. Any cross-layer mirror is out of scope here (see Terms).

### Generics That Never Vary

A type parameter bound to one concrete type across every instantiation.

**Signals:**

- A generic type that every use instantiates with the same type
- A parameter used in one position only (return only; one field only)
- "Future-proofing" parameters with no second instantiation
- A generic function whose single call site fixes the type

**Evidence bar:** list every instantiation project-wide (call sites and declarations, inferred included), tests
marked `(test)`; show one concrete production type; the consumer set is closed inside the tree, else withdrawn with a
`Limitation` line. A parameter used in one position only is the same finding when its instantiations agree.

**Action:** remove the parameter; use the concrete type. Reintroduce with the second instantiation. Where a test
instantiates a fake, the Action says how the test survives (a fake of the production type).

**Ownership:** a value-level abstraction — wrapper, manager, factory, interface with no live seam — is
simplicity-hunter's Unnecessary Abstractions; a *type parameter* with one instantiation is here.

### Loose Type Parameter Constraints

A constraint that does not express what the body does with `T`.

**Signals:**

- An unconstrained type parameter whose body compares, indexes, keys a map, calls a method, or type-switches on `T`
- A bridge inside a generic body — an assertion, a cast, a conversion to `any` / `Any` — that a tighter constraint
  removes
- A form the language reference adds

**Evidence bar:** name the operation the body performs on `T` that the constraint does not permit — it compares,
indexes, calls methods, type-switches, or bridges with an assertion or a cast; state the tightest constraint every
existing instantiation satisfies. A form the language reference adds states its own evidence.

**Not a finding:** an unconstrained type parameter whose body treats `T` as *opaque* — stores, returns, passes it
through, iterates a collection of `T` without touching elements. The constraint matches the use, however many callers
pass one shape; that question is Generics That Never Vary.

**Action:** tighten to the stated constraint, in the form the language reference names.

**Severity:** Low on a generic with a single caller.

**Ownership:** `any` / `Any` as a *constraint* is here; `any` / `Any` as a *value type* is no hunter's. A bypass inside
a generic body (an assertion or a cast) that a tightened constraint removes is **one** Loose Type Parameter
Constraints finding here; invariant-hunter does not score the same cast.

### Over-Powered Type Constructs *(Python, TypeScript)*

A type-level construct more powerful than any existing use needs.

**Signals:**

- A conditional, recursive, remapped, overloaded, or signature-forwarding construct whose power no enumerated use
  needs
- Many type parameters (nomination only)

**Evidence bar:** name the simpler construct and show it types every enumerated instantiation at equal precision.

**Not a finding:** a construct some enumerated use needs — library types, framework constraints, and serialization
boundaries often do.

**Action:** replace with the simpler construct.

**Ownership:** type-level only; simplicity-hunter's Reinvented Primitives is runtime code.

### Enum Construct Mechanics

An existing constant group or enum built with the wrong construct, with a consumer that pays for it. Style alone is
not a defect.

**Signals:**

- A constant group with no named type, whose members are accepted anywhere the underlying primitive is
- Members compared to raw values, formatted with no readable string form, or serialized as meaningless integers
- An enum whose members are only ever compared or serialized, where a lighter construct carries the same values
- A single-member enum

**Evidence bar:** anchor at the group; name the defect and the consumer that pays for it — the site that accepts a
raw primitive, the formatting site, the comparison, the serialization.

**Action:** the language reference's fix for the defect.

**Severity:** Low for a single-member enum, and for a form the language reference marks Low.

**Ownership:** the existence-vs-construct test (see Terms). smell-hunter owns raw values compared with no constant group
and names the remedy per language; this category owns the construct of an existing group. Validation of external
input into an enum is invariant-hunter's or security-hunter's (content); the language reference names the form and any
exception. A zero sentinel never checked is invariant-hunter's Zero-Value Traps.

### Alias vs Named Type Mechanics *(Go, Python)*

An alias where a distinct type was meant. Signals: the language reference's forms.

**Evidence bar:** the alias, and the code that shows a distinct type was meant, as the language reference's form
names it.

**Action:** a distinct type, in the language reference's form.

**Severity:** Low for an alias cleanup.

**Ownership:** identity types with no alias at all (a bare `str` / `string` parameter) are smell-hunter's Primitive
Obsession — this category needs an existing alias.

### Embedding Antipatterns *(Go)*

An embedding that promotes API surface the outer type's consumers should not have. Forms, evidence bar, Action,
Severity, and Ownership: `references/type-go.md`.

### Reinvented Utility Types *(TypeScript)*

A hand-rolled type equal to a built-in utility. Forms, gates, Action, Severity, and Ownership:
`references/type-typescript.md`.

### Within-skill precedence

One finding per site. On one type parameter: Generics That Never Vary first — removing the parameter
retires every constraint question; otherwise Over-Powered Type Constructs beats Loose Type Parameter Constraints. An
Over-Powered form that its language reference defines by a single binding is the exception: one binding is the form's
premise, so the site is Over-Powered Type Constructs, cross-referenced from Generics That Never Vary. A
literal union beside an enum of the same members is Duplicated Type Declarations, cross-referenced from Enum Construct
Mechanics. A generic declaration copied by hand is Duplicated Type Declarations where its Path deletes that copy,
cross-referenced from Generics That Never Vary. Generics That Never Vary on the survivor counts the deleted copy's
instantiations. On a generic alias (`type X[T …] = …`), Generics That Never Vary first; its Action also carries the
Alias vs Named Type Mechanics fix.

## Test-code scope

**Test files are excluded from findings.** Test paths are listed in each language reference. The exclusion is **by
path**: a production helper under `tests/` is not audited.

Test files are **read as context**: a test instantiation of a generic is listed in the Instantiations field and marked
`(test)`; it never counts as variation and never drops a finding, and the Action says how the test survives the
specialization. Test evidence never raises Severity. Cite the test file in the evidence; anchor the finding at
the production declaration.

## Severity and Impact

Every finding carries **both**.

**Severity — behavioral risk if left as-is:**

- **Critical** — never available. Type structure debt is not itself a production defect. A drifted duplicate that is
  already producing wrong behavior names the divergence in the evidence and reports at High; the runtime defect is not
  scored here and this skill does not route it.
- **High** — a live defect a category's **Severity:** line names.
- **Medium** — the default for a finding that clears its bar.
- **Low** — a small mechanical cleanup a category's **Severity:** line names.

**Impact — how much the change is worth:** contextual, never derived from occurrence count. A duplicated entity type
every handler imports is High impact at Medium severity; a phantom parameter on an internal helper is Low.

- **High** — substantial reduction on a type read or changed often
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
   included — is **excluded, not audited**: without a reference there is no consolidation-path vocabulary, no
   eligibility rule, no scan set, no version gate. Record `excluded — no reference for .<ext>: {count} files` in
   Scope, naming each extension.

3. **Load language references.** For every detected language, read `references/type-<lang>.md` from the directory
   this SKILL.md was read from (e.g. `references/type-go.md`). **Fail closed:** if a required reference cannot be
   read, **stop and report**.

4. **Derive per-language eligible subsets** by applying each reference's generated-code and vendoring rules **plus the
   test-path exclusion** to that language's files. These subsets are then immutable. Record in Scope: raw manifest
   count, each per-language eligible subset, exclusions with the test paths listed, and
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

   If **nothing** eligible remains: write `Audit completed: 0 findings — no eligible source in scope` and stop before
   scanning.

   **Two surfaces.** Findings are reported only against the **target scope** — every finding anchors (`file:line`)
   there. Files outside it, test files and generated files included, are *read* as **context**: finding the canonical
   declaration, enumerating instantiations, reading a promoted method's consumers, and checking every site of a copy
   to be deleted routinely leave any diff scope. Diff and path scope narrow the manifest, never the context reading.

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

5. **Read repository instructions** (`CLAUDE.md`, `AGENTS.md`, `.cursor/rules/`) for stated policies: a chosen
   enum style, a deliberate request/response split, a published package surface, generics kept for a documented
   consumer. A stated policy is respected and acknowledged in the report's `Policy:` line.

6. **Read the version gates** each loaded reference names. A gate the project does not meet removes the Action that
   needs it; the reference says what replaces it.

**No toolchain step.** Run no type checker or linter. Linters report four narrow forms only — identical interfaces in
one package (golangci-lint `iface`), a mutex embedded in a struct (golangci-lint `embeddedstructfieldcheck` with
`forbid-mutex: true`), a type parameter used once (`@typescript-eslint/no-unnecessary-type-parameters`, pyright
`reportInvalidTypeVarUse`), and an enum member compared with a raw literal
(`@typescript-eslint/no-unsafe-enum-comparison`) — and none reports the rest of these categories.

### Phase 2: Scan for Candidates

Scans produce **candidates only**. For each loaded reference, run its Phase 2 scan block over that language's
eligible list from Phase 1 step 4: restore `GO_FILES=$(cat <run>/go.txt)` (`PY_FILES` from `python.txt`, `TS_FILES`
from `typescript.txt`) in the same call, and skip the block when the list is empty. Diff mode nominates
from the working tree over the manifest files, not from added lines: type structure is a property of the current
code.

Done when every scan in each loaded reference's Phase 2 block has run and every hit is listed as a candidate.

### Phase 3: Enumerate Declarations, Instantiations, and Consumers

For each nominated candidate, project-wide (see Two surfaces):

- **Duplicates**: the canonical declaration and every other hand-written declaration of the concept; the source kind;
  each member mapped; for delete-and-use, every site of the copy to be deleted and whether it accepts the survivor;
  whether either copy is generated or external (then stop: Cross-layer mirror).
- **Generics**: every instantiation — explicit type arguments by scan, inferred ones by reading call sites and
  declarations — with test files marked `(test)`; the operations the body performs on `T`; for an exported symbol,
  whether the package publishes it to consumers outside the tree.
- **Type-level constructs**: every instantiation and what each needs of the construct.
- **Constant groups and enums**: the consumers that accept, compare, format, serialize, or import the members.
- **Aliases**: the evidence the language reference's form names.
- **Embeddings**: the promoted method set, the outer type's own methods, and the subset every consumer in the
  repository calls; exportedness.

Inference bounds this phase: regex finds explicit `<User>`, `[User]`, `Cache[User]` only. Inferred instantiations are
found by reading consumers. Every search in this phase runs on `.` (the repository root), never on `$SCOPE` or a
per-language list: search the symbol's name, then read each hit — e.g. `rg -n -w 'Cache|NewCache' --type go -- .`
for a Go generic, `rg -n -w 'UserSummary' --type ts -- .` for every site of a copy to be deleted. Test files and
generated files are in that search on purpose. When any instantiation or duplicate was found by reading, record an
`Enumeration` line in Scope stating what was searched and how the set was closed. A set that cannot be closed
withdraws the finding with a `Limitation` line. Findings claim the enumerated set only.

### Phase 4: Evaluate Each Finding

For each candidate: apply the category's **Not a finding:** line and the reference's per-category not-findings first;
confirm the category applies in that file's language (the reference's Applicability table); apply the three ownership
tests — declaration vs value, existence vs construct, cross-layer mirror — the closed-consumer-set check on the
narrowings its Terms entry lists, and within-skill precedence; then clear the category's evidence bar from What to
Hunt, the consolidation-path requirement and equal-precision bar included. Check repository policy: a `Policy:` line
withdraws what it names. Run each loaded reference's Phase 4 block for its language-specific judgment.

Assign **Severity and Impact** to every finding. Nothing is held back; `Audit completed: N findings` counts every
reported finding.

Done when every candidate is a reported finding, a drop, a withdrawal with its `Limitation` line, or a hand-off to its
owning hunter.

### Phase 5: Produce Report

Save as `YYYY-MM-DD-type-hunter-audit-{model-name}.md` — `{model-name}` is the executing model's short name (e.g.
`fable-5`) — in the session folder of the work under review: the folder under `docs/process/` that holds its spec or
plan, else a new `docs/process/YYYY-MM-DD-<what was audited>/`, in the main checkout when you run in a git worktree. A
caller-specified output path or return mode (e.g. a party-mode orchestrator) overrides this default.

Read `references/report-format.md` for the report template, the order of the findings, and the fields of each category.

## Operating Constraints

- **Report only.** The audit report is the deliverable; source files stay untouched.
- **Evidence required.** Every finding cites `file:line` with the exact declaration and fills every field
  `references/report-format.md` defines from code read, never inferred.
- **Hand off.** A candidate another hunter owns is cross-referenced, never scored.
