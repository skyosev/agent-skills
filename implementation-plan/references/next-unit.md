# Add the next unit to a plan

Read this when you plan the next unit of a source document that already has a plan. Its tasks go into that plan, because a topic has one folder.

1. **Update the header.** The title and the Goal line cover the new unit, and each Global Constraint, Plan Decision and line of Review Focus that holds only for the earlier unit says so. Then add those of the new unit, with up to five lines of Review Focus. "After this plan" also names the new backlog items. In a backlog that is not tidied, the section in `BACKLOG.md` and the link to it follow the title.
2. **Mark the finished tasks.** In the task list, mark each task that you find implemented as `done`, with its commits, and leave its steps as they are. Add to the header: "Tasks marked `done` are finished: start at the first task without the mark."
3. **Give a plan that had one task its `00.plan.md`.** The header and `## Questions for Reviewer` move there, and the task file then starts with `# Task 1: …` and the "Part of the plan" line.
4. **Write the new tasks.** Each one names the commit that its own line numbers refer to.
5. **When a gate stands before the new unit,** the first new task starts with the check of the gate, with the same "stop". §3 of the skill defines the gate and its "stop". Leave this step out only when the opening result stands under the step of the gate and no file of the unit before the gate changed after the checked commit. A failed result is also a Question for Reviewer. The answer decides on the repair; only the check opens the gate.
