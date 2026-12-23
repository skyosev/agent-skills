---
name: brainstorm
description: Interview the user about a request, challenge it against what already exists (usually the codebase), and write the shared result to brainstorm.md; then start the next step that the user picks. Reports omit empty sections — no placeholder headings, empty tables, or negative statements like "no issues found".
argument-hint: "[request | path of a brainstorm.md or an issue.md]"
disable-model-invocation: true
---

# Brainstorm

Start by understanding the current project context. Then, relentlessly interview the user about every aspect of the plan until you reach a shared understanding. Walk down each branch of the design tree, resolving dependencies between decisions one-by-one. For each question, provide your recommended answer.

The output is a **brainstorm session document**, not an implementation plan. However, details must be concrete enough to avoid ambiguity. 
Weak assumptions and underestimated risks are unacceptable—call them out or resolve them.

## What belongs in problem description vs. implementation plan
 
| Problem Description (this skill)                            | Implementation plan (separate step)            |
| ----------------------------------------------------------- | ---------------------------------------------- |
| _What_ the system must do and _why_                         | _How_ to build it (file changes, task order)   |
| References to existing material (types, signatures, documents) | Actual changes (code diffs, final wording)   |
| Pseudo-code or data-flow sketches clarifying behavior       | Step-by-step implementation instructions       |
| Constraints, invariants, edge cases                         | Detailed test plans with exact assertions      |
| High-level acceptance criteria                              | CI commands, deployment steps                  |

One exception: after the pick *implement now* (step 7), `brainstorm.md` also lists the file changes, because no plan will hold them.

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

Outcome of this step MUST be:

- A named list of units
- A recommended ordering

Rules:

- Prefer the smallest slice that provides user-visible or measurable value.
- Do not "boil the ocean".

### 3 Challenge and validate ideas or proposals

- Does the potential solution solve the right problem, for the right user?
- Are terms unambiguous (add glossary if needed)?
- Are there contradictions or missing states (edge cases, error states)?
- Is the request actually a prerequisite problem (e.g., missing abstraction, missing data model)?
- Are constraints real or assumed? Flag weak assumptions explicitly.
- Are the proposed features or requirements justified by user value, or are they "nice to have" features that should be deferred?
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

### 7 Closing step

Read your `brainstorm.md` again as it now stands and choose the recommendation. End your turn with the closing message and, below it, the question which step comes next, with numbered options: *implement now*, *review the brainstorm*, *write a plan* and *stop here*. Put the recommended one first and mark it. AskUserQuestion does not fit here, because the user must read the message first. The pick is the confirmation, so start it yourself, also when you recommended another one.

Step 5a also says how to ask each later question of this step.

When the user returns from a review loop, first read `references/after-review-loop.md` of `implementation-plan`, the directory beside this skill's own. It says how the loop ended, what you answer first, and what you then recommend.

#### Recommend

Take the first row that matches. The *review* conditions that `after-review-loop.md` speaks of are the first row.

| Recommend | When any of these holds |
|---|---|
| **Review the brainstorm** | An open question remains. A `Risks` entry names a decision that rests on something nobody measured. A decision deletes or migrates stored data. A decision removes, renames or breaks something that is relied on outside the repository: by an API client, an installed copy, another repository or a person. |
| **Write a plan** | More than one unit. A decision leaves an implementer more than one reasonable thing to write, and the choice changes the outcome, not only the wording. The work needs a critical detail that the brainstorm does not fix with an exact value or example: an algorithm, an ordering, a security check, a regex, a wire format, a migration statement. |
| **Implement now** | None of the above. |

#### Closing message

```text
Brainstorm written: <path of brainstorm.md>
<n> units · <m> decisions

Recommended: <implement now | review the brainstorm | write a plan>.
Why: <what in the brainstorm decided it, in one sentence>
Changes:
1. <file>: <the change, with the values that its check uses>
```

`Changes:` stands there only when you recommend *implement now*, because the user is then about to approve the list. On the return from a review loop, `after-review-loop.md` gives the first two lines.

#### Implement now

