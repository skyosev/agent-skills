---
name: hunter-runs
description: Splits one code hunter's audit over areas and over Claude and Codex readers, checks each finding twice, and merges one report. A hunter reads it by path from its Run modes paragraph; it is not started on its own.
user-invocable: false
disable-model-invocation: true
---

# Hunter runs

Contents: The facts file · Words · Shape · Approval · The run plan · Readers · Checkers · Merge

This session reads the request's words, chooses the shape, shows the run plan when the approval rules say so, starts
the readers and the checkers, and merges their reports. A reader audits one reading scope with the whole hunter, in
Party mode on its snapshot, Phase 1 included: the whole scope, or one package area. A checker judges every finding of
every report of one scope again, in a fresh context: it runs the steps that the facts file's **Phases** names for
checkers. This session judges disputes and joins duplicates, so it writes none of the reports: it reads no code for
findings, and opens code only where a merge step asks. The readers answer the context budget, so ask nothing about
it. With one reader, this session is the reader: it continues `<hunter>/SKILL.md` from Phase 1 step 5.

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
| Scope lines | when readers write Scope lines after Phase 1 step 4 | Each such line, with its kind (below) | merge |
| Recommendation entries | when the report format has entries without a finding | Each entry's name, its condition, and what readers supply for it | reader, merge |
| Reader rules | when needed | Rules for a reader in a split run | reader, checker |
| Default shape | yes | One line, `one reader` or `automatic`: the shape of a run whose request asks for none | this session |
| Shape rules | when needed | Conditions that force a shape | this session |

The kinds of Scope lines:

- **Once**: context that does not depend on a language, and that every reader builds from the same input. The merge
  takes the line from the first completed report in key order. When another completed report's line differs, the
  merge keeps the first and adds `Scope differs: <line> — <report IDs>` after it, so a wrong kind or a reader's error
  shows.
- **Per entry**: a line, or a line per language, that lists entries by language or by candidate. A reader detects
  only its area's languages, so its report holds only their entries. The merge writes each entry once, from every
  completed report. When two reports give one entry different values, it keeps both and names the reports.
- **Per unit**: one line per unit, which differs by area. The merge keeps each distinct line once.
- **Counted**: a count per reader. The merge writes one line per reader position, summed over the areas, as
  `<the line's name> (<position>): <the summed counts>`. It never sums two readers of one scope: nobody knows how far
  their reads overlap. Text around the counts that differs between reports is kept as each distinct text.
- A line that cites finding numbers gets the final numbers at Layout (Merge). A dropped finding's number goes, and a
  line left with no number goes.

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
  reader goes on to Readers.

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

## Readers

The run folder:

```text
<run>/<lang>-files.txt                 in a codebase scope, the eligible files of a list whose only line is "."
<run>/areas.txt                        the split: one line per scope, "<k>: <files> files, <bytes> bytes (<prod> production) — <units>"
<run>/a<k>/scope.txt, scope-meta.txt   the snapshot of scope k; the whole scope is a1
<run>/a<k>/owned.txt                   the paths where the findings of scope k may anchor; no path is in two scopes
<run>/a<k>/whole-scope.txt             the run's raw manifest, for the steps that the facts file names as whole-scope
<run>/a<k>/r<i>.md                     report r<i> of scope k
<run>/a<k>/claude-check.md             the Claude checker's verdict list of scope k
<run>/codex/a<k>-r<i>/                 the Codex reader job of report r<i>: prompt.md, reply.md, log.txt
<run>/codex/a<k>-check/                the Codex checker job of scope k
<run>/merge-log.md                     the dropped lines and each finding's provenance, kept out of the report
```

Report IDs are per scope, in the order Claude 1, Codex 1, Claude 2, Codex 2, …, over the LLMs that run. With
`no codex` and `readers 2`, `r1` is Claude 1 and `r2` is Claude 2. `Claude 1` and `Codex 1` are reader positions. The
checkers see report IDs only, so that no checker knows which LLM wrote a report; this session keeps the mapping.

