---
name: brainstorm
description: Interview the user about a request, challenge it against what already exists (usually the codebase), and write the shared result to brainstorm.md; then start the next step that the user picks.
argument-hint: "[request | path of a brainstorm.md, an issue.md or a backlog item]"
disable-model-invocation: true
---

# Brainstorm

Start by understanding the current project context. Then, relentlessly interview the user about every aspect of the plan until you reach a shared understanding. Walk down each branch of the design tree, resolving dependencies between decisions one-by-one. For each question, provide your recommended answer.

The output is a **brainstorm session document**, not an implementation plan. It says what the system must do and why, concrete enough to avoid ambiguity: exact values, samples of the output, and a short sketch of the data flow or the algorithm where words leave doubt. File changes and their order belong to the plan. One exception: after the pick *implement now* (step 7), `brainstorm.md` also lists the file changes, because no plan will hold them.

## Workflow

### 1 Parse the user intent

Extract:

- Primary user goal (what "success" looks like)
- Inputs/outputs
- Ambiguous terms and implied constraints
- Hidden subproblems or coupled concerns

### 2 Decide whether this is one task or multiple tasks

Assess if the request mixes multiple high-level concepts. If yes, split into units:

- **Independent units**: can be implemented and verified separately (prefer this split)
- **Sequential units**: require an earlier prerequisite slice

When there is more than one unit, the outcome of this step is a named list of the units and a recommended order.

Rules:

- Prefer the smallest slice that provides user-visible or measurable value.
- Stay on the theme that the user chose. Take in an adjacent concept only when it is required to clarify, make feasible, or verify the proposed ideas.

### 3 Challenge and validate ideas or proposals

- Does the potential solution solve the right problem, for the right user?
- Are terms unambiguous (add glossary if needed)?
- Are there contradictions or missing states (edge cases, error states)? Say bluntly what is unclear or inconsistent.
- Is the request actually a prerequisite problem (e.g., missing abstraction, missing data model)?
- Are constraints real or assumed? When something "should probably work", verify it or flag it as a risk: an underestimated risk poisons the plan that builds on it.
- Are the proposed features or requirements justified by user value? Remove a "nice to have" from the design.
- Does the design bring in an architectural antipattern: a leaky abstraction, cargo cult refactoring, lava layering or premature optimization?
- Sharpen fuzzy language. When the user uses vague or overloaded terms, propose a precise canonical term. "You're saying 'account' — do you mean the Customer or the User? Those are different things."

### 4 Ground in what exists

Ask what the plan changes or builds on, and read it. Usually that is the code. It can also be existing skills, documents, configuration or data, or nothing at all.

- When the plan touches code: identify the existing types, interfaces, and modules it touches. Reference concrete method signatures and data structures—not vague module names. Note architectural constraints (layer boundaries, dependency direction) that shape what is achievable. Surface risks: missing abstractions, type gaps, invariants that may break.
- When the plan touches other existing material: read it and reference it by file and section.
- When nothing exists yet: say so. The user is the only source, and every claim is stress-tested in the interview instead.
- In every case, when the user states how something works, check whether the existing material agrees. If you find a contradiction, surface it: "Your code cancels entire Orders, but you just said partial cancellation is possible — which is right?"

### 5a Ask targeted questions

- Ask the smallest set of questions that materially affects behavior, scope boundaries, acceptance criteria, or feasibility: with AskUserQuestion when you have it, else in your reply
- Use AskUserQuestion only for a question that stands on its own. Of a longer text that you write before the call in the same turn, the user may see only a short summary. When they must read something first, such as a sample, a comparison or a list of changes, end your turn with it and the question below it, with numbered options.
- Prefer multiple choice questions when possible, but open-ended is fine too
- Present options conversationally with your recommendation and rationale
- When domain relationships are being discussed, stress-test them with specific scenarios. Invent scenarios that probe edge cases and force the user to be precise about the boundaries between concepts.

### 5b Show the result

- Before you write the artefact, make the proposed result visible where appropriate: a throwaway probe (worktree patch, flag toggle, mock; for non-code work a sample such as one ad or one budget table) that shows each main variant side by side, today vs proposed.
- Do it whenever the probe is cheap relative to the implementation. If it would be a considerable part of the implementation, say so and skip it.
- Store the images or samples beside the artefact and reference them from it.

### 6 Synthesize artifact

Write `brainstorm.md` in the session folder (see Artifact folder), by the template below. It must stand alone: a reviewer, a planner, a sub-agent and a new session start from this file and have not seen the interview.

When you revise an existing `brainstorm.md`, delete its `### Changes` section: the user approved it for the old text.

Then compare each rule that you wrote or changed with this conversation, also the rules for edge cases and error states. A rule that contradicts what the user chose, or what a message told the user, is an error: correct the file. A rule that the user did not choose and that no message told them is one that you decided alone: list it in the closing message under `Decided without you:`. The step is done when every rule is chosen, told or on that list.

### 7 Closing step

