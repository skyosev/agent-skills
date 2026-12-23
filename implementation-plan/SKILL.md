---
name: implementation-plan
description: Turn a source document (a brainstorm.md, a spec.md or an issue.md) into a plan of as few task files as the work allows, in its session folder, with seams, test outlines and critical code; then have it reviewed or implemented. Reports omit empty sections — no placeholder headings, empty tables, or negative statements like "no issues found".
argument-hint: "<source document> [instructions]"
disable-model-invocation: true
---

# Implementation Plan

Arguments: `$ARGUMENTS`. The request names the source document and may add instructions; an instruction in the request outranks this skill. When it names no source document, ask for one and suggest the newest `spec.md` or `brainstorm.md` in a session folder (the Artifact folder section of `brainstorm/SKILL.md`, beside this skill's directory, says where those folders are).

The **source document** is what you plan from: a `brainstorm.md`, a `spec.md` or an `issue.md`.

Write the plan for an engineer who has seen neither this codebase nor the source document. They write idiomatic code in the project's language once they know the exact interface and the exact test, and they make a reasonable choice wherever the plan leaves one open. What they cannot know is what you decided: which files, which names and signatures, which values from the source document, which tests prove each task. The plan records those decisions. DRY. YAGNI. TDD.

## 1. Read

- The source document in full, and the documents it links that bear on the work (a handoff, an earlier plan).
- The code the source document touches, in every repository it touches: the types and signatures, the tests and their conventions, the lint limits, the test command.
- The current commit of each repository. Line numbers in the plan refer to it.

Reading is done when you can name, for each requirement of the source document, the file and symbol it changes. One plan covers every unit of the source document, in the order of its `Units`. When the request asks for some units only, plan those, and say so in the Goal line. When a source document without `Units` covers independent subsystems that each ship value alone, suggest one plan per subsystem before you write anything. When the request says to ask nothing, write one plan and put the suggestion in Questions for Reviewer. `## Questions for Reviewer` is a section at the end of the index (§2).

## 2. Where the plan goes

A request to run this skill is a request for the files of this section. It is also the go-ahead to write them. Only when you suggest more than one plan to the user (§1), wait for the answer first. A note of Claude Code can name another file for a requested plan, such as `plan-for-review.md`. That file is for a short outline in the chat. It does not take the place of these files, so do not write it.

- **Folder:** the session folder that holds the source document, when it is a document in one, such as a `spec.md`, a `brainstorm.md` or an `issue.md`. For any other source document, a new session folder, placed by the Artifact folder section of `brainstorm/SKILL.md` and named `<Y-m-d>-<name>`: today's date, then kebab-case words that say what the plan delivers (a ticket id first, when the source document has one). Plan files already in the folder are the earlier version of this plan: revise them in place.
- **The next unit of a source document that already has a plan:** add its tasks to that plan, because a topic has one folder. Update the header: the title and the Goal line cover the new unit, and each Global Constraint, Plan Decision and line of Review Focus that holds only for the earlier unit says so. Then add those of the new unit, with up to five lines of Review Focus. The section in `BACKLOG.md` and the link to it follow the title. In the task list, mark each task that you find implemented as `done`, with its commits, and leave its steps as they are. Add to the header: "Tasks marked `done` are finished: start at the first task without the mark." Each new task names the commit that its own line numbers refer to. A plan that had one task now gets its `00.plan.md`: the header and `## Questions for Reviewer` move there, and the task file then starts with `# Task 1: …` and the "Part of the plan" line.
- **New tasks behind a gate:** the first new task starts with the check of the gate, with the same "stop". Leave this step out only when the opening result stands under the step of the gate and no file of the unit before the gate changed after the checked commit. A failed result is also a Question for Reviewer. The answer decides on the repair; only the check opens the gate. §3 defines the gate and its "stop".
- **Task files:** `NN.<what-the-task-delivers>.md` — a two-digit number, a dot, then kebab-case words that say what the task delivers, e.g. `01.hub-cp-extract-takes-page-ranges.md`.
- **Index:** with more than one task, `00.plan.md` holds the plan header and the list of tasks. With one task, the task file is the index: `01.<name>.md` holds the header, then the task as `## Task 1: …` without the "Part of the plan" line.
- **Backlog:** follow-up work that this plan defers, but that is worth doing or at least investigating later, goes into `BACKLOG.md` in the folder above the session folder (create it when missing) under `## From <plan title> (<Y-m-d>)`, one `###` item each: what, why it waits, and what would start it. The items live only there; the plan links to the section. An idea the plan rejects for good belongs in the reason of the decision that rejects it.

## 3. Write the plan

Before you draw task boundaries, map the files the plan creates or changes and what each one is responsible for. Each file has one responsibility; files that change together live together; split by responsibility, not by layer. In existing code, follow its patterns, and split a file only when the plan's change would make it unwieldy.

Write as few tasks as the work allows: each task costs its own implementer, review and hand-off. A task ends where a fresh reviewer could reject it while approving its neighbour — usually at a merge request, a repository, or a deliverable that ships alone. Work smaller than that merges into the task whose deliverable needs it: setup, configuration, scaffolding, documentation and every small change. One task for the whole plan is a valid result, and often the right one.

Inside a task, each step is one action with a checkable result. Decide the kind of each step on its own. A **code step** changes a file that the project compiles, runs or tests; a Markdown or config file is not code, even when it quotes a regex.

- **Code steps are test-first:** write the failing tests, run them and watch them fail, implement, run them and watch them pass, commit.
- **Any other step**, except a commit step, gets its exact content, and a check that can be run, with the result that means it passed. When the project has a checker for the file, such as a linter or a consistency script, change the checker first and watch it fail.

A task with both kinds follows both rules.

**When the source document sets a gate between two units, the gate is a step.** The last task before the gate ends with the check, the result that opens the gate, an instruction to write the result and the checked commit under the step, and "stop" for any other result.

### Plan header

The index starts with:

```markdown
# [Feature Name] — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> [Only with more than one task file:] `task-brief` and `task-start` get the file of the task. Every other script of these skills gets this index, so that all tasks share one ledger.

**Goal:** [When the plan leaves a unit of the source document out, start with the scope, such as "Unit 1 only, at the user's request." One sentence. When the source document gives a concrete case: what happens today, and what happens after.]

**Architecture:** [2–3 sentences, or one line per task]

**Tech Stack:** [Key technologies, the test framework, the linter]

**Spec:** [Relative link to the source document.] Read it first.

## Global Constraints

[The source document's project-wide requirements — version floors, dependency limits, naming and copy rules, platform requirements — and the commit that each repository's line numbers refer to. One line each, exact values copied from the source document.]

## Plan Decisions

[What the source document leaves open and more than one task relies on: one line each, with its reason. A decision that only one task uses lives in that task.]

## Review Focus

[The five input classes or failure modes the source document implies but no task's tests exercise that are most likely to bite a person using this software — one line each, naming the input and the behavior a reasonable person expects, most likely first. The source document's silence on an input is not permission for that input to break the program. For each line, add the test that pins it, or a check when no code step owns it, to the task that owns the code or the text, and name that task here.]

## Tasks

1. [`01.<name>.md`](01.<name>.md) (unit 1): what it delivers, in one line.

## After this plan

[Link to the plan's section in `BACKLOG.md`.]
```

Keep the index short: the header and a map of the tasks, with each task's detail in its own file. Name the unit of a task only when the source document has more than one.

### Task file

````markdown
# Task N: [What it delivers]

> Part of [the plan](00.plan.md). Its Global Constraints, Plan Decisions and Review Focus apply here.

**Files:**
- Create: `exact/path/to/file.go`
- Modify: `exact/path/to/existing.go:123-145` (`symbol`)
- Test: `exact/path/to/file_test.go`

**Interfaces:**
- Consumes: [what this task uses from earlier tasks — exact signatures]
- Produces: [what later tasks rely on — exact names, parameter and return types. An implementer sees only their own task; this block is how they learn what the neighbouring tasks use.]

- [ ] **Step 1: Write the failing tests in `exact/path/to/file_test.go`**

  [The behaviors the tests prove, one line each, with the source document's exact values.]

- [ ] **Step 2: Run them and watch them fail**

  Run: `go test ./internal/x -run TestY`
  Expected: FAIL, [the failure that shows the test reaches the missing behavior]

- [ ] **Step 3: Implement `Y(in In) (Out, error)` in `exact/path/to/file.go`**

- [ ] **Step 4: Run them and watch them pass**

  Run: `go test ./internal/x -run TestY`
  Expected: PASS

- [ ] **Step 5: Commit**
````

### What a step contains

A step is done when the implementer can write exactly one reasonable thing from it: **unambiguous**, not complete.

- **A test step:** the test file and the behaviors its tests prove, with the source document's exact values. §5 turns them into test names with given → expect.
- **A code step:** the exact signature, the file it lives in, and the values the source document pins. The body is the implementer's; §5 adds the decisions the signature and tests leave open, and the critical code.
- **A signature:** write an effectful dependency (time, network, files, a database, randomness, environment, a process) into a new signature from the start. When existing code calls the signature, either keep every existing call working (a default parameter, functional options, an unexported variant), or list each caller and test that the task updates. When the source document fixes the signature, keep it as it is. When neither the signature nor the constructor of its type takes such a dependency, add a Question for Reviewer. Until its ruling, the plan tests only what the fixed signature lets a test reach.
- **Any other step**, except a commit step: the exact value, wording or ordering that the implementer would otherwise guess, with its reason, and the check.
- **A verification step:** the command, and the output that means it passed. A check that needs a helper program gets a step that describes the program in one sentence: what it calls, how often, and what it prints. The plan does not paste the program.
- **A reference to another task:** that task's Interfaces block.

More than that is a **transcript** of the code; less is a **placeholder**.

## 4. Check the structure

Run this checklist on your own plan with the source document open, and fix what you find in place.

1. **Spec coverage:** each requirement in the source document maps to a task. Add a task for a gap. When the Goal line limits the plan to some units, check the requirements of those units and the constraints that all units share.
2. **Placeholders:** scan for lines that decide nothing — "TBD", "handle edge cases", "add appropriate validation", "write tests for the above", a type no task defines — and replace each with the decision it stands for.
3. **Transcripts:** a plan several times longer than its source document holds code. Replace bodies with signatures, test names and assertions.
4. **Type consistency:** names, signatures and fields match across tasks. `clearLayers()` in Task 3 and `clearFullLayers()` in Task 7 is a bug.
5. **Review Focus:** each line of the index's Review Focus has its test or its check in the task it names.
6. **Task count:** a task too small for a reviewer to judge on its own merges into the task it serves. When you merge, renumber the files and update the index.
7. **Backlog:** every follow-up the plan defers, and every "later" in it, has its item in the plan's section of `BACKLOG.md`, in the form of the items already there.

The check is done when every item holds for every task that is not marked `done`. A correction that you make later, in §5 or after a review, runs the items that it touches again.

## 5. Enrich

When the checklist holds, read [`references/enrich.md`](references/enrich.md) and apply it to every task that is not marked `done`. Detail goes only into a structure that passed §4. When the enrichment shows that a name, a signature, a task boundary or the order of your own plan is wrong, correct it in place.

## 6. Closing step

Report, in a few lines:

- the plan folder, and each plan file with "written", "changed" or "unchanged". On the return from a review loop, each file is "changed" or "unchanged" since that loop began;
- the tasks, one line each;
- what the checklist changed. Leave this out on the return from a review loop;
- the open Questions for Reviewer: those without a **Ruling:** under them;
- the next step that you recommend, with its reason, and the execution skill that *implement* would start, with one reason from the plan.

Recommend *review* when one of these holds:

- a Question for Reviewer is open;
- the plan has more than one task: plans break at the interfaces between tasks;
- the agent that wrote the plan also wrote the source document: nobody has read either one fresh.

Otherwise recommend *implement*. When the user returns from a review loop, first read [`references/after-review-loop.md`](references/after-review-loop.md): it says which of these conditions still count.

Then end your turn with this report and, below it, the question which step comes next, with numbered options: *review*, *implement* and *stop here*. Put the recommended one first and mark it. AskUserQuestion does not fit here: of a longer text before the call, the user may see only a short summary. The pick is the confirmation, so start it yourself, also when you recommended another one.

**Review the plan.** Read `review-loop/SKILL.md`, in the `review-loop` directory beside this skill's own: the Skill tool cannot load it, because only a user can invoke it. Run its one step on the index, without options. You are the author of that loop. Open questions may stay open for the reviewers.

- When the loop starts, end your turn with this sentence: "When the loop has ended, type `next`. I then run the closing step of <absolute path of this SKILL.md> on <absolute path of the index>."
- When the start refuses, print its message unchanged, then the command to type in Claude Code inside tmux: `/review-loop <path of the index>`. When the message holds a `tmux new-session` command, that command opens this conversation again. So add: "When the loop has ended, type `next` in this conversation, which the `tmux` command opens again. I then run the closing step of <absolute path of this SKILL.md> on <absolute path of the index>."

**Implement.** Ask the user each open Question for Reviewer first. When the user must read more than the question itself, end your turn with that text and the question below it, with numbered options. Apply each answer to every step, interface and check that it touches, and add **Ruling:** with its reason under the question. Then load the execution skill with the Skill tool: the one you named, or the other one when the user asks for it. Give it the index, the sentence about its scripts when the header has one, and the first task that is not marked `done`. Without these skills, work through the task files in order from that task, and run each check.

These are the two execution skills, and the plans that each one fits:

- `superpowers:subagent-driven-development`: a fresh implementer and a fresh reviewer for each task. Fits tasks that depend on each other's interfaces, or a costly mistake.
- `superpowers:executing-plans`: you implement every task, then one review of the whole branch. Fits one or two tightly scoped tasks.

**Stop here.** Print `/review-loop <path of the index>` (in Claude Code inside tmux), and a prompt for a new session: `Implement the plan <absolute path of the index> with <execution skill>.` When a question is open, the prompt starts with this sentence: `First ask me each Question for Reviewer in <absolute path of the index> that has no Ruling, apply my answer to every step, interface and check that it touches, and add **Ruling:** with its reason under the question.`

## No empty sections

Include only sections with content: a heading, list or block that would hold nothing is left out. A plan without deferred work has no "After this plan" section and adds nothing to the backlog.