Start every reader in one message, each with this prompt and nothing else, every path absolute:

```text
Read <hunter-runs>/references/reader.md, then <hunter>/SKILL.md and <hunter>/references/split-runs.md,
and follow them.
Repository: <root>. Snapshot: <run>/a<k>. Area <k> of <n>.
```

- **Claude readers.** One general-purpose agent per Claude reader, in the background. Pass each agent `model`, the
  alias of this session's LLM family (`opus` in an Opus session), and `effort: xhigh`. The Agent call takes an alias,
  not a full ID, and an alias in this session's family runs on this session's version. Without them, a sub-agent
  setting exported for other work, such as `CLAUDE_CODE_SUBAGENT_EFFORT`, would choose the readers. A sub-agent does
  not get the skill text that this session loaded, so its prompt carries absolute paths.
- **Codex readers.** One Bash command for all of them, in the background, with the Bash tool's `timeout: 3720000`. It
  writes the prompt to `<run>/codex/a<k>-r<i>/prompt.md` for each Codex reader, then runs
  `bash <hunter-runs>/scripts/codex-jobs.sh <job>...` on those job folders. The launcher prints one line per job:
  `<job>: ok`, or `<job>: failed — <why>`. Without the timeout, `claude -p` stops a background command after
  10 minutes, and the launcher can run for an hour: its cap of 3600 s, 60 s to kill a job, and 60 s spare.

Each reply arrives when its reader ends. Write each Claude reader's reply verbatim to `<run>/a<k>/r<i>.md`: Claude
Code refuses a report file from a sub-agent, so this session writes it. When the launcher ends, copy the `reply.md`
of each `ok` job to `<run>/a<k>/r<i>.md`. So the checkers' paths do not name the LLM.

A reader's status is the line that `bash <hunter-runs>/scripts/check-replies.sh report <k> <run>/a<k>/r<i>.md`
prints: `completed`, or `failed — <what>`. Never judge a report by eye. A Codex reader whose job is not `ok` keeps the
launcher's status. A reader whose agent could not start, or whose job has no status line, is `not started`. Start no
reader again. The findings of a failed report are neither checked nor merged.

A report whose status is `failed — no anchor: …` or `failed — anchor outside the area: …` is repaired, not failed.
When the finding's Location or evidence shows which path of `<run>/a<k>/owned.txt` it means (most often its path
without the folders), write the Location's first word as that path and its line into the saved reply. Otherwise drop
the finding: delete its block, lower the header's count and the `Audit completed` count by one, keep the other
numbers, and log `dropped (anchor): <Location as written> — <claim in one clause> — from: <key>`. Run the check again
until its status names no anchor. A repair changes one Location line, and a drop removes one block and lowers two
counts: every other line of the saved reply stays as the reader wrote it. The checkers start after the repairs, so
no verdict list names a dropped finding.

## Checkers

Start the checkers when every reader has ended. A scope gets checkers only when its completed reports hold a finding,
and the prompt lists only the reports with findings. Each such scope gets one Claude checker, and one Codex checker
when Codex readers ran. Start them all in one message:

- each Claude checker as a general-purpose agent in the background, with the same `model` and `effort` as the
  readers;
- every Codex checker in one background Bash command, with `timeout: 3720000`. It writes each prompt to
  `<run>/codex/a<k>-check/prompt.md`, then runs the launcher on those job folders.

The prompt is the same for both, every path absolute:

```text
Read <hunter-runs>/references/checker.md, then <hunter>/SKILL.md, <hunter>/references/split-runs.md
and <references>, and follow them.
Repository: <root>. Scope <k>. Snapshot: <run>/a<k>.
Reports: r1 <run>/a<k>/r1.md, r2 <run>/a<k>/r2.md.
```

`<references>` is every file under `<hunter>/references/` that this session read in Phase 1, other than the facts
file, and each file that **Phases** names for checkers.

A checker's reply is its verdict list. Write each Claude checker's reply verbatim to `<run>/a<k>/claude-check.md`,
as for a Claude reader's reply. A Codex checker's reply is `<run>/codex/a<k>-check/reply.md`.

