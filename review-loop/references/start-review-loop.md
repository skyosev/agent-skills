# Start a review loop

Read this when the user picks *review* in a closing step. The artifact is the document that this closing step is about: a `brainstorm.md`, a plan's index or a review report. The skill file is the `SKILL.md` that the closing step belongs to.

Read [`../SKILL.md`](../SKILL.md), the `review-loop` skill: the Skill tool cannot load it, because only a user can invoke it. Run its one step on the artifact. You are the author of that loop.

Pass each option that the pick names, and no other: the config holds the rest. The pick "1, only codex and gemini" gives `--reviewers codex,gemini`.

- When the loop starts, end your turn with this sentence: "When the loop has ended, type `next`. I then run the closing step of <absolute path of the skill file> on <absolute path of the artifact>."
- When the start refuses, print its message unchanged, then the command to type in Claude Code inside tmux: `/review-loop <path of the artifact>`, with what the pick asked for after it, such as `, only codex and gemini`. When the message holds a `tmux new-session` command, that command opens this conversation again. So add: "When the loop has ended, type `next` in this conversation, which the `tmux` command opens again. I then run the closing step of <absolute path of the skill file> on <absolute path of the artifact>."
