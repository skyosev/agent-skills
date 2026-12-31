---
name: feedback-get
description: Use when the reviews of a brainstorm.md, spec.md, implementation plan, breakdown, senior-review report or hunter audit (such as a type-hunter report) you wrote are ready and you must address the feedback.
argument-hint: "[document or session folder] [request]"
---

# Feedback Get

Arguments: `$ARGUMENTS`. The first word is the document, or the session folder that holds it. When the arguments name no document, take the one you wrote or revised in this session. The rest is the request. An instruction in the request outranks this skill.

You are the document's author. Other agents reviewed it with `feedback-give`. You read their reviews critically, change the document for the points you accept, and answer each reviewer in a file of its own. A review is advice: accept a point on its evidence, and state plainly where you disagree.

## 1. Find the reviews

The reviews are in a subfolder beside the document: `review-brainstorm/` for `brainstorm.md`, `review-spec/` for `spec.md`, `review-plan/` for a plan (`00.plan.md` and its task files) and for a breakdown (`tasks/00.plan.md` and its task files, so `tasks/review-plan/`), `review-<file name without .md>/` for a report: a `senior-review` report (`{Y-m-d}-senior-review-{model}.md`) or a hunter audit (`{Y-m-d}-<hunter>-audit-{model}.md`, such as one of `type-hunter`). When the request names only the session folder, take the document whose subfolder holds a review without a response file, and ask when there are several. Each review is `round-<N>-<reviewer>.md`. Each of your answers is `round-<N>-response-<reviewer>.md`, in the same subfolder.

For a breakdown, the session folder is the dated folder above `tasks/`. It holds the other documents, it is the folder that you commit, and its name gives the topic of the commit message. Before you change a `Depends on:` or the list of tasks, read section 4 of [`task-breakdown`](../task-breakdown/SKILL.md). It says how the index repeats a dependency after `needs:`, and which number a new task gets. A task whose contract or `Depends on:` you change, or that a changed rule of the index touches, gets `Status: written`, and a missing task gets a line in the index: `/task-breakdown` then writes it, and checks all tasks together. A task that is `built` or `done` stays as it is, and the change is a new task. Only the user answers a question in `## Questions for Reviewer` of a breakdown, also with `Decision policy: recommended.`: a review can change its options, and its recommendation together with the tasks that rest on it, and the question stays.

Answer every review that has no response file yet. When none is left, say so and stop.

The subfolder's `ledger.md` logs each review and each time you answered, oldest first:

```markdown
# Review ledger: 00.plan.md
- 2026-11-27 21:03 · round 1 · codex · reviewed · round-1-codex.md
- 2026-11-27 22:10 · round 1 · author · feedback addressed · round-1-response-codex.md
```

When the ledger has no line for a review file, append that line now, dated by the file's time (`date -r <file> '+%Y-%m-%d %H:%M'`). When the ledger is missing, start it with the title `# Review ledger: <document file name>`.

When the session folder lives in a git repository nested in another one, such as a `docs/process` repository of its own, you record the round there in two commits (§4 and §5). It is nested when both of these succeed:

```sh
R=$(git -C <session folder> rev-parse --show-toplevel)
git -C "$R/.." rev-parse --show-toplevel
```

Otherwise you commit nothing.

## 2. Read

- Each review you answer, in full. From round 2 on, also that reviewer's earlier reviews and your responses to them.
- The document, and the sources each point cites: the code, the other documents in the session folder, a third party's documentation. Check every claim of a review against its source. When a claim can be measured, measure it: run the code, the tests or a probe from a temporary directory outside the repository, and delete what the run leaves in the repository.

A report is about the code at the commits that it names, also when the branch has moved since (`Surface` names them in a `senior-review` report, `Commit` and `Base` in a hunter audit): newer code can make a true finding look false. The checkout is good enough only when it is at that commit and `git status --porcelain` lists no file that you read or test. Else read with `git show <commit>:<path>`, `git grep <pattern> <commit>` and `git diff <merge base>..<head>`, and run tests in a temporary `git worktree add --detach <directory> <commit>` that you remove. When the report names no commit, read the checkout and say so in the response. A hunter's rule against a type checker or a linter binds the audit, not your answer: try a disputed Action in such a worktree.

## 3. Decide each point

Decide each point: accepted, accepted in part, or rejected. In a re-review, the points are the earlier points it marks still open or held, its new findings and its known trade-offs. A point it marks fixed or conceded needs no answer.

