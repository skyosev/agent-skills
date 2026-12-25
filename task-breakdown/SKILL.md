---
name: task-breakdown
description: Break broad work (a migration, a broad refactoring, a large prototype) into many small tasks, from a brainstorm.md, a spec.md, an issue.md, a backlog item or a prompt. Each task holds its decisions and checks, without steps or code. Then have the tasks reviewed or built.
argument-hint: "[source document | tasks/00.plan.md | request] [instructions]"
disable-model-invocation: true
---

# Task Breakdown

Arguments: `$ARGUMENTS`. An instruction in the request outranks this skill.

A **breakdown** is an index, `tasks/00.plan.md`, and one file for each task, `tasks/NN.<name>.md`. `NN` is the number of the task with two digits, and `<name>` says in kebab-case words what the task delivers. `tasks/` stands in the **session folder**, the dated folder of the topic, `{Y-m-d}-{topic}/`. The Artifact folder section of `brainstorm/SKILL.md`, beside this skill's directory, says where that folder is.

You are the **coordinator**. You make the list of tasks, the user approves it, and fresh sub-agents write the tasks. Only you talk to the user, and only you write the index.

- A **stage** is a group of tasks whose result can be judged, released or approved by itself.
- An **operation** is a task without code: a release, an installation, a wait or an approval.

**Each decision stands once.** A decision about one task stands in that task. A rule that several tasks follow stands in `## Global Constraints` of the index. A contract, such as a class that later tasks call, stands in the task that creates it, and a task that uses it links that task. Write no map, no tickets and no spec beside the tasks.

Read [`references/write-stage.md`](references/write-stage.md) before you start. It holds the form of a task, the marks `[User]` and `[New]`, and what makes a question **critical**.

## 1. Find the start

| The request names | Do |
|---|---|
| a source document: a `brainstorm.md`, a `spec.md`, an `issue.md` or an item of a tidied backlog, `backlog/{area}/{slug}.md` | Go to §2. |
| the index `tasks/00.plan.md`, or one of its tasks | Go to §7. |
| a prompt | Hold the interview below, then go to §2. |
| nothing | Take the brainstorm of this conversation as the source document. Without one, ask what to break down, and stop. |

**An earlier version.** When the session folder of the source document already has a `tasks/`, revise it in place. The changed list needs the approval of §3.

**The interview of a prompt** is short and goes breadth first. Look into the code first. Then ask only what changes the list of tasks and does not stand in the code:

- the goal, and what is left out;
- what must stay as it is;
- the order and the conditions of releases;
- facts that only the user knows.

Ask these questions in one message, each with your recommendation, and end your turn. Ask again only when an answer opens a new question of this kind. Write no file yet, and no `brainstorm.md` at all: the request and the answers go into the index (§4).

## 2. Make the list

Read the source document in full, and the code that it touches as far as you need to name each task and what it depends on. The stage writers read the details.

**A task is what one agent session can build and check.** In doubt, split.

- A task is a slice that works by itself, and not one layer of several features.
- Tools that later tasks rely on, a deletion, and each operation get a task of their own.
- An operation has no code. Its scripts are a task before it: one task writes a migration, and a later one runs it on production. It comes after the tasks with code of its stage.
- One mechanical change across the whole code goes in three steps: add the new form beside the old one, move the callers in batches, remove the old form.
- Preparation that makes later tasks simpler comes first.
- When only the build can answer a question, that measurement is a task of its own, and the tasks after it depend on it.

**The list is complete** when each requirement has a task or is a rule in the Global Constraints, and each part of the code that the goal touches has a task or stands under "Not a part".

**The order of the index is the order of the work:** each task stands after every task that it depends on. Check this before the approval and after each change of the list. A circle of tasks has no such order, so merge its tasks or cut them in another way.

## 3. Let the user approve the list

**Write no file before the user approves the list.** So an index on the disk always stands for an approved list. End your turn with this message, and leave out a block without content:

```text
Breakdown of <topic>: <n> stages · <m> tasks

Stage 1: <name>
  1. <what the task delivers> · needs: <task numbers, an approval, a date, or nothing>
  2. <what the task delivers> (operation) · needs: 1
Stage 2: <name>
  3. …

Rules for all tasks that you have not seen:
- <rule>
Not a part:
- <what is left out, and why>

Do you approve this list? A wrong cut costs least to correct now.
```

AskUserQuestion does not fit here, because the user must read the message first. When the user approves and corrects in one message, apply the correction and go on. After a correction without an approval, show the list again. For an earlier version, show only what changes.

After the approval, only critical questions go to the user.

