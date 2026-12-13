# A run with several readers

Contents: Readers · Status · Checkers · Merge

`<hunter-runs>/SKILL.md` sends a run with more than one reader here, after Approval. The names that it defines hold
here too: `<hunter>`, `<hunter name>`, `<hunter-runs>`, `<root>` and `<run>`.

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


## Status

The status of a reader or a checker is the line that `bash <hunter-runs>/scripts/check-replies.sh` prints: `completed`,
or `failed — <what>`:

- for a reader, `check-replies.sh report <k> <run>/a<k>/r<i>.md`;
- for a checker, `check-replies.sh verdicts <k> <reply> <report>...`, where `<reply>` is the checker's reply and the
  reports are the files that its prompt lists, in that order.

Never judge a reply by eye. A Codex reader or checker whose job is not `ok` keeps the launcher's status. A reader or
checker whose agent could not start, or whose job has no status line, is `not started`. In a scope without findings,
each checker is `no findings`. Start no reader or checker again. The findings of a failed report are neither checked
nor merged.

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
   - Surviving copies: one finding, built as follows.
     - **Claim.** The claim whose every site clears the category's evidence bar wins, and a wider claim does not win
       because it covers more. The kept claim brings its category and Action. When both claims clear the evidence
       bar, the **Join** precedence picks. Where no rule of it applies, the tie-break picks.
     - **Tie-break.** Keep the copy with more locations, then the copy from the lower area number, then the one with
       the lower report ID.
     - **Severity.** The finding takes the higher Severity and the higher Impact of the copies.
     - **Location and anchor.** When each copy has a location with no near location in the other, its Location lists
       the locations of all, also those that a copy cites only as context. Its anchor is the anchor of a copy: the one
       whose path sorts first, and of two on one path, the lower line. The anchor comes first in the Location. The
       merge writes no anchor that no checked reply holds.
     - **Action.** Its Action covers each site of the defect, and needs no word for a location cited only as context.
     - **Widening.** When another surviving copy shows a case of the defect that the kept claim leaves out, and that
       case clears the evidence bar, widen the finding: add words to the claim that name the case, extend the Action to
       cover it, and add that copy's excerpt for it to the evidence. Widening only adds: every word of the kept copy's
       claim and every line of its evidence stay.
     - **Merge line.** A joined finding's log entry may have a `Merge:` line that says why the copies are one defect,
       which copy the finding kept, and what it took from the others. A widened finding's entry must have one.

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
    - Each line that the facts file's **Scope lines** names, merged by its kind:
      - **Once**: context that does not depend on a language, and that every reader builds from the same input. The
        merge takes the line from the first completed report in key order. When another completed report's line
        differs, the merge keeps the first and adds `Scope differs: <line> — <report IDs>` after it, so a wrong kind
        or a reader's error shows. That line is the merge's own and stays.
      - **Per entry**: a line, or a line per language, that lists entries by language or by candidate. A reader
        detects only its area's languages, so its report holds only their entries. The merge writes each entry once,
        from every completed report. When two reports give one entry different values, it keeps both and names the
        reports.
      - **Per unit**: one line per unit, which differs by area. The merge keeps each distinct line once.
      - **Counted**: a count per reader. The merge writes one line per reader position, summed over the areas, as
        `<the line's name> (<position>): <the summed counts>`. It never sums two readers of one scope: nobody knows
        how far their reads overlap. Text around the counts that differs between reports is kept as each distinct
        text.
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
