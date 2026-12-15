---
name: pr-description
description: Write or rewrite a pull request description that gives the overview of the PR in as few words as clarity allows. Opens with a TL;DR whose form follows the change: a fix states Problem, one Before / After Example and Solution; an addition states what it adds, one Example and how it works; a PR that is one part of a larger feature first places itself in that feature, in a block its sibling PRs share. Keeps only what a reader cannot get from the diff, folds reference that only some reviewers need into a <details> block, and lists what it left out. Use whenever you create a PR or MR, when the user asks to write, rewrite, tighten, shorten or clean up a PR description or body, or says a PR description is too long, vague, hard to scan or disconnected from its feature.
---

# PR Description

A PR description is the overview, not the record. The diff, the tests and the ticket hold the detail. The description holds what a reader needs to understand the purpose of the PR and to judge it, and nothing the reader can get faster from the diff.

Rewrite the description of the PR named in the arguments. With no argument, use the current branch's PR (`gh pr view --json number,title,body`). If the PR has no description, or you are about to create the PR, write one from the diff and the commits against the base branch. Read the diff (`gh pr diff`, or `git diff <base>...HEAD` before the PR exists) in every case: you check every fact against it. Given several PRs of one effort, write them in merge order: the first sets the Part of block that the others copy.

## Reader

Write for a reviewer who has not read the ticket, the spec, the brainstorm, or this conversation, and who gives the description two minutes before opening the diff.

