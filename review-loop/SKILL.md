---
name: review-loop
description: Run feedback rounds between a document's author and its reviewers in tmux panes, so that the user types one command instead of one for each reviewer and round
argument-hint: "<document> [reviewers, rounds, models, efforts]"
disable-model-invocation: true
---

# review-loop

A reviewer that runs `feedback-give` ignores this skill.

Arguments: `$ARGUMENTS`. The first is the document to review: a `brainstorm.md`, a `spec.md`, a plan's
`00.plan.md`, a `senior-review` report or a hunter audit (`{Y-m-d}-<hunter>-audit-{model}.md`, such as one of
`type-hunter`). The rest asks for reviewers, rounds, models or efforts. An instruction in the request outranks this skill.

You are the document's author for this loop, whether or not you wrote the document. A driver in a pane of its own sends
each reviewer and you your turn, one round after another, until every reviewer has done its rounds. Each agent runs in
its own interface, so the user can watch it and type into it.

## Needs

`S=<this skill's directory>`. Linux, because the driver reads `/proc`. `tmux` (3.8a measured) and `node` (24 measured,
22.13 at least) on PATH. This conversation must run in a tmux pane, because the driver types your turns into that pane.

## Your one step

Turn `$ARGUMENTS` into flags and run this once, from the conversation's working directory:

```sh
node "$S/scripts/review-loop.mjs" start '<document>' [--reviewers a,b] [--rounds N | --rounds name=N]... [--model name=M]... [--effort name=E]... [--severity-rule | --no-severity-rule] [--policy ask|recommended]
```

Pass only what the request asks for. The driver takes the rest from the config, or from the paused loop on a restart. A
flag replaces both, so never pass a default as a flag. When the request depends on the defaults, as "everyone except
grok" does, first run `node "$S/scripts/review-loop.mjs" config`. It prints the options of a new loop.

Pass the document as one quoted argument, relative to the working directory. Report the line the command prints, and end
the turn. Do not wait and do not poll: the driver sends you your turns.

Outside tmux the command refuses, and prints a `tmux new-session` command on its second line. Give the user both lines.
Put the command in a code block and do not change it. Then end the turn.

| Request | Flags |
| --- | --- |
| `/review-loop brainstorm.md` | `start brainstorm.md` |
| `/review-loop brainstorm.md, gemini for 2 rounds` | `start brainstorm.md --rounds gemini=2` |
| `/review-loop brainstorm.md, grok` | `start brainstorm.md --reviewers grok` |
| `/review-loop brainstorm.md, everyone except grok` | `config` first, then `start brainstorm.md --reviewers <each other name it printed>` |
| `codex on gpt-6.2-sol at low, 2 rounds each` | `--model codex=gpt-6.2-sol --effort codex=low --rounds 2` |
| `/review-loop brainstorm.md, let a reviewer go when only low points remain` | `start brainstorm.md --severity-rule` |
| `/review-loop brainstorm.md, ask me about every borderline point` | `start brainstorm.md --policy ask` |

## Config

[`config.default.json`](config.default.json) in this skill's folder holds the default of each option. An update of the
skill replaces that file, so do not edit it. The user's own file is `~/.config/review-loop/config.json`. It is optional
and gives only what differs:

```json
{
  "rounds": 2,
  "reviewers": {
    "codex":  { "model": "gpt-6.2-sol", "effort": "high" },
    "gemini": { "rounds": 1 },
    "claude": null
  }
}
```

The driver merges the user's file into the defaults:

- A reviewer keeps each key that the user's file does not give.
- A reviewer's own `rounds` outranks the top-level `rounds`.
- `null` takes a reviewer out of the defaults. A request can still name it.
- A new name adds a reviewer. It needs a `command` with one `{prompt}`.
- A model or an effort that no file gives comes from the program's own settings.
- A default reviewer whose program is not on PATH is skipped. The start is refused when the user's file or the request
  names that reviewer.
- A key the driver does not know is refused.

The program name picks the harness: `claude`, `codex`, `agy` and `grok`. `agent` and `cursor-agent` start Grok
Build. Any other program is refused.

The default commands carry no permission flags, so a reviewer can stop at a permission dialog and hold its round until
the user answers. When you create or change the user's file and `agy` is a reviewer without the flag, suggest this
command for it, and add it once the user agrees:

```json
"gemini": { "command": ["agy", "--dangerously-skip-permissions", "-i", "{prompt}"] }
```

Tell the user the cost: that reviewer then runs every command without a question and without a sandbox. A restart keeps
the command of its loop, so the flag takes effect in the next new loop.

