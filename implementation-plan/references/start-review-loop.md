# Start a review loop

Read this when the user picks *review* in a closing step. The artifact is the `brainstorm.md` or the plan's index that this closing step is about. The skill file is the `SKILL.md` that the closing step belongs to: `brainstorm/SKILL.md` for a `brainstorm.md`, `implementation-plan/SKILL.md` for a plan.

Read `review-loop/SKILL.md`, in the `review-loop` directory beside `implementation-plan`: the Skill tool cannot load it, because only a user can invoke it. Run its one step on the artifact, without options. You are the author of that loop.

- When the loop starts, end your turn with this sentence: "When the loop has ended, type `next`. I then run the closing step of <absolute path of the skill file> on <absolute path of the artifact>."
- When the start refuses, print its message unchanged, then the command to type in Claude Code inside tmux: `/review-loop <path of the artifact>`. When the message holds a `tmux new-session` command, that command opens this conversation again. So add: "When the loop has ended, type `next` in this conversation, which the `tmux` command opens again. I then run the closing step of <absolute path of the skill file> on <absolute path of the artifact>."
