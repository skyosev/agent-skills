#!/usr/bin/env python3
"""Check backlog.py on small repositories shaped like real backlogs. Run: python3 test_backlog.py"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

SCRIPT = Path(__file__).with_name("backlog.py")
TEMPLATE = (SCRIPT.parent.parent / "assets/BACKLOG.md").read_text()
SCRATCH = tempfile.TemporaryDirectory()
RUN = "2026-01-09-tidy-backlog"
PLAN = "2026-01-05-reader/00.plan.md"
ENV = {**os.environ, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_SYSTEM": os.devnull}

PLAN_LINE = (
    "[BOM](../BACKLOG.md#the-reader-drops-a-bom) [reader](../BACKLOG.md#from-the-reader-2026-01-05) "
    "[line](../BACKLOG.md#L9) [all](../BACKLOG.md) [watch](../backlog/watch.md) [row](../backlog/watch.md#L7) "
    "[infra](../../../other/BACKLOG.md#L9)\n"
)
PLAN_LINE_AFTER = (
    "[BOM](../backlog/reader/reader-drops-a-bom.md) [reader](../BACKLOG.md#find) "
    "[line](../BACKLOG.md#L9) [all](../BACKLOG.md) [watch](../BACKLOG.md#find) [row](../BACKLOG.md#find) "
    "[infra](../../../other/BACKLOG.md#L9)\n"
)

OLD = {
    "BACKLOG.md": """\
# Backlog

Each entry names its source.

## From the reader (2026-01-05)

Source: [the plan](2026-01-05-reader/00.plan.md).

### The reader drops a BOM