**With five tasks or fewer,** say in this message that `implementation-plan` fits better, because so few tasks can hold their steps and tests too. End the message with numbered options in place of the last line: *write a plan*, marked as recommended, and *write these tasks*. When the user picks the plan:

1. After a prompt, make the session folder and write an `issue.md` in it, with the request, word for word, each answer, and what your message lists under the rules and under "Not a part". `implementation-plan` needs a source document.
2. Follow *Write a plan* in `brainstorm/SKILL.md`, beside this skill's directory, with your source document in place of `brainstorm.md`. That section also says what you do when the planner returns. The rest of this skill does not apply.

## 4. Write the index and the heads

When the source document is a backlog item, first move it into its session folder, by the rule for such an item in the Artifact folder section of `brainstorm/SKILL.md`. The moved file is then the source document: the line `**Spec:**` links it, and each brief names it.

Write the index first, in the form below. Then write the head of each task that has no file: the title, the line that links the index, `Status: outline` and `Depends on:`. Never write a head over a file. A task whose text must change keeps its text, and only its status goes back to `outline`.

**The index repeats what each task needs,** after `needs:`: the numbers of the tasks, and each approval and date of `Depends on:`. A lost head can then be written again. Change both together. Compare them each time when a sub-agent returns, and when you go on from an index (§7). When they differ, the file decides which tasks it needs. An approval or a date that stands in only one of them goes into the other one too, because only the user takes it away.

**A task that is `built` or `done` never changes and is never dropped,** also when the user asks for it, because it is the record of what was built. A change to what it built is a new task.

**A task keeps its number from now on,** because tools, evidence files, commits and links name it.

- A new task gets the number after the highest one that the index names, dropped tasks included.
- When a task is split, the first part keeps the number and the file, and the second one is a new task.
- When two tasks are merged, the first one keeps its number and file, and the second one is dropped.
- When a task is dropped, delete its file, point each link to the task that takes its place, or take the link out when no task does, and write `Task <N> dropped: <reason>` under "Not a part". Nothing gets its number again.

**The files hold the state,** so that a new session can go on:

| `Status:` | What is true | Who sets it |
|---|---|---|
| `outline`, or no file yet | the index names the task | you |
| `written` | the text is complete | you |
| `ready` | the task agrees with the others and has the sketch that it needs | you |
| `built (<branch>, <commits>), open: <what>` | the code is committed, and the review of the task has passed. Still open: the final review of the stage, the merge, or a check that only a person can make | the session that builds |
| `done (<commits>)`, for an operation `done (<date>, <evidence>)` | nothing is open | the session that builds |

**Write down first, then set the status.** Before you set the next status of a task, write down what the sub-agent returned: a question, a shared rule, a change to the list, follow-up work. When this session stops between the two, the next one repeats some work, and no answer is lost.

### The form of the index

Leave out a section without content. The quoted block stays word for word.

````markdown
# <Topic> — Task Breakdown

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development for the tasks with code of **one stage** that can be built. Do the first four points before you start it, and give it the numbers of these tasks: they are the whole plan of your run. It ends with the final review and the finishing step of that skill.
>
> - **Close what is open:** for each `built` task, look in git whether its branch is merged, also by a squash, and ask the user about a check that a person makes. Then correct its `Status:`.
> - **Which stage:** the first one with a task that can be built, or with all its code built and the final review still open. A task can be built when it is `ready`, its `Depends on:` names no approval or date that is still open, and each task that it links is `built`, `done` or built before it in your run. One that is `outline` or `written` first needs `/task-breakdown` on this index. When a task with code of the stage has to wait, end before the final review and say what it waits for. When no stage qualifies, start no run.
> - **Open questions** in the `Depends on:` of this stage: ask them together. Write each answer with [User] into each task that rests on it, and take the question out of their `Depends on:` and out of this index. Correct these tasks first when the answer is not the recommendation. A task whose question the user leaves open has to wait, and so does each task that links it. When this leaves nothing to build in this stage, take the next one.
> - **Which branch:** go on with a stage on the branch in its `Status:` lines, in the worktree of that branch. Its final review covers all commits that these lines name. Start a new stage from the branch that holds every task that yours link: the base branch, or the one in their `Status:`. When no single branch holds them all, ask the user to merge first.
> - **Status:** directly after a task has passed its review, its fixes included, and before the next step, write `built (<branch>, <commits>), open: <final review, merge, or a check that a person makes>`. After the final review, take it out of these lines and add the commits of its fixes. Write `done (<commits>)` when nothing is open.
> - **An operation** (a release, an installation, a wait, an approval) is no part of your run. Do it with the user when it is `ready`, each task that it links is `done`, and its `Depends on:` names no approval, date or question that is still open. Ask an open question first. Then write `done (<date>, <evidence>)`.
> - **Scripts:** `task-brief` gets the file of the task. Every other script gets this index.
> - **Each dispatch** names the absolute paths of this index, for its Global Constraints, and of the tasks that `Depends on:` links.
> - A task says what must be true, not how to build it: the implementer plans the steps and writes the tests first. "Done when" and the behavior bind. The design sketch is a proposal: an implementer can change it with a reason. Then correct the sketch itself and the tasks that use it and are not built yet, and name the built ones to the user.