```text
verify <k>: <kept> kept, <dropped> dropped, <fixed> fixed
<report ID> #<n>: keep
<report ID> #<n>: drop — <rule> — <file:line evidence>
<report ID> #<n>: fix — <evidence> — <new Action text>
```

Read each line without a leading `- `, `*` and backticks.

A checker's status is the line that `bash <hunter-runs>/scripts/check-replies.sh verdicts <k> <reply> <report>...`
prints, where `<reply>` is the checker's reply and the reports are the files that its prompt lists, in that order:
`completed`, or `failed — <what>`. Never judge a verdict list by eye. A Codex checker whose job is not `ok` keeps the
launcher's status. A checker that could not start is `not started`. In a scope without findings, each checker is
`no findings`. Start no checker again.

## Merge

Merge when every checker has ended. Within its scope, a finding is `<report ID> #<n>`, so two reports of one scope can
both hold a `#1`. Its key is `area <k> r<i> #<n>`: its scope, its report and the number in its heading. The whole
scope is area 1. Copy each finding's block as its reader wrote it, or derive it again from the code, except where a
step below changes it. An edit may remove repetition, but not a condition, a site or evidence. Every dropped line and
every clause about a finding's origin and verdicts goes to the merge log (step 12), never to the report.

1. **Verdicts.** Only the verdict lists of `completed` checkers count. A verdict applies only to its own report's
   finding: another report's copy of the same finding keeps its own verdicts, and step 4 joins the copies. For each
   finding:

   | Claude checker | Codex checker | Result |
   |---|---|---|
   | keep | keep | keep |
   | drop | drop | drop, with a `dropped (checkers)` line |
   | drop | keep (or the reverse) | a dispute (step 2) |
   | drop | fix (or the reverse) | a dispute (step 2). When the finding stays, the fix applies |
   | fix | keep (or the reverse) | the fix applies |
   | fix | fix | pick one of the two Actions, or merge them |
   | one checker failed or did not start | — | the other checker's verdict applies alone; the `Read split` line records the failed checker |
   | both checkers failed | — | the scope's findings stay unchecked, and `Audit completed` ends with `— partial: <scope> not verified` |

   Without Codex readers, the Claude checker's verdict applies alone. A drop by a verdict that applies alone gets a
   `dropped (checkers)` line that names its checker: `by the Claude checker` or `by the Codex checker`. A kept
   finding stays as its reader wrote it. A fixed finding takes the new Action, all the text after the second ` — `,
   and its log entry gets the `Action changed:` clause. A dropped finding leaves the report. Of two fixes, take
   one Action word for word, unless each covers a site or a condition that the other lacks: then merge them.
2. **Disputes.** Open the code, and judge the finding against the rule that the dropping checker named. When the
   rule holds, drop the finding with its `dropped (dispute)` line. Otherwise keep it, and its log entry gets the
   `dispute:` clause. Both name the checker that dropped, so real runs show whether this session overrules one
   checker's drops more often than the other's.
3. **Disagreement**, between readers of different areas only: within one scope, the checkers have judged every
   finding. When a report's `dropped:` line or another Scope note drops a candidate with a reason, and a report of
   another area holds that candidate as a finding that steps 1 and 2 keep, open the code that the finding cites and
   judge it against that reason. Drop it when the reason holds under a named rule of `<hunter>/SKILL.md` or one of
   its references, with its `dropped (disagreement)` line. Otherwise it stays, and its log entry gets the clause
   `another area dropped it: <reason>`.
