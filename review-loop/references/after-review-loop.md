# After a review loop

Read this when the user comes back from a `review-loop` that a closing step started on an artifact: a `brainstorm.md`, a plan's index or a review report. Any message of the user can be the return. A turn that the driver types is not the return: it names `feedback-get` and the reviews to answer. The user's answer to a question that you asked in `feedback-get` is not the return either: finish that round with it first. Read the closing step that you are running again too, with each file that it links: a long loop can compact the conversation.

## 1. Read the state of the loop

Run these commands. `D` is the review folder beside the artifact: `review-plan/`, `review-brainstorm/`, `review-spec/`, or for a review report `review-<file name of the report without .md>/`.

```sh
D=<review folder>
loop=$(head -n "$(wc -l < "$D/trace.jsonl")" "$D/trace.jsonl" | grep -E '"event":"loop\.(started|stopped)"')
printf '%s\n' "$loop" | tail -n 1 | grep -oE '"(event|reason)":"[^"]*"'
first=$(printf '%s\n' "$loop" | grep '"newLoop":true' | tail -n 1 | grep -oE '"continuesAt":[0-9]+' | grep -oE '[0-9]+')
echo "loop starts at round $first"
for f in "$D"/round-*.md; do
  [ -e "$f" ] || continue
  name=${f##*/round-}; name=${name%.md}; round=${name%%-*}; who=${name#*-}
  case $who in response-*) continue ;; esac
  [ -e "$D/round-$round-response-$who.md" ] || echo "no response: ${f##*/}"
  [ "$round" -lt "$first" ] || echo "$who, round $round: $(grep -v '^[[:space:]]*$' "$f" | tail -n 1)"
done | sort -V
```

The commands print the last start or stop of the loop, the reason of a stop, and the round where the loop began. Then they print each review in the folder that has no response, and the last line of each review of this loop. The `head -n "$(wc -l …)"` leaves out a last line that was cut off while it was written, as the driver does.

| Printed | The loop | You |
|---|---|---|
| `loop.stopped`, `no reviewer left` | is finished | go on with 2 |
| `loop.stopped`, `paused` | is paused | say so, name the reviews without a response, and offer to continue: the same start resumes the loop |
| `loop.started` | still runs, or its driver was killed | say so and recommend nothing; `/review-loop <path of the artifact>` continues a loop whose driver is gone |

## 2. Answer what is open

For each `no response:` line, answer that review with `feedback-get` on the artifact, because you are its author. This comes before any recommendation.

## 3. Recommend

Skip the *review* conditions of the closing step, except one that the closing step keeps after a loop. One more thing still gives *review*: the last review of a reviewer says `Open severity: high` or `critical`.

The last review of a reviewer is its line with the highest round. A review that somebody added by hand in these rounds counts too: its open points are as real as those of the loop. Any other last level, or a last line that is not a level, changes nothing. *Review* always stays an option.

The closing message starts like this sample. The rest comes from the closing step.

```text
Review finished: docs/process/2026-03-02-invoice-export/brainstorm.md
3 rounds · 4 reviewers · every review answered · last review of grok: medium
```

Count the rounds and the reviewers of this loop only. Name each reviewer whose last line is not `Open severity: none`, with its level or with `no level`: `last review of codex: low, of grok: medium`. When there is no such reviewer, write `last review of all: none`.

A change that you make in answer to the last round, or to a question that the closing step asks on this return, belongs to the loop: it brings no *review* condition back. When it changes more than wording, name it in one line directly below these two lines.

This section holds only on the return from that loop. A revision of the artifact after your closing message uses every condition of the closing step again, because no reviewer saw it.