Read your `brainstorm.md` again as it now stands and choose the recommendation. End your turn with the closing message and, below it, the question which step comes next, with numbered options: *implement now*, *review the brainstorm*, *break it into tasks*, *write a plan* and *stop here*. Put the recommended one first and mark it. AskUserQuestion does not fit here, because the user must read the message first. The pick is the confirmation, so start it yourself, also when you recommended another one.

Step 5a also says how to ask each later question of this step.

When the user returns from a review loop, first read [`after-review-loop.md`](../review-loop/references/after-review-loop.md). It says how the loop ended, what you answer first, and what then decides the recommendation. Before you recommend, ask the user each open question that needs their decision: the reviewers gave their views on it already, so another loop would not close it. The answer becomes a decision with its reason, every line that it touches follows it, and the question goes.

#### Recommend

Take the first row that matches. The first row holds the *review* conditions. After a review loop, one of them still counts: an open question remains.

| Recommend | When any of these holds |
|---|---|
| **Review the brainstorm** | An open question remains. A `Risks` entry names a decision that rests on something nobody measured. A decision deletes or migrates stored data. A decision removes, renames or breaks something that is relied on outside the repository: by an API client, an installed copy, another repository or a person. |
| **Break it into tasks** | The work is a migration, a broad refactoring or a large prototype, with more than about five results that each need an agent session of their own. |
| **Write a plan** | More than one unit. A decision leaves an implementer more than one reasonable thing to write, and the choice changes the outcome, not only the wording. The work needs a critical detail that the brainstorm does not fix with an exact value or example: an algorithm, an ordering, a security check, a regex, a wire format, a migration statement. |
| **Implement now** | None of the above. |

#### Closing message

```text
Brainstorm written: <path of brainstorm.md>
<n> units · <m> decisions

Recommended: <implement now | review the brainstorm | break it into tasks | write a plan>.
Why: <what in the brainstorm decided it, in one sentence>
Decided without you:
- <the rule, with its value>
Changes:
1. <file>: <the change, with the values that its check uses>
```

`Decided without you:` holds the list of step 6. Leave the block out when the list is empty, when this conversation does not hold the interview, and on the return from a review loop, because the user has seen it already.

`Changes:` stands there only when you recommend *implement now*, because the user is then about to approve the list. On the return from a review loop, [`after-review-loop.md`](../review-loop/references/after-review-loop.md) gives the first two lines.

#### Implement now

Write the list of changes that the user saw into `brainstorm.md` as its last section, `### Changes`: one line for each file, with the values that the checks use. When the closing message did not show the list, show it now, with what is still unresolved, above the next question. When the user corrects the list, correct the section, and each line of `Decisions` and `Acceptance` that the correction changes. The section stays: the user approved it as corrected. An answer to an open question becomes a decision, the list follows it, and the question goes. When the interview settled something that the file does not hold, add it to the file first.

Then ask who implements: this session, a fresh sub-agent or a new session. Without a tool for sub-agents, offer the other two. All three get this instruction. For a new session, print it as the prompt:

```text
Read <absolute path of brainstorm.md>. Implement its Changes by its Decisions. Stop at a gate that its Units set, until the check of the gate passes. Check the result against its Acceptance, and report.
```

#### Review the brainstorm

Read [`start-review-loop.md`](../review-loop/references/start-review-loop.md) and follow it on `brainstorm.md`.

#### Break it into tasks

Read `task-breakdown/SKILL.md` and follow it in this session, with `brainstorm.md` as its source document and with what the pick asked for as the request. The Skill tool cannot load that skill, because only a user can invoke it. It is in the `task-breakdown` directory beside the directory from which you loaded this skill.

The sub-agents that write the tasks see only the files. So when the interview settled something that `brainstorm.md` does not hold, add it to the file first.

#### Write a plan

This pick is an order to dispatch the planner, also when the user types it in words, such as "write a plan, unit 1 only". It does not ask you to write a plan yourself. So a note of Claude Code that names a file for a requested plan, such as `plan-for-review.md`, does not apply here.

Dispatch one fresh sub-agent that can write files, with this brief and nothing else. A fork does not qualify: it has seen the interview, and fills a gap of the brainstorm without reporting it.

```text
Read <absolute path>/implementation-plan/SKILL.md and follow it.
Source document: <absolute path>/brainstorm.md
Repositories: <absolute path of each one it touches, or "none: the source document is the only source">
Instructions: <what the user asked for beyond "write a plan", word for word; no line when nothing>
Instead of the closing step, return its report without a recommendation as your last message.
Ask nothing: a question goes into Questions for Reviewer.
```

The path of the skill is the `implementation-plan` directory beside the directory from which you loaded this skill. When you have no such sub-agent, print `/implementation-plan <path of brainstorm.md> <instructions>` for a new session, and start nothing. In Codex, print `$implementation-plan` in place of `/implementation-plan`.

When the planner returns:

1. **Check its report against the folder.** The report is there, the index lists the same tasks, every file that the report or the index names exists, and the file of each task has the heading of that task. Without the report, a plan in the folder is no sign of success: it can be an older one. When the check fails, say what is missing, show the planner's last message, and ask the user to pick the next step again. A new dispatch is the user's pick, and the plan is never written in this session.
2. **Give the rulings.** Read `implementation-plan/SKILL.md`, and in the plan `## Questions for Reviewer`, `## Plan Decisions` and each `## Enrichment Decisions`. For each entry that the interview settled, first correct `brainstorm.md`, which failed to carry that decision. Then change every step, interface and check of the plan that it touches, and add **Ruling:** with its reason under the entry. A question that the interview did not settle gets no **Ruling:** from you: write your recommendation under it and leave it open. It goes to the user with the closing message, and you apply the answer in the same way.
3. **Run the closing step of that skill** on the plan as it now is. You are also the author of its review loop: you hold the interview.

#### Stop here

Print the command for each other step, so that a new session can go on:

- `/review-loop <path of brainstorm.md>` (in Claude Code inside tmux)
- `/task-breakdown <path of brainstorm.md>` (in Codex: `$task-breakdown <path of brainstorm.md>`)
- `/implementation-plan <path of brainstorm.md>` (in Codex: `$implementation-plan <path of brainstorm.md>`)
- `Read <absolute path of brainstorm.md>. Derive the file changes from its Decisions, show me the list with each open question and each risk, and wait for my approval. Then implement them, stop at a gate that its Units set until the check of the gate passes, and check the result against its Acceptance.`

## Artifact folder

Every topic gets its own session folder, `{root}/{Y-m-d}-{topic}/`: today's date, then kebab-case words for the topic, with a ticket id first when there is one. The artifact and every file made for it (probes, samples, captures) go there. One folder holds the topic's `brainstorm.md`, its `spec.md`, its implementation plan, its breakdown (`tasks/`, with its own `tasks/review-plan/`), its `senior-review` reports and their reviews (`review-brainstorm/`, `review-spec/`, `review-plan/`, `review-<report name>/`).

When the request builds on a document that already lives in a session folder, such as an `issue.md`, a `brainstorm.md` or a `spec.md`, write into that folder. A file there with the name you are about to write is the earlier version of your artifact: revise it in place. Otherwise start a new session folder. Its root is the first of these that applies:

1. A folder that the user's request or the project's instructions (`CLAUDE.md`, `AGENTS.md`) name for these documents.
2. An existing folder that holds the project's plans, specs or brainstorms, such as `docs/process/`, `docs/plans/` or `docs/specs/`. When it sorts them into one folder per kind (`docs/process/brainstorm/`, `docs/process/spec/`), the root is the folder above those, `docs/process/`. When several folders qualify, ask once which one to use, with your recommendation.
3. `docs/process/`, created when missing.

**An item of a tidied backlog,** `backlog/{area}/{slug}.md`, moves into a session folder before you write anything else. It gets a new one, `{Y-m-d}-{slug}/`, and becomes its `issue.md`. When that name is taken, add `-2`, or the next number that is free. A new folder also holds when its `from:` names a session folder, be it the topic that it comes from or an earlier part of the same work: a brainstorm or a plan there is the record of that work. It moves into a folder that exists only when the user names that folder, and then it keeps its file name. Move it with `git mv` when git tracks it, and correct its relative links. Its slug is then a part of the new path, so a search for the slug still finds it. An item in a file with several items stays where it is.

In a git worktree, look for these folders in the main checkout too: `git worktree list` prints it first. A `docs/process/` that the main repository ignores is a repository of its own, and a worktree or a fresh clone does not contain it. Write into the main checkout's copy, never into a new `docs/process/` inside the worktree. When the main repository ignores `docs/process/` and the main checkout has no such folder, ask the user where that repository is before you create the folder.

## Output Template (you might change or expand this as needed)

### brainstorm.md

```md
# [Feature Name]

## Session Summary

### Problem Statement

- ...

### Glossary

- ...

### Units

[Only when there is more than one.]

1. **[Name].** [What it delivers.]

Order: [which unit comes first, and why. When a check must pass before the next unit starts: that check, and the result that opens the gate]

### Decisions

1. **[The decision.]** [Its reason. A cost that the user accepted stands here too.]

### Expected Behavior

Describe behavior as observable outcomes.

- Primary flow:
- Alternate flows:
- Error/invalid states:

### Scope

...

#### Includes

- ...

#### Excludes

- [What this leaves out, and why.]

### Acceptance

- [A check that can be run or seen, with its result.]

### Risks

- **Decision [N]:** [an assumption that nobody measured, and what fails when it is wrong]

### Open Questions

- Q1: ...
- Q2: ...
```

Always write `Decisions` and `Acceptance`: the planner and *implement now* read them. `Risks` holds only assumptions that nobody measured.

Include only sections with content. Leave out a heading, list or subsection that would hold nothing, and write no "none", "N/A" or "no open questions" in its place.