4. **One finding per defect.** This step takes every finding of the completed reports, the dropped ones included. Two
   locations are near when they are in the same file, and within 3 lines of each other or in the same function. Two
   findings from two reports are candidates for one, whatever their categories, when a location of one is near a
   location of the other, or when the facts file's **Join** names a key that both share. Join them only when they
   name the same defect: two findings in one function can be separate. The copies of one defect share one place, the
   kept copy's finding or one dropped line that names them all:
   - Every copy dropped: one dropped line, of the kind that dropped the copy that the tie-break would keep.
   - Some copies dropped and others surviving: a dispute. Open the code, and judge a surviving copy against the
     dropped copy's rule. When the rule holds for the defect itself, drop the defect with one `dropped (dispute)`
     line. When the rule held only for the dropped copy's claim or Action, the surviving copies stay, and the
     finding's `dispute:` clause names that rule.
   - Surviving copies: one finding. The claim whose every site clears the category's evidence bar wins, and a wider
     claim does not win because it covers more. The kept claim brings its category and Action. When both claims
     clear the evidence bar, the **Join** precedence picks. Where no rule of it applies, keep the copy with more
     locations, then the copy from the lower area number, then the one with the lower report ID. The finding takes
     the higher Severity and the higher Impact of the copies. When each copy has a location with no near location in
     the other, its Location lists the locations of all, also those that a copy cites only as context. Its Action covers
     each site of the defect, and needs no word for a location cited only as context. Its anchor is the anchor of a
     copy: the one whose path sorts first, and of two on one path, the lower line. The anchor comes first in the
     Location. The merge writes no anchor that no checked reply holds. When another surviving copy shows a case of
     the defect that the kept claim leaves out, and that case clears the evidence bar, widen the finding: add words
     to the claim that name the case, extend the Action to cover it, and add that copy's excerpt for it to the
     evidence. Widening only adds: every word of the kept copy's claim and every line of its evidence stay. A joined
     finding's log entry may have a `Merge:` line that says why the copies are one defect, which copy the finding
     kept, and what it took from the others. A widened finding's entry must have one.

   A dropped line of several copies takes its location and claim from the copy that the tie-break would keep, and
   its rule, evidence and checker from the drop that it records.
   `Found by:` names every reader LLM whose report held a copy, dropped copies included.
5. **Keys.** The `from:` of each finding's log entry and of each dropped line names the keys of the copies that it
   holds, the kept copy first, separated by `; `. Before Layout, check that every finding of every completed report
   has its key in exactly one place.
6. **Action pairs.** When the facts file has **Action pairs**, run what it says on the findings of two reports that it
   pairs: open the code, and judge their two Actions together.
7. **A changed Action is checked again.** When the facts file has **Action checks**, run them on the final wording of
   each Action that this session writes or changes: a merge of two fixes, a joined finding, an Action that
   **Action pairs.** changed, a fix extended to another site. A checker's fix taken word for word is not checked
   again: its checker has run them. The `Action changed:` clause names a checker when the Action is that checker's
   new Action word for word, and `this session` when the merge wrote it. Every finding whose Action differs from its
   kept copy's gets the `Action changed` clause.
8. **Layout.** One list in the report format's Order. Number the findings from 1, and fix every `#<n>` that a reader
   wrote, those inside the blocks included: a reader's `#<n>` names a finding of its own report, which the key of its
   copy names. Give a line of the facts file's **Scope lines** that cites finding numbers the final numbers too: a
   dropped finding's number goes, and a line left with no number goes.
9. **Count.** `Audit completed: <N> findings` counts the findings. Add one ending per case:
   - `— partial: <scope> not audited`: no reader of the scope completed;
   - `— partial: <scope> <position> not audited` or `— partial: <scope> <position> not started`: one reader of a
     scope that another reader completed;
   - `— partial: <scope> not verified`: the scope has findings, and no checker of it completed.

   `<scope>` is `area <k>` or `whole scope`. `<position>` is `Claude <n>` or `Codex <n>`. Each case adds its own
   ` — partial: `, so two cases read:

   ```text
   Audit completed: 7 findings — partial: area 2 Codex 1 not audited — partial: area 3 not verified
   ```

