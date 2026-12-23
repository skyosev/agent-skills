# The closing step of a plan

Read this before you send the report of §6 of `SKILL.md`. When the user returns from a review loop, first read [`after-review-loop.md`](../../review-loop/references/after-review-loop.md): it says how the loop ended, what you answer first, and what then decides the recommendation.

Add one entry to the report: the next step that you recommend, with its reason, and the execution skill that *implement* would start, with one reason from the plan.

Recommend *review* when one of these holds:

- a Question for Reviewer is open;
- the plan has more than one task: plans break at the interfaces between tasks;
- the agent that wrote the plan also wrote the source document: nobody has read either one fresh.

Otherwise recommend *implement*.

On the return from a loop, first ask the user each open Question for Reviewer that needs their decision, in the way that *Implement* below asks it. The reviewers gave their views on it already, so another loop would not close it. A question that stays open then is the one condition of this list that still gives *review*.

Then end your turn with this report and, below it, the question which step comes next, with numbered options: *review*, *implement* and *stop here*. Put the recommended one first and mark it. AskUserQuestion does not fit here: of a longer text before the call, the user may see only a short summary. The pick is the confirmation, so start it yourself, also when you recommended another one.

**Review the plan.** Read [`start-review-loop.md`](../../review-loop/references/start-review-loop.md) and follow it on the index. Open questions may stay open for the reviewers.

**Implement.** Ask the user each open Question for Reviewer first. When the user must read more than the question itself, end your turn with that text and the question below it, with numbered options. Apply each answer to every step, interface and check that it touches, and add **Ruling:** with its reason under the question. Then load the execution skill with the Skill tool: the one you named, or the other one when the user asks for it. Give it the index, the sentence about its scripts when the header has one, and the first task that is not marked `done`. Without these skills, work through the task files in order from that task, and run each check.

These are the two execution skills, and the plans that each one fits:

- `superpowers:subagent-driven-development`: a fresh implementer and a fresh reviewer for each task. Fits tasks that depend on each other's interfaces, or a costly mistake.
- `superpowers:executing-plans`: you implement every task, then one review of the whole branch. Fits one or two tightly scoped tasks.

**Stop here.** Print `/review-loop <path of the index>` (in Claude Code inside tmux), and a prompt for a new session: `Implement the plan <absolute path of the index> with <execution skill>.` When a question is open, the prompt starts with this sentence: `First ask me each Question for Reviewer in <absolute path of the index> that has no Ruling, apply my answer to every step, interface and check that it touches, and add **Ruling:** with its reason under the question.`
