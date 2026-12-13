---
name: hunter-runs
description: Splits one code hunter's audit over areas and over Claude and Codex readers, checks each finding twice, and merges one report. A hunter reads it by path from its Run modes paragraph; it is not started on its own.
user-invocable: false
disable-model-invocation: true
---

# Hunter runs

Contents: The facts file · Words · Shape · Approval · The run plan

This session reads the request's words, chooses the shape, shows the run plan when the approval rules say so, starts
the readers and the checkers, and merges their reports. A reader audits one reading scope with the whole hunter, in
Party mode on its snapshot, Phase 1 included: the whole scope, or one package area. A checker judges every finding of
every report of one scope again, in a fresh context: it runs the steps that the facts file's **Phases** names for
checkers. This session judges disputes and joins duplicates, so it writes none of the reports: it reads no code for
findings, and opens code only where a merge step asks. In a split run, the readers answer the context budget, so ask
nothing about it. With one reader, this session is the reader: it continues `<hunter>/SKILL.md` from Phase 1 step 5.

A run that stops before any reader starts writes no report file, also when the request names a path for the report:
a caller that finds the file takes it for a finished audit.

`<hunter>` is the directory of the hunter whose **Run modes.** paragraph led here, and `<hunter name>` is the name of
that directory. `<hunter-runs>` is the directory that this SKILL.md was read from, `<root>` is the repository root,
and `<run>` is the run directory of the hunter's **Persist run state.**

## The facts file

Read `<hunter>/references/split-runs.md` on every run, in a tool call of its own, and check its headings before any
step of Shape. When it has no `## Phases`, no `## Checker focus` or no `## Default shape` heading, the run stops
there: no step of Shape runs, and the final reply is `<hunter name>: references/split-runs.md has no ## <heading>`.

Its headings, in this order:

| Heading | Required | What it holds | Who reads it |
|---|---|---|---|
| Phases | yes | The steps and phases that checkers run, from the hunter's own numbering, with Phase 1 up to step 4 when a checker step restores a list; each reference file a checker needs beyond Phase 1's; and each whole-scope step whose input in a reader is not its area, with its `Repeats` plan line | this session, reader, checker |
| Checker focus | yes | The hunter's checks that a checker runs on each finding after the category's evidence bar | checker |
| Action checks | when the hunter has checks on an Action | What a checker runs on an Action, when no wording can save it, and what the merge runs on an Action that it writes or changes | checker, merge |
| Action pairs | when the hunter has a rule on two Actions at one site | What the merge checks when findings from two reports change one site | merge |
| Join | when the hunter has a precedence rule or a join key | The precedence rule that picks between two surviving copies of one defect; extra keys that make two findings candidates for one when they have no near location; the hunter's own merge rules | merge |
| Scope lines | when readers write Scope lines after Phase 1 step 4 | Each such line, with its kind: Once, Per entry, Per unit or Counted (`references/several-readers.md`, Merge step 10) | merge |
| Recommendation entries | when the report format has entries without a finding | Each entry's name, its condition, and what readers supply for it | reader, merge |
| Reader rules | when needed | Rules for a reader in a split run | reader, checker |
| Default shape | yes | One line, `one reader` or `automatic`: the shape of a run whose request asks for none | this session |
| Shape rules | when needed | Conditions that force a shape | this session |

## Words

The words are plain words in the request; there is no flag parser. The facts file's **Shape rules** apply first. A
request that a rule turns into a word acts as that word, with that word's precedence.

| Word | Effect |
|---|---|
| `single` | one reading scope: the whole scope |
| `areas N` | split into N areas, also on a scope of up to 160 KB |
| `readers N` | N readers of each LLM for each reading scope (default 1). With Codex, `readers 2` means 2 Claude and 2 Codex readers per scope |
| `no codex` | no Codex readers or checker, as when Codex is not available: the one-reader run on the whole scope, and Claude readers with the Claude checker on areas |
| `no agents` | the one-reader run: this session reads alone, with no sub-agents, no Codex and no checkers |
| `confirm`, `unattended` | wait for "go" even with one reader; never wait |

- A word sets up the run only when the request uses it to set up the run. "Check the 2 areas I changed" is not
  `areas 2`.
- `no agents` overrides the words that set readers, areas and Codex. `confirm` and `unattended` still apply to it.
- When other words contradict each other (`single` with `areas N`, or `confirm` with `unattended`), ask which one
  holds. With nobody to answer (Approval), return the question as the final reply and stop. An `areas N` or
  `readers N` whose N is not a whole number of 1 or more is a contradiction too, settled before any split.

## Shape

1. `no agents`, or a request with none of the words `single`, `areas N` and `readers N` when the facts file's
   **Default shape** is `one reader`: one reader. Go to Approval.
2. In a codebase scope (`<run>/scope.txt` is the one line `.`), write the eligible files of each `<run>/<lang>.txt`
   whose only line is `.` to `<run>/<lang>-files.txt`, one path per line: the files that Phase 1 step 4 writes for
   that list in path mode, with every file of `git -c core.quotePath=false ls-files --cached --others
   --exclude-standard` as the manifest, so that a name that is not ASCII stays literal. The split reads these files.
   The lists of step 4 stay as they are, so a run that ends with one reader restores what step 4 wrote.
