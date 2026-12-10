"""Count the words of a ticket draft that its ceiling limits.

    python3 prose_words.py <draft.md>

Prints three counts:
  prose    the words a reader must read: every line outside the Acceptance Criteria and Not in this ticket
           sections and outside folds, plus each fold's title. Headings do not count. This is the count the
           ceiling limits.
  visible  every word a reader sees with the folds closed, headings and criteria included.
  total    every word of the draft.

A fold is Linear's collapsible block: a line `>>> <title>`, its content, and a line `>>>`.
A Markdown link counts as one word, whatever its text and URL.
"""

import re
import sys

UNCOUNTED_SECTIONS = ("acceptance criteria", "not in this ticket")
HEADING = re.compile(r"^(#{1,6})\s+(.*?)\s*$")
LINK = re.compile(r"\[[^\]]*\]\(<?[^)>]*>?\)")


def count(text):
    prose = visible = 0
    in_fold = False
    uncounted_level = 0  # heading level of the uncounted section we are in; 0 when none
    for line in text.splitlines():
        words = len(LINK.sub("link", line).split())
        stripped = line.strip()
        if in_fold:
            if stripped == ">>>":
                in_fold = False
            continue
        if stripped.startswith(">>> "):
            in_fold = True
            title_words = words - 1
            visible += title_words
            if not uncounted_level:
                prose += title_words
            continue
        heading = HEADING.match(line)
        if heading:
            level = len(heading.group(1))
            if uncounted_level and level <= uncounted_level:
                uncounted_level = 0
            if heading.group(2).rstrip("?").strip().lower() in UNCOUNTED_SECTIONS:
                uncounted_level = level
            visible += words
            continue
        visible += words
        if not uncounted_level:
            prose += words
    return prose, visible, len(LINK.sub("link", text).split())


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    with open(sys.argv[1], encoding="utf-8") as f:
        prose, visible, total = count(f.read())
    print(f"prose {prose}\nvisible {visible}\ntotal {total}")


if __name__ == "__main__":
    main()