**Goal:** <what is true when all tasks are done>

**Spec:** [<file name of the source document>](../<the same file name>). Read it first.

**Not a part:** <what is left out, and why>

## Requirements

<Only after a prompt. The Spec line is then "**Spec:** the section Requirements below.">

> <the request, word for word>

- <the question in a few words>: <the answer> [User]

## Global Constraints

- <a rule that several tasks follow>
- Repository: `<absolute path>`. Line numbers refer to commit `<commit>`.

## Tasks

### Stage 1: <name>

- [`01.<name>.md`](01.<name>.md): <what it delivers> · needs: nothing
- [`02.<name>.md`](02.<name>.md) (operation): <what it does> · needs: 1, approval of release 1

## After this breakdown

<The follow-up work in the backlog, named as the Backlog rule says: a link to its section, or its items.>

## Questions for Reviewer

- **<title>** (Task 5): <the question>
  - Options: a) <option>; b) <option>
  - Evidence: <what you measured or read, with its place>
  - Recommendation: <a or b, and why>
````

## 5. Have the stages written

Start one fresh sub-agent for each stage, with this brief and nothing else. A fork does not qualify: it has seen this conversation, and fills a gap of the files without reporting it.

```text
Read <absolute path>/task-breakdown/references/write-stage.md and follow it.
Index: <absolute path>/tasks/00.plan.md
Source document: <absolute path, or "the index">
Stage: <its name>, tasks <numbers>
Repositories: <absolute path of each>
Leave the `Status:` lines as they are. When a task has text already, check it and complete it.
Ask nothing: write each task to the end on your recommendation, and return a critical question in your last message.
```

`tasks <numbers>` names only the tasks that are `outline`. A stage waits while one of its tasks depends on a task with code of another stage that is still `outline`. All other stages run at the same time. A link to an operation does not make a stage wait, because an operation has no contract.

**When a stage writer returns:**

1. Write each rule that other tasks must follow into the Global Constraints, with `[New]`, and each critical question into `## Questions for Reviewer`.
2. Put follow-up work into the backlog by the Backlog rule in §2 of `implementation-plan/SKILL.md`, beside this skill's directory. What that rule calls the session folder is the dated folder, and not `tasks/`.
3. Note its changes to the list under the task in the index, as `proposed: <change>`. Compare `needs:` of its tasks with their `Depends on:` (§4).
4. Set to `written` each task that it reports and that has its text. Start a new writer for the others: a large stage can be too much for one.

**Each time when no stage writer runs,** also after the last stage:

1. **Apply the proposed changes to the list:** a new, split, merged or dropped task, or another dependency. A change that keeps the goal and the scope needs no question. Mark its line in the index with `[New]` and the reason in a few words, and a dropped task as a line under "Not a part". The closing message names these lines. A change of the goal or the scope is a critical question: write it as one, and name it in the `Depends on:` of the task under which its `proposed:` line stands. When the user agrees, it is a change that the user asks for. When the user does not agree, take the line away. A change that the user asks for is no question: note it as `proposed:` first too, and mark it `[User]`. Take a `proposed:` line away last, when the index and the tasks hold the change. A new task, and a task whose text must change, is `outline` and is written like each other one.
2. **Ask the user, together, the open questions that you have not asked in this session,** each with its options, its evidence and its recommendation.
3. Start the writers of the next stages. When no task is `outline`, go to §6.

**An answer of the user** first goes under its question in the index, as `Answer: <answer> [User]`, before you change a task. It gets the mark `[User]` in each task that it touches, and the question goes from the `Depends on:` of that task. When no task names the question any more, it goes from the index too. "Take your recommendation" is an answer.

- An answer that follows the recommendation: you write it into the tasks.
- Any other answer: set each task that it touches to `outline`, also in a finished stage. Then the sub-agent that wrote the task corrects it, or a new one when that one is gone. The question leaves the index only after that.
- No answer: the question stays in both places, and the task rests on the recommendation. Go on.

**When a sub-agent fails,** start one new one for the tasks that are still `outline`. When that one fails too, tell the user which tasks are missing, and do not call the breakdown finished.