## Severity rule

Every review ends with `Open severity: <level>`, the highest severity among the points its reviewer still holds open.
With the severity rule on (`--severity-rule`, or `"severityRule": true` in the config), a reviewer leaves after the
round in which its review says `low` or `none`. The author still answers that review. `--no-severity-rule` turns the
rule off for one loop. A restart keeps the value of its loop unless it gives a flag. A review with no readable line,
such as one from an older `feedback-give` or one written by hand, keeps its reviewer in the loop: an unknown level is
never read as low. When the loop ends, its report names the reviewers whose last review still has open points above low.

## Decision policy

`feedback-get` hands some points to the user: a borderline call, a point with more than one valid decision, and a point
the author would reject a second time. With `--policy recommended` (or `"policy": "recommended"` in the config), the
author takes its own recommended option for each of them and goes on. It logs each such decision in the ledger as
`decided without the user`, and its response marks the point **Decided without the user**. The author still asks you
about a point that reverses a settled decision and about an action no agent can take, such as a login, a secret, or a
paid or outside service. The driver does not see the question: it shows in the author's pane, and the quiet warning
marks the author while it waits for you.

With `--policy ask` (or `"policy": "ask"`), the author asks about every such point. A restart keeps the policy of its
loop unless it gives a flag. Each dispatch to the author states the policy in force, as `Decision policy: recommended.`
or `Decision policy: ask.`.

## For the user

- The loop runs only when this conversation is in a tmux pane. Outside tmux the start refuses and prints one command:
  `tmux new-session -c <folder> claude --resume <id> '/review-loop <request>'`. Quit this conversation, then run that
  command in a terminal. It opens the same conversation in a new tmux session and gives it your request again.
- Quit before you run the command. Two Claude Code processes must not write to one conversation, and nothing stops
  you from running the command too early.
- Ctrl-C in the driver's pane pauses the loop after its current step.
- `/review-loop <document>` again continues a paused loop. The options it gives replace those of the start. A reviewer
  it leaves out before the author's dispatch of the round is dropped.
- When the last round ends and reviewers still run, the driver rings its bell and asks in its pane whether to close
  them. `y` ends each of them and closes its pane. `n`, Enter or Escape keeps them. A new start does not wait for the
  answer. A pause keeps every pane, so that a restart finds its reviewers. The author's pane and the driver's pane stay
  open: close them yourself. The next loop on the same document closes the driver's pane of the earlier one. If that
  driver still waits for your answer, its pane closes after the answer.
- A reviewer that the author's window cannot hold at 10 rows runs in a window of its own. The status strip names it.
- The driver writes `trace.log` in the review subfolder: one line for each event, at local time. It names the tmux
  session of the loop and gives the time of each turn, from its dispatch to its ledger line. When the author finishes a
  round, one line for each reviewer gives the tokens it used in that round: new input, cached input and output. The line
  says `unknown` when the driver cannot read the counts that the reviewer's program keeps. `trace.jsonl` beside it holds
  the same events for the driver. Do not edit it: the driver reads it back to continue a loop.

## Quiet agents

An agent is quiet when it may need you and is not done. Its dispatch is open and one of these holds: its screen has not
changed for 60 s; or Claude Code or Grok Build shows no input line for 3 s, which means that a dialog covers it. The
driver then writes one `quiet` line to the trace, rings the bell of its pane, marks the agent `QUIET` on the strip and
tints the agent's pane background red. Answer the dialog in the agent's pane. The mark and the tint go when the agent
shows its input line again and its screen moves, the turn completes, the agent exits or the loop pauses. Codex and `agy`
can show no input line during work too, so only a still screen makes them quiet. Ctrl-D on an empty command line pauses
the loop, as Ctrl-C does.

## Commands in the driver's pane

Type a command after the `>` prompt on the strip's third line. The agent is `author` or a reviewer. The driver runs
the command between two of its own steps and records it in the trace.

| Command | Effect |
| --- | --- |
| `codex /compact` | Types `/compact` into the pane of `codex` and presses Enter. |
| `grok Escape` | Presses the Escape key in the pane of `grok`. |
| `again gemini` | Types the open dispatch to `gemini` once more, for a dispatch that a dialog swallowed. |

A command skips the check for an empty input box, so it can land in a draft. The driver refuses a command for an agent
that is unknown, has no live session or does not hold its pane (a suspended author), and says why on the strip.
`again` needs an open dispatch. Ctrl-C still pauses the loop while the command line holds text. What you type straight
into an agent's pane is not recorded.