3. Run `bash <hunter-runs>/scripts/split-areas.sh <run>`, with ` 1` added for `single` and ` <N>` for `areas N`. It
   prints one line per area, `<k>: <files> files, <bytes> bytes (<production> production) — <units>`, then
   `areas: <n>, <bytes> eligible bytes`. A unit is one directory's eligible files, tests included. One area is the
   whole scope. On a non-zero exit, add the Scope line `Run modes: split failed — <its message>` before
   `Audit completed`, and go to Approval with one reader.
4. Codex is available when `command -v codex >/dev/null && codex login status 2>&1` succeeds. With `no codex`, skip
   the check: Codex does not run. When Codex is not available, the plan shows why: the last line of the output, or
   "codex is not on PATH".
5. Each scope gets `readers N` Claude readers (default 1), and as many Codex readers when Codex runs. One reader in
   all is the one-reader run.
6. The Claude readers start at once: the areas times N. Above 20, refuse before any plan: give the count, and the
   words that reduce it (`readers 1`, `areas <M>`, `single`, `no agents`). The checkers start after the readers end,
   one Claude checker per area at most.

Steps 3 to 5 give the automatic shape when the **Default shape** is `automatic` and no word sets the shape:

| Eligible code | Codex available | Codex not available |
|---|---|---|
| up to 160 KB, or the split gives one area | whole scope: 1 Claude and 1 Codex reader; a Claude and a Codex checker | the one-reader run |
| above 160 KB, 2 to 20 areas | areas: 1 Claude and 1 Codex reader per area; both checkers per area | areas: 1 Claude reader and the Claude checker per area |
| more than 20 areas | packed into 20 areas, as `areas 20` | the same, Claude only |

## Approval

- A run with more than one reader shows its plan and waits for "go". `unattended` skips the wait.
- A run with one reader starts at once, unless the request says `confirm`.
- When a run would wait and nobody can answer, it returns its plan as its final reply and stops. This holds for the
  default wait and for `confirm`. Nobody can answer when another skill or agent started this hunter, or when the
  request says that nobody answers. A caller that has approved the spend adds `unattended`. In `claude -p`, that
  caller also sets `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0`: without it, Claude Code can stop background agents after
  10 minutes of idle waiting, once no background command runs.
- A reply with words makes a new plan, shows it, and waits for "go" again. This also holds when the new plan has one
  reader. A word of the reply replaces each word of the request that sets the same thing: `single` replaces
  `areas 4`. Run Shape again on the same `<run>`; the split first removes every `<run>/a<k>/`.
- After "go", or at once when the run does not wait, a run with one reader continues `<hunter>/SKILL.md` as written,
  from Phase 1 step 5. Its report has no `Read split:` line, also after it waited for "go". When **Context budget.**
  asks to narrow, the question also offers `areas N`, unless the request says `no agents`. A run with more than one
  reader reads `<hunter-runs>/references/several-readers.md` and follows it.

## The run plan

`[…]` is shown only when it applies:

```text
<hunter name> plan: <surface> (<eligible KB> KB eligible, <files> files)

Shape      <whole scope | <n> areas by package> (<automatic | requested: <the words>>)
Readers    per <area | scope>: <N> Claude (<LLM family>, xhigh)[ + <N> Codex (gpt-6.2-sol, high)] = <total> readers
             <k>  <units>   <files> files, <KB> KB
Checkers   per <area | scope>: 1 Claude[ + 1 Codex]; each checks every finding of every reader of its scope
Merge      this session: applies both verdicts; judges each dispute against the rule
           that the dropping checker named; joins duplicates across readers and areas
[Repeats    in every reader: <a whole-scope step> (<where the hunter runs it>)]
Estimate   Claude readers ~$<a>, Claude checkers ~$<b>; merge and reply writing not measured.
           [Codex uses your plan's quota.]
[Codex     not available — <why>]
[Warning   each reader reads only part of a scope above 160 KB]

Reply "go", or change the run with: no codex, single, areas N, readers N, no agents
```

- `<surface>` is `diff <merge base>..<HEAD>` in a diff, `path <paths> at <HEAD>` in a path scope, and `codebase at
  <HEAD>` in a codebase scope. `<merge base>` and `<HEAD>` are the short SHAs of `<run>/mb` and of `HEAD`.
- `<eligible KB>` is the eligible bytes of the split's `areas:` line divided by 1000, and `<files>` is the sum of the
  files of its area lines. Without a split (`no agents`, or a failed split), the eligible bytes are the sizes of the
  files that the split would read: the files of each `<lang>.txt`, or of its `<lang>-files.txt` when the list's only
  line is `.`. `<files>` is their count. Write those `-files.txt` lists first, as Shape says, when the plan is shown.
- `<area | scope>` is `area` when the shape has areas, else `scope`. `<LLM family>` is this session's, as `Opus`.
  `<total>` counts the readers of every scope.
- `requested:` names the words of the request that set up the run, other than `confirm` and `unattended`. With none,
  the shape is `automatic`.
- The area lines come from the split's output, one per area, with each area's bytes in KB.
- The `Repeats` lines are those of the facts file's **Phases** whose condition holds for the scope, as the facts file
  writes them, in its order: one line per whole-scope step that every reader runs again. They show only in a plan
  with more than one reader.
- `<a>` is N × the eligible KB × $3.40 / 100. `<b>` is the number of reports (scopes × N × the LLMs) × $1.60. Round
  both to whole dollars.
- The warning shows when the shape is the whole scope, the scope is above 160 KB, and it has more than one reader.
- A plan with one reader (shown under `confirm`) has the line
  `Readers    this session reads the scope alone; no checkers` in place of Readers, Checkers and
  Merge, and `Estimate   this session ~$<a>` with N = 1.