See [the probe](2026-01-05-reader/probe.md), [the writer](#the-writer-keeps-crlf) and [the gaps](#two-gaps).

```sh
# not a heading
```

### Two gaps

Both came from the review.

- **An empty file gives nil.** It should give an error.
  - The caller then panics.
- **A long line is cut.** At 4096 bytes.

### The writer keeps CRLF

Nobody uses it.

## Small things

- **The help text is old.** It names `read2`. See [the list](BACKLOG.md#L9).
""",
    "backlog/watch.md": """\
## Watch

Do not schedule these.

| ID | Item | Trigger | Code site |
| --- | --- | --- | --- |
| W1 | The cache `a\\|b` grows      | A cache over 1 GB | `cache.go` |

| W2 | The index is rebuilt      | A slow start | `index.go` |

**W1/W2 status:** both are commented in the code.
""",
    "backlog/triage/reader.md": """\
# Reader follow-ups

From [the reader](../../2026-01-05-reader/00.plan.md).

- **A reader for TSV.** Waits for a user.
""",
    "2026-01-05-reader/probe.md": "A probe.\n",
    PLAN: PLAN_LINE,
}

FILLED = """\
BACKLOG.md	1-3	-	structure
BACKLOG.md	5-7	-	structure
BACKLOG.md	9-15	reader/reader-drops-a-bom.md	now	2026-01-05-reader	The reader drops a BOM	7
BACKLOG.md	17-19	-	structure
BACKLOG.md	21-22	reader/empty-file-gives-nil.md	when a caller panics	2026-01-05-reader	An empty file gives nil	19
BACKLOG.md	23	declined/long-line-is-cut.md	nobody has such lines; a file with one reopens it	2026-01-05-reader	Lines over 4096 bytes are cut	19
BACKLOG.md	25-27	-	unwanted: nobody uses it
BACKLOG.md	29	-	structure
BACKLOG.md	31	cli/help-text-is-old.md	ask which name the command keeps	2026-01-05-reader	The help text is old
backlog/watch.md	1-6	-	structure
backlog/watch.md	7	reader/w1-cache-grows.md	when the cache is over 1 GB	2026-01-05 watch.md	The cache grows	11
backlog/watch.md	9	reader/w2-index-is-rebuilt.md	when a start is slow	2026-01-05 watch.md	The index is rebuilt at each start	11
backlog/triage/reader.md	1-3	-	structure
backlog/triage/reader.md	5	triage/reader.md	when a user asks for TSV	2026-01-05-reader	A reader for TSV	3
""".splitlines()


def item(state="start: now", origin="2026-01-05-reader", text="# A title\n\nA text.\n"):
    return f"---\n{state}\nfrom: {origin}\n---\n\n{text}"


TIDIED = {
    "BACKLOG.md": TEMPLATE + """
- `reader`: the reader

## Notes

- **A bold note.** It holds for every area.
""",
    "backlog/reader/bom.md": item(),
}

STRAY_GROUP = "## From the writer (2026-01-07)"
STRAY_ITEM = "### The writer drops the last line"
STRAY = f"""
{STRAY_GROUP}

{STRAY_ITEM}

It stops at the last newline.
"""


def line_of(text, line):
    return text.splitlines().index(line) + 1


def git(p, *args):
    done = subprocess.run(["git", "-C", str(p), "-c", "user.name=t", "-c", "user.email=t@example.com", *args],
                          capture_output=True, text=True, env=ENV)
    assert done.returncode == 0, done.stderr
    return done.stdout


def write(p, files):
    for name, text in files.items():
        (p / name).parent.mkdir(parents=True, exist_ok=True)
        (p / name).write_text(text)


def repo(files):
    p = Path(tempfile.mkdtemp(dir=SCRATCH.name))
    write(p, files)
    git(p, "init", "-q")
    git(p, "add", "-A")
    git(p, "commit", "-qm", "start")
    return p


def rows(p, *lines):
    write(p, {f"{RUN}/items.tsv": "\n".join([f"# commit {git(p, 'rev-parse', 'HEAD').strip()}", *lines]) + "\n"})


def run(command, p):
    tsv = [] if command == "status" else [str(p / RUN / "items.tsv")]
    return subprocess.run([sys.executable, str(SCRIPT), command, str(p), *tsv], capture_output=True, text=True, env=ENV)


def edited(old, new, lines=FILLED):
    """The rows with one text replaced, which must be there."""
    text = "\n".join(lines)
    assert text.count(old) == 1, f"{old!r} is {text.count(old)} times in the rows"
    return text.replace(old, new).splitlines()


def append(p, name, text="\nMore.\n"):
    with open(p / name, "a") as f:
        f.write(text)


def commit(p, name):
    git(p, "commit", "-qm", "later", "--", name)


def stage_only(p, name):
    """Stage a change of the file, and give the file its old text back."""
    before = (p / name).read_text()
    append(p, name)
    git(p, "add", "--", name)
    (p / name).write_text(before)


def tree(p):
    return {f.relative_to(p).as_posix(): f.read_text()
            for f in p.rglob("*") if f.is_file() and f.relative_to(p).parts[0] not in {".git", RUN}}


def scanned(files):
    """The rows that scan writes, each with seven columns, and what it prints."""
    p = repo(files)
    (p / RUN).mkdir()
    result = run("scan", p)
    assert result.returncode == 0, result.stderr
    first, *found = (p / RUN / "items.tsv").read_text().splitlines()
    assert first == f"# commit {git(p, 'rev-parse', 'HEAD').strip()}", first
    return [(line.split("\t") + [""] * 7)[:7] for line in found], result.stdout.splitlines()


def items(found):
    return [(source, lines, title, others) for source, lines, target, _, _, title, others in found if target != "-"]


def structure(found):
    return [(source, lines) for source, lines, target, state, *_ in found if (target, state) == ("-", "structure")]


def applied(files=OLD, lines=FILLED):
    p = repo(files)
    rows(p, *lines)
    result = run("apply", p)
    assert result.returncode == 0, result.stderr
    return p, result.stdout.splitlines()


def test_scan_takes_every_form():
    found, _ = scanned(OLD)
    assert items(found) == [
        ("BACKLOG.md", "9-15", "The reader drops a BOM", "7"),
        ("BACKLOG.md", "21-22", "An empty file gives nil", "7,19"),
        ("BACKLOG.md", "23", "A long line is cut", "7,19"),
        ("BACKLOG.md", "25-27", "The writer keeps CRLF", "7"),
        ("BACKLOG.md", "31", "The help text is old", ""),
        ("backlog/triage/reader.md", "5", "A reader for TSV", "3"),
        ("backlog/watch.md", "7", "W1", ""),
        ("backlog/watch.md", "9", "W2", ""),
    ], items(found)
    for row in found:
        assert row[2] == "-" or row[2:5] == ["", "", ""], f"target, start: and from: are for the agent: {row}"


def test_scan_writes_structure_rows():
    found, _ = scanned(OLD)
    assert structure(found) == [
        ("BACKLOG.md", "1"), ("BACKLOG.md", "5-7"), ("BACKLOG.md", "17-19"), ("BACKLOG.md", "29"),
        ("backlog/triage/reader.md", "1-3"), ("backlog/watch.md", "1-6"),
    ], structure(found)


def test_scan_prints_groups_and_text_without_an_item():
    _, printed = scanned(OLD)
    assert printed == [
        "no item: BACKLOG.md:3 Each entry names its source.",
        "group: BACKLOG.md:17-23 Two gaps (2 bullets)",
        "no item: backlog/watch.md:11 **W1/W2 status:** both are commented in the code.",
    ], printed


def test_scan_takes_one_bold_bullet_and_an_inner_table_as_text():
    found, printed = scanned({"BACKLOG.md": """\
## Cases

### Three cases differ

- **Only one.** Bold.

| Case | Result |
| --- | --- |
| a | 1 |
| b | 2 |
"""})
    assert items(found) == [("BACKLOG.md", "3-10", "Three cases differ", "")], items(found)
    assert printed == [], printed


def test_scan_takes_a_table_after_a_section():
    found, _ = scanned({"BACKLOG.md": """\
## First

### A section

Its text.

## Second

| ID | Item |
| --- | --- |
| W1 | A row |
|
"""})
    assert items(found) == [
        ("BACKLOG.md", "3-5", "A section", ""), ("BACKLOG.md", "11", "W1", ""), ("BACKLOG.md", "12", "", ""),
    ], items(found)


def test_scan_takes_a_struck_bullet():
    found, _ = scanned({"BACKLOG.md": "## Closed\n\n- ~~**Old.**~~ Closed.\n"})
    assert items(found) == [("BACKLOG.md", "3", "Old", "")], items(found)


def test_scan_ends_a_bullet_at_a_heading():
    found, printed = scanned({"BACKLOG.md": "## Open\n\n- **One.** Text.\n#### A part\n"})
    assert items(found) == [("BACKLOG.md", "3", "One", "")], items(found)
    assert printed == ["no item: BACKLOG.md:4 #### A part"], printed


def test_scan_finds_no_item_in_a_code_fence():
    found, printed = scanned({"BACKLOG.md": """\
## Fences

- **One.** Its example:

  ```sh
# not a heading

# not the end of the bullet
  ```

```md
- **Not an item.**

# Not a heading
| a |
| --- |
| b |
```

  - **One** goes on.

```md
- **Not an item either.**
```
"""})
    assert items(found) == [("BACKLOG.md", "3-9", "One", "")], items(found)
    assert [line.split()[2] for line in printed] == [
        "BACKLOG.md:11-12", "BACKLOG.md:14-18", "BACKLOG.md:20", "BACKLOG.md:22-24"], printed


def test_scan_gives_the_text_below_a_title_only_to_its_own_bullets():
    found, _ = scanned({"BACKLOG.md": """\
# Backlog

About all of it.

- **A bullet.** Text.

### A section

Text.

### A group

- **One.** Text.
- **Two.** Text.
"""})
    assert [(title, others) for _, _, title, others in items(found)] == [
        ("A bullet", "3"), ("A section", ""), ("One", ""), ("Two", "")], items(found)


def test_scan_reads_only_strays_of_a_tidied_backlog():
    text = TIDIED["BACKLOG.md"] + STRAY
    group, stray = line_of(text, STRAY_GROUP), line_of(text, STRAY_ITEM)
    found, printed = scanned({**TIDIED, "BACKLOG.md": text})
    assert items(found) == [("BACKLOG.md", f"{stray}-{stray + 2}", "The writer drops the last line", "")], items(found)
    assert structure(found) == [("BACKLOG.md", str(group))], structure(found)
    assert printed == [], printed

    fenced = text.replace("## Areas\n", "```md\n## Areas\n```\n")
    found, _ = scanned({**TIDIED, "BACKLOG.md": fenced})
    starts = [fenced.splitlines()[int(lines.split("-")[0]) - 1] for _, lines, *_ in found]
    assert [line for line in starts if line.startswith("#")] == [
        "# Backlog", "## Find", "## Add", "## Start and close", "## Notes",
        STRAY_GROUP, STRAY_ITEM,
    ], "with its mark in a code fence, the whole file is in the old form"


def test_scan_keeps_a_filled_list():
    p = repo(OLD)
    rows(p, *FILLED)
    before = (p / RUN / "items.tsv").read_text()
    assert run("scan", p).returncode == 1
    assert (p / RUN / "items.tsv").read_text() == before


def test_check_accepts_every_kind_of_row():
    p = repo(OLD)
    rows(p, *FILLED)
    before = tree(p)
    for name in before:
        os.utime(p / name, (0, 0))    # by default, git diff stores a new file time in the index
    index = (p / ".git/index").read_bytes()
    result = run("check", p)
    assert result.returncode == 0, result.stderr
    assert tree(p) == before, "check changes nothing"
    assert (p / ".git/index").read_bytes() == index, "check changes nothing in the index either"


def test_check_refuses():
    without = [line for line in FILLED if not line.startswith("backlog/triage/reader.md")]
    no_note = [line.removesuffix("\t11") for line in FILLED]
    quoted = '2026-01-05-reader/a"b.md'
    cases = [
        # what is wrong, the rows, a part of the message, a change after the rows, more files of the commit
        ("a new heading", FILLED, "BACKLOG.md", lambda p: append(p, "BACKLOG.md", "\n### New\n"), {}),
        ("a new heading with a commit", FILLED, "BACKLOG.md is not the same as in commit",
         lambda p: (append(p, "BACKLOG.md", "\n### New\n"), commit(p, "BACKLOG.md")), {}),
        ("a change in a file with a link to correct", FILLED, PLAN, lambda p: append(p, PLAN), {}),
        ("a new file with a link to correct", FILLED, "2026-01-05-reader/new.md",
         lambda p: write(p, {"2026-01-05-reader/new.md": PLAN_LINE}), {}),
        ("an old file without a row", without, "backlog/triage/reader.md", None, {}),
        ("a new old file", FILLED, "backlog/late.md", lambda p: write(p, {"backlog/late.md": "- **Late.**\n"}), {}),
        ("a staged change of the backlog", FILLED, "BACKLOG.md", lambda p: stage_only(p, "BACKLOG.md"), {}),
        ("a staged change of a file with a link", FILLED, PLAN, lambda p: stage_only(p, PLAN), {}),
        ("a staged move of a file with a link", FILLED, PLAN,
         lambda p: (git(p, "mv", PLAN, "moved.md"), write(p, {PLAN: PLAN_LINE}), (p / "moved.md").unlink()), {}),
        ("a quote in a path", FILLED, quoted, None, {quoted: PLAN_LINE}),
        ("a line in no row", edited("\t9-15\t", "\t9-11\t"), "BACKLOG.md:13-15", None, {}),
        ("a note in no row", no_note, "backlog/watch.md:11", None, {}),
        ("another line 99", edited("now\t2026-01-05-reader\tThe reader drops a BOM\t7",
                                   "now\t2026-01-05-reader\tThe reader drops a BOM\t99"), "items.tsv:4", None, {}),
        ("another line x", edited("now\t2026-01-05-reader\tThe reader drops a BOM\t7",
                                  "now\t2026-01-05-reader\tThe reader drops a BOM\tx"), "items.tsv:4", None, {}),
        ("a line with two owners", edited("BACKLOG.md\t23\t", "BACKLOG.md\t22-23\t"), "items.tsv:7", None, {}),
        ("a line after the end", edited("\t9-15\t", "\t9-99\t"), "items.tsv:4", None, {}),
        ("an item without text", [*FILLED, "BACKLOG.md\t24\treader/empty.md\tnow\t2026-01-05\tNothing"],
         "items.tsv:16", None, {}),
        ("an item without a title", edited("\tThe help text is old", ""), "items.tsv:10", None, {}),
        ("a column too many", edited("The reader drops a BOM\t7", "The reader drops a BOM\t7\tx"),
         "items.tsv:4", None, {}),
        *((f"the target {target}", edited("cli/help-text-is-old.md", target), "items.tsv:10", None, {})
          for target in ("Reader/x.md", "reader/sub/x.md", "reader/x", "reader/x_y.md")),
        ("one slug in two areas", edited("cli/help-text-is-old.md", "cli/w1-cache-grows.md"),
         "items.tsv:12: items.tsv:10 has the slug w1-cache-grows too", None, {}),
        ("the slug of an item file", FILLED, "backlog/cli/w1-cache-grows.md", None,
         {"backlog/cli/w1-cache-grows.md": item()}),
        ("an item file at the target of a row", FILLED, "backlog/reader/w1-cache-grows.md has the slug", None,
         {"backlog/reader/w1-cache-grows.md": item()}),
        ("the slug of a new item file", FILLED, "backlog/cli/w1-cache-grows.md",
         lambda p: write(p, {"backlog/cli/w1-cache-grows.md": item()}), {}),
        ("a row for another file", [*FILLED, "2026-01-05-reader/probe.md\t1\t-\tstructure"], "items.tsv:16", None, {}),
        *((f"start: {state}", edited("\tnow\t", f"\t{state}\t"), f"'start: {state}'", None, {})
          for state in ("soon", "now please", "when", "")),
        *((f"from: {origin}", edited("now\t2026-01-05-reader", f"now\t{origin}"), "items.tsv:4", None, {})
          for origin in ("the reader", "2026-01-051")),
        ("a declined row without a reason", edited("nobody has such lines; a file with one reopens it", ""),
         "items.tsv:7", None, {}),
        ("a header line in the text", edited("BACKLOG.md\t31\t", "BACKLOG.md\t31-32\t"), "items.tsv:10", None,
         {"BACKLOG.md": OLD["BACKLOG.md"].rstrip("\n") + "\n  from: the reader\n"}),
        ("a dropped row with another word", edited("unwanted: nobody uses it", "gone"), "items.tsv:8", None, {}),
        ("a dropped row without a reason", edited("unwanted: nobody uses it", "done:"), "items.tsv:8", None, {}),
    ]
    for what, lines, message, change, files in cases:
        p = repo({**OLD, **files})
        rows(p, *lines)
        if change:
            change(p)
        before = tree(p)
        result = run("check", p)
        assert result.returncode == 1, f"{what}: accepted"
        assert message in result.stderr and "Traceback" not in result.stderr, f"{what}: {result.stderr}"
        assert run("apply", p).returncode == 1 and tree(p) == before, f"{what}: apply does not stop"

    p = repo(OLD)
    rows(p, *edited("The index is rebuilt at each start\t11", "The index is rebuilt at each start"))
    append(p, "2026-01-05-reader/probe.md")
    result = run("check", p)
    assert result.returncode == 0, f"one row names line 11, and no link in probe.md changes: {result.stderr}"


def test_check_refuses_a_backlog_that_the_parent_ignores():
    p = repo({".gitignore": "docs/process/\n"}) / "docs/process"
    for files in (OLD, TIDIED):
        write(p, files)
        rows(p, *FILLED)
        result = run("check", p)
        assert result.returncode == 1 and "BACKLOG.md is not in commit" in result.stderr, result.stderr


def test_check_refuses_a_list_outside_the_process_folder():
    p, other = repo(OLD), repo(OLD)
    rows(other, *FILLED)
    result = subprocess.run([sys.executable, str(SCRIPT), "check", str(p), str(other / RUN / "items.tsv")],
                            capture_output=True, text=True, env=ENV)
    assert result.returncode == 1 and "put ITEMS.tsv in a folder in PROCESS_DIR" in result.stderr, result.stderr


def test_check_prints_text_that_no_item_takes():
    p = repo(OLD)
    texts = ["no file: BACKLOG.md:3 Each entry names its source.", "no file: backlog/watch.md:3 Do not schedule these."]
    for lines, expected in [
        (FILLED, texts),    # an item names the introduction in line 7
        (edited("The reader drops a BOM\t7", "The reader drops a BOM"),
         [texts[0], "no file: BACKLOG.md:7 Source: [the plan](2026-01-05-reader/00.plan.md).", texts[1]]),
        (edited("The help text is old", "The help text is old\t3"), texts[1:]),
        (edited("The index is rebuilt at each start\t11", "The index is rebuilt at each start", edited(
            "reader/w1-cache-grows.md\twhen the cache is over 1 GB\t2026-01-05 watch.md\tThe cache grows\t11",
            "-\tunwanted: it is small\t\t\t11")),    # only the last column of a dropped row names the note
         [*texts, "no file: backlog/watch.md:11 **W1/W2 status:** both are commented in the code."]),
    ]:
        rows(p, *lines)
        result = run("check", p)
        assert result.returncode == 0 and result.stdout.splitlines() == expected, result.stdout + result.stderr
    assert "no file:" not in run("apply", p).stdout, "the output of apply is the list for the commit"


def test_check_prints_the_texts_in_the_order_of_the_file():
    p = repo({"BACKLOG.md": "# Backlog\n\nFirst.\n" + "\n" * 36 + "Last.\n"})
    rows(p, "BACKLOG.md\t1-3\t-\tstructure", "BACKLOG.md\t40\t-\tstructure")
    result = run("check", p)
    assert result.stdout.splitlines() == [
        "no file: BACKLOG.md:3 First.", "no file: BACKLOG.md:40 Last."], result.stdout + result.stderr


def test_check_counts_only_strays_of_a_tidied_backlog():
    text = TIDIED["BACKLOG.md"] + STRAY
    group, stray = line_of(text, STRAY_GROUP), line_of(text, STRAY_ITEM)
    note = line_of(text, "- **A bold note.** It holds for every area.")
    good = [f"BACKLOG.md\t{group}\t-\tstructure",
            f"BACKLOG.md\t{stray}-{stray + 2}\twriter/last-line.md\tnow\t2026-01-07\tThe writer drops the last line"]
    p = repo({**TIDIED, "BACKLOG.md": text})
    rows(p, *good)
    result = run("check", p)
    assert result.returncode == 0, result.stderr
    for line in (1, note):
        rows(p, *good, f"BACKLOG.md\t{line}\t-\tstructure")
        assert "items.tsv:4" in run("check", p).stderr, f"line {line} as an own line"
        rows(p, good[0], f"{good[1]}\t{line}")
        assert "items.tsv:3" in run("check", p).stderr, f"line {line} in the last column"


def test_apply_writes_a_heading_item():
    p, _ = applied()
    text = (p / "backlog/reader/reader-drops-a-bom.md").read_text()
    assert text == """\
---
start: now
from: 2026-01-05-reader
---

# The reader drops a BOM

Source: [the plan](../../2026-01-05-reader/00.plan.md).

See [the probe](../../2026-01-05-reader/probe.md), [the writer](#the-writer-keeps-crlf) and [the gaps](../../BACKLOG.md#find).

```sh
# not a heading
```
""", text


def test_apply_writes_a_bullet_item():
    p, _ = applied()
    text = (p / "backlog/reader/empty-file-gives-nil.md").read_text()
    assert text.endswith("""
# An empty file gives nil

Both came from the review.

It should give an error.
- The caller then panics.
"""), text
    text = (p / "backlog/cli/help-text-is-old.md").read_text()
    assert text.endswith("\n# The help text is old\n\nIt names `read2`. See [the list](../../BACKLOG.md#L9).\n"), text


def test_apply_keeps_an_old_title():
    p, _ = applied(lines=edited("\tThe reader drops a BOM\t", "\tA BOM is lost\t"))
    text = (p / "backlog/declined/long-line-is-cut.md").read_text()
    assert text == """\
---
declined: nobody has such lines; a file with one reopens it
from: 2026-01-05-reader
---

# Lines over 4096 bytes are cut

Both came from the review.

**A long line is cut.** At 4096 bytes.
""", text
    text = (p / "backlog/reader/reader-drops-a-bom.md").read_text()
    assert "\n# A BOM is lost\n\nSource: " in text and "\n\nThe reader drops a BOM\n\nSee [the probe]" in text, text


def test_apply_keeps_the_mark_of_a_struck_text():
    for text, expected in [
        ("- ~~**Old.**~~ Closed.\n", "Closed.\n"),
        ("- ~~**Old.** All of it.~~\n", "~~All of it.~~\n"),
    ]:
        p, _ = applied({"BACKLOG.md": text}, ["BACKLOG.md\t1\tdeclined/old.md\tclosed\t2026-01-05\tOld"])
        written = (p / "backlog/declined/old.md").read_text()
        assert written.endswith("\n# Old\n\n" + expected), written


def test_apply_keeps_a_title_that_runs_on_in_its_sentence():
    for bullet, title, expected in [
        ("**A click shows a window**, and the price follows.", "A click shows a window", None),
        ("**Shareable state** — nobody asked for it.", "Shareable state", None),
        ("~~**Old**, and closed.~~", "Old", None),
        ("**Is it open?** Ask.", "Is it open?", "Ask."),
        ("**Stop!** It is late.", "Stop!", "It is late."),
        ("**Measured on a laptop:** 3 s.", "Measured on a laptop:", "3 s."),
        ("**~~Old.~~** Closed.", "~~Old.~~", "Closed."),
        ("**No mark at the end**\n  Its text.", "No mark at the end", "Its text."),
    ]:
        last = bullet.count("\n") + 1
        p, _ = applied({"BACKLOG.md": f"- {bullet}\n"}, [f"BACKLOG.md\t1-{last}\treader/a.md\tnow\t2026-01-05\t{title}"])
        written = (p / "backlog/reader/a.md").read_text()
        assert written.endswith(f"\n# {title}\n\n{expected or bullet}\n"), written


def test_apply_writes_a_table_row():
    p, _ = applied()
    note = "\n\n**W1/W2 status:** both are commented in the code.\n"
    text = (p / "backlog/reader/w1-cache-grows.md").read_text()
    assert text.endswith("\n# The cache grows\n\n**ID:** W1\n\n**Item:** The cache `a|b` grows\n\n"
                         "**Trigger:** A cache over 1 GB\n\n**Code site:** `cache.go`" + note), text
    text = (p / "backlog/reader/w2-index-is-rebuilt.md").read_text()
    assert text.endswith("**Code site:** `index.go`" + note), text
    p, _ = applied({"BACKLOG.md": "| ID | | Item |\n| --- | --- | --- |\n| W3 | extra | No bar at the end\n"}, [
        "BACKLOG.md\t1-2\t-\tstructure", "BACKLOG.md\t3\treader/w3.md\tnow\t2026-01-05\tA row"])
    text = (p / "backlog/reader/w3.md").read_text()
    assert text.endswith("\n# A row\n\n**ID:** W3\n\nextra\n\n**Item:** No bar at the end\n"), text
    p, _ = applied({"BACKLOG.md": "| ID | Item |\n\n| --- | --- |\n| W4 | No head right above the dashes |\n"}, [
        "BACKLOG.md\t1-3\t-\tstructure", "BACKLOG.md\t4\treader/w4.md\tnow\t2026-01-05\tA row"])
    text = (p / "backlog/reader/w4.md").read_text()
    assert text.endswith("\n# A row\n\nW4\n\nNo head right above the dashes\n"), text


def test_apply_corrects_links_in_session_folders():
    p = repo({**OLD, ".gitignore": "ignored.md\n"})
    rows(p, *FILLED)
    same = [f"{RUN}/plan.md", f"{RUN}/notes/a.md", "2026-01-05-reader/ignored.md"]
    write(p, dict.fromkeys(same, PLAN_LINE))
    result = run("apply", p)
    assert result.returncode == 0, result.stderr
    assert (p / PLAN).read_text() == PLAN_LINE_AFTER, (p / PLAN).read_text()
    for name in same:
        assert (p / name).read_text() == PLAN_LINE, f"{name} keeps its links"


def test_apply_finds_a_heading_by_its_anchor():
    headings = ["Wide `x_y` totals _(from 2026-01-05)_", "C/P: read, store", "Twin", "Twin-1", "Twin"]
    targets = ["wide", "cp", "twin-a", "twin-b", "twin-c"]
    anchors = ["wide-x_y-totals-from-2026-01-05", "cp-read-store", "twin", "twin-1", "twin-2"]
    text = "# Backlog\n" + "".join(f"\n### {heading}\n\nText.\n" for heading in headings)
    text += "\n#### A part of it\n\n```sh\n## in-code\n```\n"
    lines = ["BACKLOG.md\t1\t-\tstructure"]
    for i, (heading, target) in enumerate(zip(headings, targets)):
        last = 27 if target == "twin-c" else 5 + 4 * i
        lines.append(f"BACKLOG.md\t{3 + 4 * i}-{last}\treader/{target}.md\tnow\t2026-01-05\t{heading}")
    links = [*anchors, "a-part-of-it", "in-code"]
    p, printed = applied({"BACKLOG.md": text, "a.md": "".join(f"[x](BACKLOG.md#{a})\n" for a in links)}, lines)
    assert (p / "a.md").read_text().splitlines() == [
        *(f"[x](backlog/reader/{target}.md)" for target in targets),
        "[x](backlog/reader/twin-c.md)", "[x](BACKLOG.md#in-code)",
    ], (p / "a.md").read_text()
    assert "link: a.md:7: BACKLOG.md#in-code" in printed, printed


def test_apply_prints_links_that_need_a_hand():
    _, printed = applied()
    assert [line for line in printed if line.startswith("link:")] == [
        "link: backlog/reader/reader-drops-a-bom.md:10: #the-writer-keeps-crlf"], printed
    _, printed = applied({**OLD, "2026-01-05-reader/only.md": "One.\n[it](../BACKLOG.md#the-writer-keeps-crlf)\n"})
    assert "link: 2026-01-05-reader/only.md:2: ../BACKLOG.md#the-writer-keeps-crlf" in printed, printed
    assert "file: 2026-01-05-reader/only.md" in printed, "the agent changes this file, so the commit must name it"


def test_apply_removes_the_old_form():
    p, _ = applied()
    assert (p / "BACKLOG.md").read_text() == TEMPLATE
    assert not (p / "backlog/watch.md").exists()
    assert (p / "backlog/triage/reader.md").read_text().startswith("---\nstart: when a user asks for TSV\n")
    p, _ = applied(lines=edited("\ttriage/reader.md\t", "\treader/tsv.md\t"))
    assert not (p / "backlog/triage").exists(), "an empty folder goes too"


def test_apply_prints_each_path_first():
    _, printed = applied()
    files = [line for line in printed if line.startswith("file: ")]
    assert sorted(files) == sorted("file: " + name for name in [
        "BACKLOG.md", "backlog/watch.md", "backlog/triage/reader.md", PLAN, "backlog/reader/reader-drops-a-bom.md",
        "backlog/reader/empty-file-gives-nil.md", "backlog/declined/long-line-is-cut.md",
        "backlog/cli/help-text-is-old.md", "backlog/reader/w1-cache-grows.md", "backlog/reader/w2-index-is-rebuilt.md",
    ]), files
    assert printed[:len(files)] == files and printed[-1] == "done", printed


def stopped():
    """An apply that fails at its last deletion, after somebody else has committed a line of the plan."""
    p = repo(OLD)
    rows(p, *edited("\ttriage/reader.md\t", "\treader/tsv.md\t"))
    append(p, PLAN, "A later line.\n")
    commit(p, PLAN)
    (p / "backlog/triage").chmod(0o500)
    result = run("apply", p)
    (p / "backlog/triage").chmod(0o700)
    assert result.returncode != 0 and "file: BACKLOG.md\n" in result.stdout, result.stdout
    assert "done" not in result.stdout, result.stdout
    assert (p / "BACKLOG.md").read_text() == TEMPLATE and (p / "backlog/triage/reader.md").exists(), "it stops midway"
    return p


def test_a_stopped_apply_runs_again():
    p = stopped()
    result = run("apply", p)
    assert result.returncode == 0 and result.stdout.endswith("done\n"), result.stderr
    in_one_go, _ = applied({**OLD, PLAN: PLAN_LINE + "A later line.\n"},
                           edited("\ttriage/reader.md\t", "\treader/tsv.md\t"))
    assert tree(p) == tree(in_one_go)
    assert (p / PLAN).read_text() == PLAN_LINE_AFTER + "A later line.\n"


def test_a_second_apply_keeps_the_work_of_others():
    for name in ("backlog/reader/reader-drops-a-bom.md", PLAN):
        p = stopped()
        append(p, name)
        before = tree(p)
        result = run("apply", p)
        assert result.returncode == 1 and result.stderr == f"{name} has a change without a commit\n", result.stderr
        assert tree(p) == before, f"{name}: a file changed"


def test_apply_takes_file_names_as_they_are():
    p = repo({**OLD, "2026-01-05-reader/doc[1].md": PLAN_LINE, "2026-01-05-reader/doc1.md": "Text.\n"})
    rows(p, *FILLED)
    append(p, "2026-01-05-reader/doc1.md")
    result = run("apply", p)
    assert result.returncode == 0, result.stderr
    assert "file: 2026-01-05-reader/doc[1].md\n" in result.stdout, result.stdout
    assert "doc1.md" not in result.stdout, result.stdout


def test_a_backlog_in_a_folder_of_the_main_repository():
    p = repo({f"docs/process/{name}": text for name, text in OLD.items()}) / "docs/process"
    rows(p, *FILLED)
    stage_only(p, PLAN)
    result = run("check", p)
    assert result.returncode == 1 and PLAN in result.stderr, result.stderr
    git(p, "reset", "-q")
    append(p, "BACKLOG.md")
    result = run("check", p)
    assert result.returncode == 1 and "BACKLOG.md has a change" in result.stderr, result.stderr
    write(p, {"BACKLOG.md": OLD["BACKLOG.md"]})
    result = run("apply", p)
    assert result.returncode == 0, result.stderr
    assert tree(p) == tree(applied()[0])


def test_apply_moves_only_the_stray():
    text = TIDIED["BACKLOG.md"] + STRAY + "\nA note at the end.\n"
    group, stray, note = (line_of(text, line) for line in (STRAY_GROUP, STRAY_ITEM, "A note at the end."))
    files = {**TIDIED, "BACKLOG.md": text, "2026-01-07-writer/a.md": "[rules](../BACKLOG.md#find)\n"}
    p, printed = applied(files, [
        f"BACKLOG.md\t{group}\t-\tstructure",
        f"BACKLOG.md\t{stray}-{stray + 2}\twriter/last-line.md\tnow\t2026-01-07\tThe writer drops the last line\t{note}",
    ])
    assert tree(p) == {**files, "BACKLOG.md": TIDIED["BACKLOG.md"], "backlog/writer/last-line.md": item(
        origin="2026-01-07",
        text="# The writer drops the last line\n\nIt stops at the last newline.\n\nA note at the end.\n")}, tree(p)
    assert printed == ["file: backlog/writer/last-line.md", "file: BACKLOG.md", "done"], printed


def test_status_counts_each_area():
    files = {
        "BACKLOG.md": TIDIED["BACKLOG.md"],
        "backlog/reader/a.md": item(origin="2026-01-05-reader"),
        "backlog/reader/b.md": item("start: when a user asks", "2026-01-03 a call"),
        "backlog/reader/c.md": "---\nfrom: 2026-01-06-writer\nstart: ask which one\n---\n\n# From comes first\n",
        "backlog/declined/d.md": item("declined: nobody wants it"),
    }
    result = run("status", repo(files))
    table = [line.split() for line in result.stdout.splitlines()]
    assert result.returncode == 0 and "fault:" not in result.stdout, result.stdout
    assert ["reader", "1", "1", "1", "2026-01-03"] in table and ["declined", "1"] in table, result.stdout
    files["BACKLOG.md"] = files["BACKLOG.md"].replace("- `reader`", "- `cli`: the command\n- `reader`")
    result = run("status", repo(files))
    assert result.returncode == 0, "an area can be empty"
    assert ["cli", "0", "0", "0"] in [line.split()[:4] for line in result.stdout.splitlines()], result.stdout


def test_status_finds_each_fault():
    cases = {
        "backlog/reader/a.md": {"backlog/reader/a.md": item("start: soon")},
        "backlog/declined/bom.md": {"backlog/declined/bom.md": item("declined: nobody wants it")},
        "backlog/reader/sub/a.md": {"backlog/reader/sub/a.md": item()},
        "backlog/a.md": {"backlog/a.md": item()},
        "backlog/reader/x_y.md": {"backlog/reader/x_y.md": item()},
        "cli": {"backlog/cli/a.md": item()},
        "declined": {"BACKLOG.md": TIDIED["BACKLOG.md"].replace("- `reader`", "- `declined`: no\n- `reader`")},
    }
    for name, files in cases.items():
        result = run("status", repo({**TIDIED, **files}))
        faults = [line for line in result.stdout.splitlines() if line.startswith("fault:")]
        assert result.returncode == 1 and len(faults) == 1 and name in faults[0], f"{name}: {result.stdout}"


def test_status_names_the_old_form():
    text = TIDIED["BACKLOG.md"] + STRAY
    line = line_of(text, STRAY_GROUP)
    for files, expected in [
        (OLD, ["old form: BACKLOG.md", "old form: backlog/triage/reader.md", "old form: backlog/watch.md"]),
        ({**TIDIED, "BACKLOG.md": text}, [f"old form: BACKLOG.md:{line} From the writer (2026-01-07)"]),
        ({**TIDIED, "BACKLOG.md": text.replace(STRAY_GROUP, "# Another backlog")},
         [f"old form: BACKLOG.md:{line} Another backlog"]),
    ]:
        result = run("status", repo(files))
        found = [line for line in result.stdout.splitlines() if line.startswith("old form:")]
        assert result.returncode == 1 and found == expected and "fault:" not in result.stdout, result.stdout


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
    print("ok")