10. **Scope**, in this order, with `Audit completed` last. No other line of a report reaches the final report.
    - The Phase 1 lines that this session wrote up to step 4, once: they describe the whole scope. Leave out each
      report's line of the same name.
    - Each line that the facts file's **Scope lines** names, merged by its kind (The facts file). A
      `Scope differs: <line> — <report IDs>` line, which the **Once** kind writes after the line that it names, is
      the merge's own and stays.
    - The `not read: <n> files — context budget` line of each report, merged as **Counted**: a reader writes it when
      its area is larger than it can read.
    - The `Read split:` line. `<alias>` is the `model` that the Claude readers got. Under it, one sub-line for each
      reader or checker whose status is neither `completed` nor `no findings`, with its status word for word: the
      `r<i> #<n>` of a status names a finding of a report, not of the final list.

      ```md
      - Read split: <n> readers over <the whole scope | <n> areas by package>, <automatic | requested: <the words>> — per <area | scope> <N> Claude (<alias>, xhigh)[ and <N> Codex (gpt-6.2-sol, high)] — <Claude checker | Claude and Codex checkers> — merged by this session
        - area <k> <r<i> (<position>) | Claude checker | Codex checker>: <failed — <what> | not started>
      ```

11. **Evidence.** Each finding's evidence is its kept copy's evidence. A joined finding adds the excerpt of each
    location or case that it took from another copy.
12. **Merge log.** Write `<run>/merge-log.md`: the `dropped (anchor)` lines of Readers, then the dropped lines of
    steps 1 to 4, one per defect, then one entry per finding. The report carries none of it. `<location>` is a
    dropped defect's anchor, one `file:line`. `<checker>` is `the Claude checker`, `the Codex checker` or
    `both checkers`. `[…]` is shown only when it applies:

    ```text
    dropped (anchor): <Location as written> — <claim in one clause> — from: <key>
    dropped (checkers): <location> — <claim in one clause> — <rule> — <evidence> — by <checker> — from: <keys>
    dropped (dispute): <location> — <claim in one clause> — <rule> — <evidence> — by <checker> — from: <keys>
    dropped (disagreement): <location> — <claim in one clause> — <rule> — <evidence> — from: <keys>
    #<N> — Found by: <Claude | Codex | both> — from: <keys> — Claude checker: <keep | fix | drop | failed | not started> — Codex checker: <…>[ — dispute: dropped by <checker> under <rule>; kept: <reason>][ — Action changed: <what changed>, by <the Claude checker | the Codex checker | this session>][ — another area dropped it: <reason>]
    #<N> — Found by: <Claude | Codex | both> — from: <keys> — not verified
    ```

    Each checker clause gives that checker's verdict on the kept copy, or `failed` or `not started`. The Codex
    checker clause appears only when Codex readers ran. When no checker of the scope completed, the entry ends
    `— not verified` in their place. When the entry has a `Merge:` line, it comes next.
13. **Recommendations.** Write `## Recommendations (Priority Order)` when the hunter has a **Delegated to tools.**
    paragraph or the facts file has **Recommendation entries**. First the Tooling block, as that paragraph says,
    with no finding: the Order of the findings is the priority order. Then each entry whose condition holds: check
    the condition once, over the repository, as a one-reader run does, and take what the entry names from every
    completed report. An entry in a report is what its area supplies, and never shows that the condition holds: an
    entry that every report holds is left out when the condition fails.
14. **Save** as the hunter's Produce Report phase says. When the report goes to that phase's default path, run
    `bash <hunter-runs>/scripts/split-report.sh <report> <run>`. A report saved to a caller's output path stays one
    file. The script prints `one file: <report>`, or `split: <folder>/index.md, <m> area files` when it splits the
    report. On exit 1, fix what it names, most often an anchor without its path from the repository root, and run it
    again. Name the file that it prints and `<run>/merge-log.md` in the final reply.

    The split: a report of a run with two or more areas, longer than 800 lines, becomes a folder of the same name.
    `index.md` holds the title, the Scope, one line per finding in Order with a link to its file, and the
    Recommendations. `area-<k>.md` holds the findings whose anchor is in area k, unchanged and in Order. A finding
    keeps its number, so a `#<n>` names one finding in every file. The script holds the gate: a shorter report stays
    one file.
