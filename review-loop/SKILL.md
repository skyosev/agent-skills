---
name: review-loop
description: Run feedback rounds between this planner and its reviewers in tmux panes, so that the user types one command instead of one for each reviewer and round
argument-hint: "<document> [reviewers, rounds, models, efforts]"
disable-model-invocation: true
---

# review-loop

A reviewer that runs `feedback-give` ignores this skill.

Arguments: `$ARGUMENTS`. The first is the document to review: a `brainstorm.md`, a `spec.md` or a plan's `00.plan.md`.
The rest asks for reviewers, rounds, models or efforts. An instruction in the request outranks this skill.

You are the planner. A driver in a pane of its own sends each reviewer and you your turn, one round after another,
until every reviewer has done its rounds. Each agent runs in its own interface, so the user can watch it and type into
it.

## Needs

`S=<this skill's directory>`. Linux, because the driver reads `/proc`. `tmux` (3.8a measured) and `node` (24 measured)
on PATH.

## Your one step

Turn `$ARGUMENTS` into flags and run this once, from the conversation's working directory:

```sh
node "$S/scripts/review-loop.mjs" start '<document>' [--reviewers a,b] [--rounds N | --rounds name=N]... [--model name=M]... [--effort name=E]... [--severity-rule | --no-severity-rule] [--policy ask|recommended]
```

Pass the document as one quoted argument, relative to the working directory. Report the line the command prints, and end
the turn. Do not wait and do not poll: the driver sends you your turns.

| Request | Flags |
| --- | --- |
| `/review-loop brainstorm.md` | `start brainstorm.md` |
| `/review-loop brainstorm.md, gemini for 2 rounds` | `start brainstorm.md --rounds gemini=2` |
| `/review-loop brainstorm.md, grok` | `start brainstorm.md --reviewers grok` |
| `codex on gpt-6.2-sol at low, 2 rounds each` | `--model codex=gpt-6.2-sol --effort codex=low --rounds 2` |
| `/review-loop brainstorm.md, let a reviewer go when only low points remain` | `start brainstorm.md --severity-rule` |
| `/review-loop brainstorm.md, ask me about every borderline point` | `start brainstorm.md --policy ask` |

## Config

`~/.config/review-loop/config.json` is optional. Every key is optional. A key the driver does not know is refused.

```json
{
  "reviewers": {
    "codex":  { "model": "gpt-6.2-sol", "effort": "high", "rounds": 2 },
    "gemini": { "command": ["agy", "-i", "{prompt}"], "effort": "high", "rounds": 1 }
  },
  "severityRule": false,
  "policy": "recommended"
}
```

A request that names no reviewer takes the config's reviewers. Without a config, each default reviewer whose program is
on PATH runs for 3 rounds. A flag overrides the config for that loop.

The built-in commands are `codex {prompt}`, `agy -i {prompt}` for `gemini`, `grok {prompt}` and `claude {prompt}`.
The program name picks the harness: `claude`, `codex`, `agy` and `grok`. `agent` and `cursor-agent` start Grok
Build. Any other program is refused. Add permission flags to the command yourself.

## Severity rule

Every review ends with `Open severity: <level>`, the highest severity among the points its reviewer still holds open.
With the severity rule on (`--severity-rule`, or `"severityRule": true` in the config), a reviewer leaves after the
round in which its review says `low` or `none`. The planner still answers that review. The rule is off by default, and
`--no-severity-rule` turns off a config value for one loop. A restart keeps the value of its loop unless it gives a
flag. A review with no readable line, such as one from an older `feedback-give` or one written by hand, keeps its
reviewer in the loop: an unknown level is never read as low. When the loop ends, its report names the reviewers whose
last review still has open points above low.

## Decision policy

`feedback-get` hands some points to the user: a borderline call, a point with more than one valid decision, and a point
the planner would reject a second time. With the policy `recommended` (the default, or `"policy": "recommended"` in the
config), the planner takes its own recommended option for each of them and goes on. It logs each such decision in the
ledger as `decided without the user`, and its response marks the point **Decided without the user**. The planner still
asks you about a point that reverses a settled decision and about an action no agent can take, such as a login, a
secret, or a paid or outside service. The driver does not see the question: it shows in the planner's pane, and the
quiet warning marks the planner while it waits for you.

With `--policy ask` (or `"policy": "ask"`), the planner asks about every such point. A restart keeps the policy of its
loop unless it gives a flag. Each planner dispatch states the policy in force, as `Decision policy: recommended.` or
`Decision policy: ask.`.

## For the user

- Started outside tmux, the loop runs in a fork of this conversation in a new tmux session. The command prints the
  `tmux attach` command that enters it. Keep working in the fork, not in the original: the two conversations part from
  that point.
- Ctrl-C in the driver's pane pauses the loop after its current step.
- `/review-loop <document>` again continues a paused loop. The options it gives replace those of the start. A reviewer
  it leaves out before the planner's dispatch of the round is dropped.
- Every pane stays open after the loop, each paused driver's pane included. Close them yourself.
- A reviewer that the planner's window cannot hold at 10 rows runs in a window of its own. The status strip names it.

## Quiet agents

An agent is quiet when it may need you and is not done. Its dispatch is open and one of these holds: its screen has not
changed for 60 s; or Claude Code or Grok Build shows no input line for 3 s, which means that a dialog covers it. The
driver then writes one `quiet` line to the trace, rings the bell of its pane, marks the agent `QUIET` on the strip and
tints the agent's pane background red. Answer the dialog in the agent's pane. The mark and the tint go when the agent
shows its input line again and its screen moves, the turn completes, the agent exits or the loop pauses. Codex and `agy`
can show no input line during work too, so only a still screen makes them quiet. Ctrl-D on an empty command line pauses
the loop, as Ctrl-C does.

## Commands in the driver's pane

Type a command after the `>` prompt on the strip's third line. The agent is `planner` or a reviewer. The driver runs
the command between two of its own steps and records it in the trace.

| Command | Effect |
| --- | --- |
| `codex /compact` | Types `/compact` into the pane of `codex` and presses Enter. |
| `grok Escape` | Presses the Escape key in the pane of `grok`. |
| `again gemini` | Types the open dispatch to `gemini` once more, for a dispatch that a dialog swallowed. |

A command skips the check for an empty input box, so it can land in a draft. The driver refuses a command for an agent
that is unknown, has no live session or does not hold its pane (a suspended planner), and says why on the strip.
`again` needs an open dispatch. Ctrl-C still pauses the loop while the command line holds text. What you type straight
into an agent's pane is not recorded.
