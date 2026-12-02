---
name: grill-plan
description: Grilling session that challenges your requirements against what already exists (usually the codebase) and produces a problem description for review. Reports omit empty sections — no placeholder headings, empty tables, or negative statements like "no issues found".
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

- Use AskUserQuestion tool to ask the smallest set of questions that materially affects behavior, scope boundaries, acceptance criteria, or feasibility
- Prefer multiple choice questions when possible, but open-ended is fine too
- Present options conversationally with your recommendation and rationale
- When domain relationships are being discussed, stress-test them with specific scenarios. Invent scenarios that probe edge cases and force the user to be precise about the boundaries between concepts.

### 5b Show the result

- Before you write the artefact, make the proposed result visible where appropriate: a throwaway probe (worktree patch, flag toggle, mock; for non-code work a sample such as one ad or one budget table) that shows each main variant side by side, today vs proposed.
- Do it whenever the probe is cheap relative to the implementation. If it would be a considerable part of the implementation, say so and skip it.
- Store the images or samples beside the artefact and reference them from it.

### 6 Synthesize artifact

Produce `brainstorm.md` in the session folder (see Artifact folder) — containing the result of the brainstorming session.
This document serves as the **input** for a future precise requirements or implementation plan.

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

### Expected Behavior

Describe behavior as observable outcomes.

- Primary flow:
- Alternate flows:
- Error/invalid states:

### Scope

...

#### Includes

- ...

### Open Questions

- Q1: ...
- Q2: ...
```

**IMPORTANT** ensure that the artifact you produced is present in the correct directory. No need to display it in the
output.