- Accept a point when its evidence holds and the change serves the document's goal.
- Reject a point when its evidence does not hold, or when the change is over-engineering, premature optimisation or scope creep. Keep the document focused on its goal.
- Backward compatibility is not a concern unless the document or the request states a compatibility requirement: an API may break, without a deprecation flag or a migration path.
- When reviewers recommend different changes for one problem, choose one.
- A known trade-off: accept it and record it in the document beside the decision that causes it, or show the change that removes it.
- The user decides a point that allows more than one valid decision, a borderline call, and a point you would reject a second time. Collect these and ask them together before you change the document: with AskUserQuestion when you have it, else in your reply, and wait for the answer. Give each option with its pros and cons, and your recommendation.
- When the request says `Decision policy: recommended.`, ask the user about two kinds of point only.
  - The first kind is a point that reverses a settled decision: a change that would undo a decision the document or the user already took.
  - The second kind is an action no agent can take, such as a login, a secret, or a paid or outside service.
  - For each other point the rule above hands to the user, take your recommended option and do not ask. This includes a point you would reject a second time.
  - In the response, that point's section opens with its outcome (**Accepted**, **Accepted in part** or **Rejected**), then **Decided without the user**, then the choice and its reason.
  - Without a policy clause, or with `Decision policy: ask.`, ask as the rule above says.

## 4. Change the document

In a nested repository, first commit the session folder as the reviewers saw it, when `git -C "$R" status --porcelain -- <session folder>` lists anything:

```sh
git -C "$R" add -A -- <session folder>
git -C "$R" commit -q -m "<topic>: round <N> reviews" -- <session folder>
```

`<topic>` is the session folder's name without its date. The commit after §5 then holds only your changes, which the reviewer reads with `git log -p`.

Apply each accepted point and each decision of the user. Answer each open question of the document that the reviews, your checks or the user now settle. Write each change in the document's own terms, as a decision with its reason. The document names no reviewer and no review.

A report holds findings in place of decisions, so its changes follow these rules:

- **What a review disproves goes.** Delete the finding, or the part of it. Only the response file says why: the report gets no note of it, neither beside the findings nor under `Exclusions`.
- **What rests on a deleted finding goes too:** its line under `Spec`, a count, a reference, and a heading that is left empty.
- **The remaining findings are numbered again** across the report, from 1, in the order that the report's format gives. Each "finding 3" elsewhere in the report gets the new number. The response names a moved finding by its title.
- **A defect that the report missed becomes a finding.** In a `senior-review` report: in the format of section 5 of [`senior-review`](../senior-review/SKILL.md), after the check of its section 4. In a hunter audit: in the format of `../<hunter>/references/report-format.md`, after the evidence bar of its category in `../<hunter>/SKILL.md`.
- **In a hunter audit, a finding whose evidence cannot be completed is withdrawn:** it goes, and `Scope` gets the `Limitation` line that the hunter's format defines for it, when it defines one.

## 5. Answer each reviewer

Write one response file for each review you answer: `round-<N>-response-<reviewer>.md`, with the round and the reviewer name of that review.

- The title: `# Round <N> response to <reviewer>`.
- One `##` section for each point, in the review's order, headed with the point's number and heading as the review gives them. It opens with **Accepted**, **Accepted in part** or **Rejected**, then gives your reason and what the document now says, with a link to the place.
- Prose and lists only.

Each reviewer reads only its own reviews and responses, so that no reviewer anchors on another. Write each response for its reviewer alone: it names no other reviewer and none of their points. Where a change made for another review touches this point, say what the document now does.

Then append to the end of the ledger one line for each point you decided without the user (§3), and after those one line for each round you answered. The line for a decision names no content, since every reviewer reads the ledger:

```sh
echo "- $(date '+%Y-%m-%d %H:%M') · round <N> · author · decided without the user · <reviewer> point <n> · <response file>" >> <review subfolder>/ledger.md
```

The line for a round:

```sh
echo "- $(date '+%Y-%m-%d %H:%M') · round <N> · author · feedback addressed · <response files, comma-separated>" >> <review subfolder>/ledger.md
```

In a nested repository, commit the round with the same two commands as in §4, and the message `<topic>: round <N> responses: <the main changes to the document, in a few words>`.

## 6. Report

Reply with, for each reviewer: the path of its response file, and in one or two sentences what you accepted and what you rejected. In a nested repository, add the hash and subject of each commit. Then the next step: run `feedback-give` in each reviewer's session for the next round.