**Without a tool for sub-agents,** write the stages yourself, in order, by `write-stage.md`. Then do the check of §6 yourself.

## 6. Check all tasks together

When no task is `outline` any more, start one fresh sub-agent with this brief and nothing else:

```text
Index: <absolute path>/tasks/00.plan.md
Source document: <absolute path, or "the index">
Repositories: <absolute path of each>
Read the index, the source document and every task file. Change no task that is `built` or `done`, no `Status:` line, and not the index.
1. Correct in place: a name, value or rule that two tasks state differently, a dependency that a task uses and does not name, and a task that breaks or leaves out a rule of the Global Constraints. A line with [User] and the source document outrank a line with [New]. When two of the first kind disagree, change neither line, name the question in the `Depends on:` of both tasks, and return it.
2. Return each requirement that has no task and is no rule in the Global Constraints. Do not write the task.
3. Read <absolute path>/task-enrich/SKILL.md and follow it on the tasks. Keep a sketch that is there, and correct it where a contract changed.
Return the corrections, one line each, with each dependency that you added, the open questions, the requirements without a task, and the tasks that got a sketch.
```

When it returns:

1. Write each question into the index, and compare `needs:` of each task with its `Depends on:` (§4). Then check the order of the index.
2. When a requirement has no task and "Not a part" does not leave it out, add the task to the index, have it written as in §5, and run this check again.
3. Ask the user the open questions that you have not asked in this session, as in §5. After an answer that differs from the recommendation, run this check again.
4. Set each `written` task to `ready`, also one whose question the user leaves open.

When the sub-agent fails, start one new one. When that one fails too, say that the tasks are not checked, leave them `written`, and do not call the breakdown finished.

## 7. Go on from an index

The list is approved: ask for no second approval. Go on from the `Status:` lines, and leave every task alone that no step names:

1. Finish what an interruption left. Compare `needs:` with the `Depends on:` of each task that has a file (§4). Set each task to `outline` that names a question with an `Answer:` in the index, or a question that the index does not hold: its writer brings it in line, or returns the question again.
2. Apply the changes that the request asks for, by the rules of §4 and §5. The request is their approval. Then apply each `proposed:` line that is still there.
3. Write the head of each task that has no file, with what the index says after `needs:`, and with `question: "<title>"` for each question of the index that names the task.
4. Have each `outline` task written (§5).
5. When a task is `written`, run the check (§6).
6. Go to §8.

## 8. Closing step

End your turn with this message and, below it, the question which step comes next, with numbered options: *review*, *implement* and *stop here*. Put the recommended one first and mark it. Leave out a block without content. AskUserQuestion does not fit here either. The pick is the confirmation, so start it yourself, also when you recommended another one.

```text
Breakdown written: <path of tasks/00.plan.md>
<n> stages · <m> tasks · <k> with a sketch

Recommended: <review | implement>.
Why: <one sentence>
Open questions:
- <each question that is still open, with its task and the recommendation>
Changes to the list that you approved:
- <a task that is new, split, merged or dropped, with the reason>
Decided without you:
- <at most ten decisions marked [New] that the user is most likely to dispute, each with its task>
<n> more are marked [New] in the tasks.
```

Recommend *review* until a review loop has run, because the tasks depend on each other. An open question does not change the recommendation: *implement* asks it first.

**When the user returns from a review loop,** first read [`after-review-loop.md`](../review-loop/references/after-review-loop.md). It says how the loop ended, what you answer first, and when *review* comes again. Before you recommend, do the steps of §7, because an answer to a review can leave a task `written` or `outline`. None of the reasons for *review* above stays after a loop, so the recommendation is otherwise *implement*. That file also gives the first two lines of the message. In the last two blocks, name only what is new since the loop began.

**Review.** Read [`start-review-loop.md`](../review-loop/references/start-review-loop.md) and follow it on the index.

**Implement.** Ask the user each question that is still open, and apply each answer as in §5. When an answer differed from the recommendation, run the check of §6 again. Then tell the user that a run builds one stage, and print the prompt of *Stop here* for the later ones. Do what the block at the top of the index says before a run. Only then load `superpowers:subagent-driven-development` with the Skill tool, because that skill decides open points alone once it runs. Give it the index with this sentence: "Your plan is Task <numbers> of this index, and no other task. The block at its top says how you record their state." Without that skill, build these tasks in order, by the same block, and run each "Done when".

**Stop here.** Print:

- `/review-loop <path of tasks/00.plan.md>` (in Claude Code inside tmux)
- a prompt for a new session, which also starts each later stage: `Go on with the breakdown <absolute path of tasks/00.plan.md>, by the block at its top: build the next stage with superpowers:subagent-driven-development, or do the next operation with me.`