Write the list of changes that the user saw into `brainstorm.md` as its last section, `### Changes`: one line for each file, with the values that the checks use. When the closing message did not show the list, show it now, with what is still unresolved, above the next question. When the user corrects the list, correct the section, and each line of `Decisions` and `Acceptance` that the correction changes. The section stays: the user approved it as corrected. An answer to an open question becomes a decision, the list follows it, and the question goes. When the interview settled something that the file does not hold, add it to the file first.

Then ask who implements: this session, a fresh sub-agent or a new session. Without a tool for sub-agents, offer the other two. All three get this instruction. For a new session, print it as the prompt:

```text
Read <absolute path of brainstorm.md>. Implement its Changes by its Decisions. Stop at a gate that its Units set, until the check of the gate passes. Check the result against its Acceptance, and report.
```

#### Review the brainstorm

Read `review-loop/SKILL.md`, in the `review-loop` directory beside this skill's own: the Skill tool cannot load it, because only a user can invoke it. Run its one step on `brainstorm.md`, without options. You are the author of that loop.

- When the loop starts, end your turn with this sentence: "When the loop has ended, type `next`. I then run the closing step of <absolute path of this SKILL.md> on <absolute path of brainstorm.md>."
- When the start refuses, print its message unchanged, then the command to type in Claude Code inside tmux: `/review-loop <path of brainstorm.md>`. When the message holds a `tmux new-session` command, that command opens this conversation again. So add: "When the loop has ended, type `next` in this conversation, which the `tmux` command opens again. I then run the closing step of <absolute path of this SKILL.md> on <absolute path of brainstorm.md>."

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
- `/implementation-plan <path of brainstorm.md>` (in Codex: `$implementation-plan <path of brainstorm.md>`)
- `Read <absolute path of brainstorm.md>. Derive the file changes from its Decisions, show me the list with each open question and each risk, and wait for my approval. Then implement them, stop at a gate that its Units set until the check of the gate passes, and check the result against its Acceptance.`

## Principles

- **Be blunt**: explicitly state what is unclear or inconsistent.
- **Assume nothing**: if a term has multiple interpretations, define it or ask.
- **No weak assumptions**: if something "should probably work", verify it or flag it as a risk. Underestimated risks
  poison downstream plans.
- **YAGNI ruthlessly**: Remove unnecessary features from all designs. No gold plating or bike-shedding,
- **Watch for architectural antipatterns**: leaky abstractions, cargo cult refactoring, lava layering or premature optimization. 
- **Focus**: Keep the conversation and artifacts anchored to the chosen initial theme. Do not expand scope or
  switch to adjacent concepts unless they are required to clarify, make feasible, or verify the proposed ideas.
- **No empty sections.** Include only sections with content. Omit a heading, list, or subsection entirely when it
  would contain zero items — do not include empty lists, placeholder subsections, or negative statements like
  "none", "N/A", or "no open questions".

## Artifact folder

Every topic gets its own session folder, `{root}/{Y-m-d}-{topic}/`: today's date, then kebab-case words for the topic, with a ticket id first when there is one. The artifact and every file made for it (probes, samples, captures) go there. One folder holds the topic's `brainstorm.md`, its `spec.md`, its implementation plan and their reviews (`review-brainstorm/`, `review-spec/`, `review-plan/`).

When the request builds on a document that already lives in a session folder, such as an `issue.md`, a `brainstorm.md` or a `spec.md`, write into that folder. A file there with the name you are about to write is the earlier version of your artifact: revise it in place. Otherwise start a new session folder. Its root is the first of these that applies:

1. A folder that the user's request or the project's instructions (`CLAUDE.md`, `AGENTS.md`) name for these documents.
2. An existing folder that holds the project's plans, specs or brainstorms, such as `docs/process/`, `docs/plans/` or `docs/specs/`. When it sorts them into one folder per kind (`docs/process/brainstorm/`, `docs/process/spec/`), the root is the folder above those, `docs/process/`. When several folders qualify, ask once which one to use, with your recommendation.
3. `docs/process/`, created when missing.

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

**IMPORTANT** ensure that the artifact you produced is present in the correct directory. No need to display it in the
output.