Before you draft, write the reader line: who reads this description, and which words they already know (the terms of their trade, the product's names, the stack). Add a second reader who must act on it, such as a domain expert who signs off. Every other word is new to them: the names of internal files, tools, conventions, test sets and scores, ticket titles, spec phrases, and words this conversation made up.

- Give a new word its meaning in parentheses where it first appears, or say the plain thing instead. Define it only when the description uses it again.
- Use the names the code and the UI use, so the reader can search for them. A code name does not explain itself: it is a new word like any other.
- Give each concept one name and keep it. "Working hours" and "working time" for one thing make the reader wonder whether they are two things. When the code, the ticket and a tool each name it differently, use the name the reader already uses (the repo's `GLOSSARY.md`, else the ticket), give the code's name once in parentheses, and keep that name in every PR this one links to.
- Number a list only when another sentence refers to its items by number. Cite a numbered list from outside ("ruling 4") by its own numbers.
- Write each abbreviation out, or replace it with its plain name ("DH" → "the hub"). Keep only abbreviations the code or the UI shows.

## Shape

Keep the repo's title format (look at its recent merged PRs). The title states the PR's main change in about 70 characters, not counting the ticket tag; a second change goes under What else changes. When the title you propose differs from the current one, the message shows both. Change a title on the host only when the user says so.

```markdown
<one sentence per merge constraint, only when one exists: deploy order, stacked on #N, required migration; the constraint and its reason, nothing the Part of block or the TL;DR says>
<ticket link>

<Part of block, only when the PR is one part of a larger effort>

## TL;DR

<the opening, the Example and the rule, with the labels of a fix or of an addition>

<**What else changes:** facts the rule does not predict>

<other visible optional sections>

<details>
<summary><what the block holds, e.g. "Side effects, known gaps, call tree"></summary>

<folded optional sections>

</details>
```

The visible part is the overview: a reviewer who never opens the fold must still know the purpose of the PR and everything they must act on before merge. The `<details>` block holds reference that only some reviewers need. Its summary names the content, so a reviewer can decide whether to open it; never use a model or tool name as the summary. Leave a blank line after `</summary>` and before `</details>`, or GitHub and GitLab show the Markdown inside as raw text. With nothing to fold, leave out the block.

Keep the visible part, everything above `<details>`, under a ceiling: about 150 words when the TL;DR has no Example, and about 250 when it has one. A Part of block adds up to 90 words to either. A draft under the ceiling still goes through the length pass.

### TL;DR

The TL;DR tells the reader why the PR exists and what the system does after it. Its labels follow from what is true before the PR.

To pick the form, write the Problem sentence. When it states what a user gets wrong or cannot finish today, the PR is a fix. When it only says that the new thing is missing ("the hub has nowhere to keep X", "no route does Y"), it repeats the change in the negative: the PR is an addition, and Adds replaces the Problem. A purely technical change takes the form of a fix: its Problem states what the developer who works in that code gets wrong.

A fix (a bug, a wrong result, a broken step in a flow that exists):

1. **Problem:** one or two sentences, general: the cause in plain words, then what the user sees because of it. Not a single case.
2. **Example:** one case with real values (times, names, amounts), as Before / After of what the user sees. Before shows the Problem and After shows the Solution: pick the case that shows this most clearly, and among such cases the one where a reader would guess wrong. A case that goes the other way belongs under Risk. Give only the values the case needs.
3. **Solution:** one or two sentences, general: what the system now does. State it as a rule, so the reader can predict any case from it.

An addition (a feature, a new route or screen, a filter on a list, a setting):

1. **Adds:** one or two sentences, general: what a user or a caller can now do, and what for. The "what for" is the work or the cost that goes away ("so the LLM reads a contract once, not once for each claim").
2. **Example:** one case with real values: what the user does, and what they get. Give it a Before only when the Before is what a user does or sees today.
3. **How it works:** one or two sentences, general: what the system now does, as a rule the reader can predict any case from. Leave it out when Adds already states that rule, as for a filter.

In both forms:

- When the PR changes something the reader may not know (test data, a tool, a convention), the opening first says in one sentence what it is and what it is for. "The user" is then whoever uses it, such as the person who reads the test score.
- The rule (the Solution, or How it works) ends the TL;DR: a fact it does not predict goes under What else changes, and a step it implies, such as one commit or clean-up, stays in the diff.
- The Example comes before the rule, so the reader sees one concrete case before the general statement. The opening and the rule alone must still tell the reader the purpose of the PR. The Example only makes it concrete.
- A PR that holds a fix and an addition takes the form of its main change, the one its title states. The other goes under What else changes.

The Example is optional for a purely technical change: one that changes no business logic and nothing the user sees, such as a refactor, a dependency upgrade, a build or CI change, or a performance fix with the same output. Leave it out when no Before / After of what a user sees exists. Keep it when the change alters a business rule or what the user sees. A small `diff` sketch of the change belongs in the TL;DR; when a later screenshot shows the same, keep the sketch and let the screenshot carry the detail.

### Part of a larger effort

A PR is one part of a larger effort when one feature needs this PR and other PRs before a user can use it. Look for those PRs where the ticket's parent, a plan or a spec, or a stack of PRs names them. A fix that the feature needs first is a part. PRs that no single feature needs are not an effort, even when one ticket or plan lists them, such as the fixes of a backlog. The reader of one part has not read the plan and meets the feature here for the first time. So the description first places the PR in the effort, with a block that every sibling PR (another part of the same effort) shares:

```markdown
**Part of [<feature name>](<its ticket, epic or spec>)**<, <the unit's number and name, when the effort has units>>. <The feature in one or two sentences: what a user does with it, and what for.>

Parts, in merge order:
- #101 <what the part adds, at most ten words>
- **#102 <…> (this PR)**
- #103 <…>
```

- Write the block from the effort's own source: the plan, the spec or the parent ticket. Its sentences describe the whole feature, not the unit and not this PR.
- The list holds the parts of the smallest unit the PR belongs to (its plan, else its stack), with no status. A part with no PR yet has its ticket. Past seven parts, the list holds this PR and the one on each side of it, and the line above it gives the count.
- Sibling PRs share the block word for word; only the bold line moves. Read the siblings' descriptions first. When one has the block, copy it. When none has, write it, and name the open siblings that need it in the message to the user (Output). A copied block stays as it is: a clarity finding inside it goes on the Siblings line, because a change must reach every sibling.
- The block gives the feature its one name and one definition. The rest of the description, and every sibling, uses that name as a word the reader knows.
- The TL;DR is this PR's alone, as a fix or an addition.
- When the main change of this PR reaches no user until a later part merges, three things follow:
  - The opening says so in one more sentence, and names that part ("No front end calls the route yet; #103 applies the saved version to a claim").
  - The Example shows what a caller of the new code gets.
  - The title is the ticket tag, the feature's name, a colon, then the words of this PR's line in the list (`[T-12] Templates: save a draft as version 1`).

  None of the three applies to a part that reaches users at once, such as a fix the feature needs: its title states its own change.

### Optional sections

Add a section only when you can name the reader who needs it and the TL;DR does not already serve that reader.

- **What else changes**: behaviour the reader would not predict from the rule: a side effect, a second fix (with its own Before / After when it is the only change a user sees today), a changed stored text, a deleted test and what still covers it, a case where the rule surprises. One bullet each. Visible when a reviewer must act on an item before merge; otherwise folded.

Visible:

- **What other repos must do**: the change another service, the front end or another team must make, with the file or field. Check each request against that repo first; drop the ones already done.
- **Risk**: a change that is hard to undo (migration, deleted data, removed API field), or one that reaches further than the diff suggests (other screens, other consumers).
- **Please confirm**: what a named person must decide before merge, at the end of the TL;DR. Each item is one statement with real values that they can answer with yes or no. An open question becomes the statement of what the PR does now. Number the items only when there are two or more; the reasons then go in the fold, numbered to match. Say where the values of each item come from. Say what the person must run only when they must run something.
- **Screenshots**: a PR that changes what a user sees shows it, unless no image shows the change better than the text. Use images that already exist (a brief record, a test run) before you make new ones. Give each a one-line caption that says what to look at. Link a committed image at a fixed commit, `https://github.com/<owner>/<repo>/blob/<sha>/<path>?raw=true`: the link works in a private repo for readers with access, and a later push cannot break it.
- Any section the repo's PR template or AGENTS.md requires.

Folded:

- **Known gaps**: what the PR knowingly leaves broken, as the outcome a user sees, and the follow-up.
- Structural views larger than the TL;DR sketch (writing rule 6).

The fold is for reference, not for what you would otherwise cut. Leave out, in both parts, what the diff, the commits or CI already show, and what no reader acts on:
- file-by-file change lists, lists of deleted or renamed symbols, test lists, golden-file names, counts of tests that passed;
- refactors with no visible effect: one line at most ("`X` moved to `Y`; output unchanged");
- history: what was tried, how the bug was found, earlier review rounds;
- a table or list of cases that the rule already decides;
- links to Claude sessions.

## Writing rules

1. **Observable outcomes.** State a problem as what the user sees, where, what they expected, and what they got.
   - Bad: "An exclusion row reports a period that its own rule does not define."
   - Good: "The holiday row ends at Sat 10:43, the next SOF event. The holiday ends at Sat 08:00."
2. **No abstract nouns without a referent.** "Rule", "period", "behaviour", "semantics", "logic", "handles", "defines", "edge case": say which one and what it does, or cut the sentence.
3. **No figurative language.** Write the literal claim.
4. **ASD-STE100 where it fits.** Active voice, one idea per sentence, sentences under 25 words.
5. **Positive form; a change reads as a change.** "Laytime now stops at 17:00", not "Laytime no longer fails to stop". "Now" marks what is new; "should" marks a follow-up that is not done yet.
6. **Structure over prose.** When the content is structural, pick the smallest view that shows the change, and keep only the calls, files, props or states the point needs:
   - a `diff` of the shape that changes, matched to the topic: pseudocode for logic, a call tree for control flow, a component tree for UI, a shallow file tree for a move;
   - an ASCII diagram (`hub ──► calculator ──► claim page`) when the change is in who calls whom; Mermaid only when the flow has more steps or branches than ASCII shows clearly;
   - a table when cases differ on two axes.

   Lead each section with its answer. Keep a list to five items; group and rank longer ones, most important first.
7. **Zinsser:** simplicity, brevity, clarity, humanity. Cut filler: "just", "basically", "note that", "in order to", "it is worth mentioning". Cut a hedge ("perhaps", "might", "could possibly") unless it carries real uncertainty; then say what is unverified.

## An example

The top of a calculator PR, a fix, after the length pass:

> Deploy to dev before hub MR !573 merges: its test requires the hub's default for each stoppage to equal the calculator's.
>
> **Problem:** When the charter party (CP) says nothing about waiting for tide or mooring, the calculator counts that time in full, but the hub counts it only while cargo is worked. So a request with no value for these stoppages uses up laytime that the hub would not count.
>
> **Example:** CFL Proud waits 3 hours for the tide after laytime started. The request has no value for `WAITING_FOR_TIDE`.
> - Before: the 3 hours count as laytime. Demurrage is EUR 8,967.60.
> - After: they do not count. Demurrage is EUR 8,248.85.
>
> **Solution:** The calculator's default for `WAITING_FOR_TIDE` and `MOORING` becomes the hub's: laytime counts the time only while cargo is worked, and demurrage counts it in full.

Why it works:
- The merge constraint comes first, because it asks the reader to act.
- The Solution is a rule. The reader can work out every mix of laytime or demurrage, cargo worked or not.
- The first draft also had a four-row table of exactly those mixes. The Solution decides every row, so the table went.
- The Example gives one ship, one wait and one amount, not the voyage timeline.

## Check before you hand it over

Three passes, in this order:

1. **Facts.** Check each claim against the diff. A claim the diff cannot show (the state of a test, another repo, a measured number, what happened before) needs its own check, which you name, or it goes. Compare each count with the list or table it counts. Note what you could not verify. Compare a Part of block with each sibling's, word for word. For a change to what a user sees, check that the visible part shows it in an image; if it does not, tell the user why.
2. **Clarity.** You cannot read your own draft as the reader: you know what every word means. Dispatch a cold reader: a fresh subagent that gets the path of the draft and the reader line, and no diff, ticket or conversation. Ask it to read only that file and to report:
   - the purpose of the PR and the change in its own words, for a part also what the larger feature is for, and which part of all that it guessed;
   - every word it needed and the text did not explain, with the sentence;
   - every sentence it read twice;
   - words that may name one thing;
   - numbers or claims that do not agree;
   - what the text asks whom to do before merge;
   - every sentence it could skip and still restate the purpose and the change.

   Tell it to list every case and to suggest no rewrite. Then fix only:
   - the sentences that led to a wrong part of its restatement, guessed or not;
   - a claim it read differently from what the PR does, numbers or claims that disagree, and two names for one thing.

   Skip the rest, such as a guess that is right, a word it did not need to restate the PR, or a question about how a claim was checked.

   Before you reword a sentence, ask whether the length pass would cut it; if it would, cut it and list it under Length cuts. A fix replaces the sentence; it does not add an explanation beside it. If the fix needs a new term, use a plain word instead. Dispatch a second cold reader only when the first one restated the purpose or the change wrongly. When you cannot dispatch a subagent, list every noun the draft uses for a thing in the project, and beside each the sentence that says what it is; a noun without such a sentence is a finding.
3. **Length.** Start with the sentences the cold reader could skip. For each sentence, ask: does an earlier sentence or term already say or imply it? Can the reader get it faster from the diff? Would the reader miss it if it went? Cut it unless the answers are no, no, yes. Then apply the rule to each case the description lists: a case it already predicts is a repeat, so cut it unless it is the Example. Then check the fold line: move to the visible part each folded fact that a reviewer must act on before merge, and fold each visible section that only some reviewers need. Then count the visible part against the ceiling (`sed '/<details>/,$d' <draft> | wc -w`). While it is over, cut again with these questions. What is still over goes to the user (Output).

A rewrite of a short description that already passes these checks stays about as long as it was. Each sentence you add must fix a wrong or missing fact, not restate one.

The draft is done when the TL;DR alone lets a reader predict the PR's effect on a case it does not list, and no sentence can go without the reader losing a fact.

## Output

1. Write the draft to a file in the scratchpad.
2. Show the user this message, one line per item:

   ```
   <visible words> visible words (ceiling <n>), <n> folded. Draft: <path>
   Reader: <who reads it, and what they do not know>
   Clarity fixes (<n> fixed, <n> skipped):
   - "<old words>" → "<new words>"
   Length cuts (<n>):
   - "<cut words>" (<which question it failed>)
   Kept although the cold reader could skip it:
   - "<words>" (<what the reader would lose>)
   Left out (ask for any):
   - <fact> (<where it is: a commit, the diff, the ticket>)
   Not verified: <claim> (<the check it needs>)
   Over ceiling: <section>: <why a reviewer needs it>
   Siblings: <the PRs whose Part of block is missing or differs; a finding inside the shared block>
   Approve or edit:
   Title: <title> <(now: <the current title>), when you propose another>
   <the draft, word for word>
   ```

   Without the draft, the message is about 200 words. The Reader, Left out, Not verified and Over ceiling lines are each one clause of at most 12 words, plus the part in parentheses. A clarity fix is the two quoted phrases and the arrow: the phrase that changed, at most eight words on each side, so that each side reads without the draft. A Length cuts or Kept line quotes at most eight words of the sentence, enough to read without the draft. A length cut names the question it failed: repeats X, in the diff, or not missed. A Kept line names the fact the reader would lose. Each sentence the cold reader could skip appears in Length cuts or in Kept. A Not verified line names a claim that the draft still makes. For a new draft, Left out holds at most five facts a reviewer is most likely to ask about. For a rewrite, the first line gives old → new, and Left out holds each fact you dropped from the old description, with the reason (in the diff, repeats X, history, no reader). The Kept, Not verified, Over ceiling and Siblings lines appear only when they have an item. Given several PRs, write one draft for each and send the messages together, in merge order.
3. The visible part is the user's promise to the reviewer that it is worth their time, so the message ends with the draft word for word. Apply the user's edits to the draft.
4. Only after the user approves, create the PR with the draft as its body (`gh pr create --body-file <draft>`). Update an existing PR (`gh pr edit <n> --body-file <draft>`), or a sibling's Part of block, only when the user says so.
