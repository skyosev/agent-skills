---
name: implementation-plan
description: Turn a source document (a brainstorm.md, a spec.md, an issue.md or a backlog item) into a plan of as few task files as the work allows, in its session folder, with seams, test outlines and critical code; then have it reviewed or implemented.
argument-hint: "<source document> [instructions]"
disable-model-invocation: true
---

# Implementation Plan

Arguments: `$ARGUMENTS`. The request names the source document and may add instructions; an instruction in the request outranks this skill. When it names no source document, ask for one and suggest the newest `spec.md` or `brainstorm.md` in a session folder (the Artifact folder section of `brainstorm/SKILL.md`, beside this skill's directory, says where those folders are).

The **source document** is what you plan from: a `brainstorm.md`, a `spec.md`, an `issue.md` or an item of a tidied backlog, `backlog/{area}/{slug}.md`.

**A file of a breakdown is no source document.** When the request names a file in a folder `tasks/` that holds a `00.plan.md`, stop and write no file. The file is a task of `task-breakdown` or its index, and the build of that breakdown never reads a plan for one task. Say so, and name what the user can do: have the task split with `/task-breakdown <path of tasks/00.plan.md> split Task <N>` (in Codex: `$task-breakdown …`), or build it as it is, by the block at the top of that index.

Write the plan for an engineer who has seen neither this codebase nor the source document. They write idiomatic code in the project's language once they know the exact interface and the exact test, and they make a reasonable choice wherever the plan leaves one open. What they cannot know is what you decided: which files, which names and signatures, which values from the source document, which tests prove each task. The plan records those decisions. DRY. YAGNI. TDD.

## 1. Read

- The source document in full, and the documents it links that bear on the work (a handoff, an earlier plan).
- The code the source document touches, in every repository it touches: the types and signatures, the tests and their conventions, the lint limits, the test command.
- The current commit of each repository. Line numbers in the plan refer to it.

Reading is done when you can name, for each requirement of the source document, the file and symbol it changes.

### Which units the plan covers

One plan covers every unit of the source document, in the order of its `Units`. When the request asks for some units only, plan those, and say so in the Goal line.

When a source document without `Units` covers independent subsystems that each ship value alone, suggest one plan per subsystem before you write anything. When the request says to ask nothing, write one plan and put the suggestion in `## Questions for Reviewer` (§3).

## 2. Where the plan goes

A request to run this skill is a request for the files of this section. It is also the go-ahead to write them. Only when you suggest more than one plan to the user (§1), wait for the answer first. A note of Claude Code can name another file for a requested plan, such as `plan-for-review.md`. That file is for a short outline in the chat. It does not take the place of these files, so do not write it.

- **Folder:** the session folder that holds the source document, when it is a document in one, such as a `spec.md`, a `brainstorm.md` or an `issue.md`. A backlog item moves into its session folder before you write anything else, by the rule for such an item in the Artifact folder section of `brainstorm/SKILL.md`. Write a link to it only after the move. For any other source document, a new session folder, placed by the Artifact folder section of `brainstorm/SKILL.md` and named `<Y-m-d>-<name>`: today's date, then kebab-case words that say what the plan delivers (a ticket id first, when the source document has one). Plan files already in the folder are the earlier version of this plan: revise them in place.
- **The next unit of a source document that already has a plan:** its tasks go into that plan. Read [`references/next-unit.md`](references/next-unit.md) before you write them.
- **Task files:** `NN.<what-the-task-delivers>.md` — a two-digit number, a dot, then kebab-case words that say what the task delivers, e.g. `01.hub-cp-extract-takes-page-ranges.md`.
- **Index:** with more than one task, `00.plan.md` holds the plan header and the list of tasks. With one task, the task file is the index: `01.<name>.md` holds the header, then the task as `## Task 1: …` without the "Part of the plan" line, and `## Questions for Reviewer` last.
- **Backlog:** follow-up work that this plan defers, but that is worth doing or at least investigating later, becomes an item of the backlog in the folder above the session folder. Read `tidy-backlog/references/add-an-item.md`, beside this skill's directory, and follow it. In a backlog that is not tidied, the items of this plan stand under `## From <plan title> (<Y-m-d>)`, one `###` item each: what, why it waits, and what would start it. The items live only in the backlog; the plan names them under "After this plan". An idea the plan rejects for good belongs in the reason of the decision that rejects it.

## 3. Write the plan

Before you draw task boundaries, map the files the plan creates or changes and what each one is responsible for. Each file has one responsibility; files that change together live together; split by responsibility, not by layer. In existing code, follow its patterns, and split a file only when the plan's change would make it unwieldy.

Write as few tasks as the work allows: each task costs its own implementer, review and hand-off. A task ends where a fresh reviewer could reject it while approving its neighbour — usually at a merge request, a repository, or a deliverable that ships alone. Work smaller than that merges into the task whose deliverable needs it: setup, configuration, scaffolding, documentation and every small change. One task for the whole plan is a valid result, and often the right one.

Inside a task, each step is one action with a checkable result. Decide the kind of each step on its own. A **code step** changes a file that the project compiles, runs or tests; a Markdown or config file is not code, even when it quotes a regex.

- **Code steps are test-first:** write the failing tests, run them and watch them fail, implement, run them and watch them pass, commit.
- **Any other step**, except a commit step, gets its exact content and a check. When the project has a checker for the file, such as a linter or a consistency script, change the checker first and watch it fail.

A task with both kinds follows both rules.

**When the source document sets a gate between two units, the gate is a step.** The last task before the gate ends with the check, the result that opens the gate, an instruction to write the result and the checked commit under the step, and "stop" for any other result.

### Plan header

The index holds:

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

[The slug of each backlog item of this plan, without a link. In a backlog that is not tidied: a link to the plan's section in `BACKLOG.md`.]

## Questions for Reviewer

[Names of the source document or of existing code that you think are wrong, contradictions between the source document and the existing code, and gaps you couldn't settle. Each item names its task.]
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

In the index and in every task file, include only sections with content: a heading, list or block that would hold nothing is left out. A plan without deferred work has no "After this plan" section and adds nothing to the backlog.

### What a step contains

A step is done when the implementer can write exactly one reasonable thing from it: **unambiguous**, not complete.

- **A test step:** the test file and the behaviors its tests prove, with the source document's exact values. §5 turns them into test names with given → expect.
- **A code step:** the exact signature, the file it lives in, and the values the source document pins. The body is the implementer's; §5 adds the decisions the signature and tests leave open, and the critical code.
- **A signature:** write an effectful dependency into a new signature from the start. A dependency is **effectful** when it touches time, network, files, a database, randomness, environment or a process, directly or through another module that does. When existing code calls the signature, either keep every existing call working (a default parameter, functional options, an unexported variant), or list each caller and test that the task updates. When the source document fixes the signature, keep it as it is. When neither the signature nor the constructor of its type takes such a dependency, add a Question for Reviewer. Until its ruling, the plan tests only what the fixed signature lets a test reach.
- **Any other step**, except a commit step: the exact value, wording or ordering that the implementer would otherwise guess, with its reason, and a check that can be run, with the result that means it passed. A line that only restates the step adds nothing.
- **A verification step:** the command, and the output that means it passed.
- **A reference to another task:** that task's Interfaces block.

More than that is a **transcript** of the code; less is a **placeholder**.

## 4. Check the structure

Run this checklist on your own plan with the source document open, and fix what you find in place.

1. **Spec coverage:** each requirement in the source document maps to a task. Add a task for a gap. When the Goal line limits the plan to some units, check the requirements of those units and the constraints that all units share.
2. **Placeholders:** scan for lines that decide nothing — "TBD", "handle edge cases", "add appropriate validation", "write tests for the above", a type no task defines — and replace each with the decision it stands for.
3. **Type consistency:** names, signatures and fields match across tasks. `clearLayers()` in Task 3 and `clearFullLayers()` in Task 7 is a bug.
4. **Task count:** a task too small for a reviewer to judge on its own merges into the task it serves. When you merge, renumber the files and update the index.
5. **Backlog:** every follow-up the plan defers, and every "later" in it, has its item in the backlog, in the form that §2 sets, and "After this plan" names it.

The check is done when every item holds for every task that is not marked `done`. A correction that you make later, in §5 or after a review, runs the items that it touches again, here and in the self-check of §5.

## 5. Enrich

When the checklist holds, read [`references/enrich.md`](references/enrich.md) and apply it to every task that is not marked `done`. Detail goes only into a structure that passed §4. When the enrichment shows that a name, a signature, a task boundary or the order of your own plan is wrong, correct it in place. Enrichment is done when every line of the self-check at the end of that file holds for each of these tasks.

## 6. Closing step

Report, in a few lines:

- the plan folder, and each plan file with "written", "changed" or "unchanged". On the return from a review loop, each file is "changed" or "unchanged" since that loop began;
- the tasks, one line each;
- the open Questions for Reviewer: those without a **Ruling:** under them.

Unless the request asks for this report instead of the closing step, read [`references/closing-step.md`](references/closing-step.md) before you end your turn. It says which next step you recommend, what the user can pick, and how you start the pick.
