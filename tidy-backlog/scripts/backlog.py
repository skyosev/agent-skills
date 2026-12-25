#!/usr/bin/env python3
"""Turn a backlog with many items in one file into one file per item.

  backlog.py scan   PROCESS_DIR ITEMS.tsv   write a row for each item and each heading of the old form,
                                            and list the text that belongs to no item
  backlog.py check  PROCESS_DIR ITEMS.tsv   refuse rows that lose text or clash, and list with "no file:"
                                            the text that no item takes and no dropped row owns; change nothing
  backlog.py apply  PROCESS_DIR ITEMS.tsv   check, write the item files, correct the links to the old
                                            backlog and remove it; then list each link that needs a hand
  backlog.py status PROCESS_DIR             count the items of each area, list the faults of the layout
                                            and what is still in the old form

PROCESS_DIR holds BACKLOG.md and backlog/. The old form is a BACKLOG.md without the heading
"## Areas", each stray that somebody added below that heading, and each file in backlog/ whose
first line is not "---".

ITEMS.tsv sits in a folder of its own in PROCESS_DIR, whose links stay as they are. Its first line
is "# commit <hash>": the line numbers are true for that commit. Every other line is a row with
these columns, and empty ones at the end can be missing:

  source   the old file
  lines    the own lines of the item, "7" or "7-9"
  target   {area}/{slug}.md, declined/{slug}.md, or - for a row that writes no file
  state    the text after "start:" or "declined:"; for the target -, "structure" or
           "done:", "covered:" or "unwanted:" with the reason
  from     the text after "from:"
  title    the heading of the new file
  others   the introduction of the item, as scan wrote it, and other lines that the item needs,
           "7,19-21"; several rows can name the same ones

check and apply read the old backlog from HEAD. So an apply that stopped can run again, and ends in
the same state. A file with any text but the old and the new one is the work of somebody else, and
is refused.
"""
import os
import re
import subprocess
import sys
from itertools import groupby, zip_longest
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tidy-docs/scripts"))
from move import LINK, URL

BACKLOG = "BACKLOG.md"
FIND = (BACKLOG, "find")
TEMPLATE = Path(__file__).resolve().parents[1] / "assets/BACKLOG.md"

HEADING = re.compile(r"(#{1,6})\s+(.*?)(?:\s+#+)?\s*")
FENCE = re.compile(r"\s*(`{3,}(?=[^`]*$)|~{3,})")
BULLET = re.compile(r"\s*[-*+]\s+")
BOLD_BULLET = re.compile(r"[-*] (?=(?:~~)?\*\*)")
BOLD = re.compile(r"(~~)?\*\*(.+?)\*\*(~~)?", re.S)
TABLE_DASHES = re.compile(r"\|[\s:|-]*-[\s:|-]*")
AREA = re.compile(r"- `([^`]+)`:")
LINE_LINK = re.compile(r"L\d")

SPAN = re.compile(r"(\d+)(?:-(\d+))?")
TARGET = re.compile(r"([a-z0-9]+(?:-[a-z0-9]+)*)/([a-z0-9]+(?:-[a-z0-9]+)*)\.md")
DROPPED = re.compile(r"structure.*|(?:done|covered|unwanted): \S.*")
FROM = re.compile(r"from: \d{4}-\d{2}-\d{2}(?!\d).*")
START = re.compile(r"start: (?:now|when \S.*|ask \S.*)")
DECLINED = re.compile(r"declined: \S.*")


def read(path):
    """The text on disk, or None when there is no such file."""
    try:
        return path.read_bytes().decode("utf-8", "surrogateescape")
    except FileNotFoundError:
        return None


def git(process, *args):
    result = subprocess.run(["git", "-C", process, *args], capture_output=True)
    if result.returncode != 0:
        sys.exit(result.stderr.decode(errors="replace").strip())
    return result.stdout.decode("utf-8", "surrogateescape")


def git_names(process, *args):
    return set(git(process, *args).split("\0")) - {""}


def changed_names(process, *args):
    # By default, git diff stores new file times in the index, and locks it while another session can commit.
    return git_names(process, "-c", "diff.autoRefreshIndex=false",
                     "diff", "--name-only", "--no-renames", "--relative", "-z", *args, "--")


class Head:
    """The files of the last commit. Only a file with another time or text on disk needs a call to git."""

    def __init__(self, process):
        self.process = process
        self.names = git_names(process, "ls-tree", "-r", "--name-only", "-z", "HEAD")
        self.changed = changed_names(process, "HEAD")

    def text(self, name):
        if name not in self.names:
            return None
        if name not in self.changed:
            return read(self.process / name)
        return git(self.process, "cat-file", "--filters", f"HEAD:./{name}")


def plain(title):
    return " ".join(title.split()).removesuffix(".")


def span(first, last):
    return str(first) if first == last else f"{first}-{last}"


def spans(numbers):
    """The line numbers as text, one span for each run without a gap."""
    runs = groupby(enumerate(sorted(numbers)), lambda pair: pair[1] - pair[0])
    return [span(run[0][1], run[-1][1]) for run in (list(group) for _, group in runs)]


def cells(row):
    found = [c.strip().replace(r"\|", "|") for c in re.split(r"(?<!\\)\|", row.strip())[1:]]
    # The bar at the end of a row is optional, and a line without a bar has no cells.
    return found[:-1] if found and not found[-1] else found


def lines_in_code(lines):
    """The numbers of the lines below the opening mark of a code fence, with its closing mark."""
    inside, opened = set(), None
    for n, line in enumerate(lines, 1):
        mark = FENCE.match(line)
        if opened:
            inside.add(n)
            if mark and mark[1].startswith(opened) and not line.strip().strip(opened[0]):
                opened = None
        elif mark:
            opened = mark[1]
    return inside


def anchors(headings):
    """The line of each heading by the anchor that GitHub gives it."""
    seen, found = {}, {}
    for n, _, heading in headings:
        text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", heading)
        text = re.sub(r"(?<!\w)_|_(?!\w)", "", text).strip().lower()
        anchor = base = re.sub(r"[^\w\- ]", "", text).replace(" ", "-")
        while anchor in seen:
            seen[base] += 1
            anchor = f"{base}-{seen[base]}"
        seen[anchor] = 0
        found[anchor] = n
    return found


class Item(NamedTuple):
    first: int
    last: int
    title: str
    in_table: bool


class Document:
    """A backlog file, with line numbers that start at 1."""

    def __init__(self, name, text):
        self.name = name
        self.lines = text.removesuffix("\n").split("\n") if text else []
        self.code = lines_in_code(self.lines)
        matches = ((n, HEADING.fullmatch(line)) for n, line in enumerate(self.lines, 1) if n not in self.code)
        self.headings = [(n, len(match[1]), match[2]) for n, match in matches if match]
        self.anchors = anchors(self.headings)
        self.areas = next((n for n, level, title in self.headings if (level, title) == (2, "Areas")), None)
        self.old_spans = self.find_old_spans()
        self.old_lines = {n for first, last in self.old_spans for n in range(first, last + 1)}

    def find_old_spans(self):
        whole = [(1, len(self.lines))]
        if self.name != BACKLOG:
            return [] if self.lines and self.lines[0].rstrip() == "---" else whole
        if self.areas is None:
            return whole
        strays, start = [], None
        for n, level, title in self.headings:
            if n <= self.areas or level > 3:
                continue
            if (level, title) == (2, "Notes"):
                if start:
                    strays.append((start, n - 1))
                start = None
            elif not start:
                start = n
        return strays + ([(start, len(self.lines))] if start else [])

    def has_text(self, n):
        return bool(self.lines[n - 1].strip())

    def trim(self, first, last):
        """The span without the empty lines at both ends, or None when it holds no text."""
        full = [n for n in range(first, last + 1) if self.has_text(n)]
        return (full[0], full[-1]) if full else None

    def is_table_head(self, n):
        """Whether the line holds the column names of a table, or the dashes below them."""
        return self.lines[n - 1].startswith("|") and any(map(TABLE_DASHES.fullmatch, self.lines[n - 1:n + 1]))

    def remarks(self, kind, numbers):
        """What to tell the agent about these lines: the place of each run, and its first line."""
        return [f"{kind}: {self.name}:{place} {self.lines[int(place.split('-')[0]) - 1].strip()}"
                for place in spans(numbers)]

    def part(self, first, last):
        trimmed = self.trim(first, last)
        return self.lines[trimmed[0] - 1:trimmed[1]] if trimmed else []

    def small_items(self, first, last, tables):
        """Each bold bullet from first to last, and each table row when tables is true."""
        found, n, in_table = [], first, False
        while n <= last:
            start, line = n, self.lines[n - 1]
            n += 1
            if start in self.code:
                continue
            if TABLE_DASHES.fullmatch(line):
                in_table = True
            elif tables and in_table and line.startswith("|"):
                if n > last or not TABLE_DASHES.fullmatch(self.lines[n - 1]):
                    found.append(Item(start, start, plain("".join(cells(line)[:1])), True))
            elif BOLD_BULLET.match(line):
                while n <= last:
                    below = self.lines[n - 1]
                    in_first_column = below[:1].strip() and n not in self.code
                    new_block = not self.has_text(n - 1) or BULLET.match(below) or HEADING.fullmatch(below)
                    if in_first_column and new_block:
                        break
                    n += 1
                _, end = self.trim(start, n - 1)
                bold = BOLD.match("\n".join(self.lines[start - 1:end]), 2)
                if bold:
                    found.append(Item(start, end, plain(bold[2]), False))
        return found


def documents_on_disk(process):
    text = read(process / BACKLOG)
    if text is None:
        sys.exit(f"{BACKLOG} is missing in {process}")
    documents = {BACKLOG: Document(BACKLOG, text)}
    for path in sorted((process / "backlog").rglob("*")):
        if path.is_file():
            name = path.relative_to(process).as_posix()
            documents[name] = Document(name, read(path))
    return documents


def scan_span(document, first, last):
    """The rows of one part in the old form, and what to tell the agent about it."""
    rows, remarks, covered = [], [], set()

    def add(start, end, *columns):
        rows.append("\t".join([document.name, span(start, end), *columns]))
        covered.update(range(start, end + 1))

    heads = [head for head in document.headings if head[1] <= 3 and first <= head[0] <= last]
    if not heads or heads[0][0] > first:
        heads.insert(0, (first - 1, 0, ""))    # the text above every heading
    ends = [n - 1 for n, _, _ in heads[1:]] + [last]
    above = ""
    for i, ((n, level, title), end) in enumerate(zip(heads, ends)):
        items = document.small_items(n + 1, end, tables=level < 3)
        if level == 3 and len(items) < 2:
            add(*document.trim(n, end), "", "", "", plain(title), above)
            continue
        if level == 3:
            place = span(*document.trim(n, end))
            remarks.append(f"group: {document.name}:{place} {plain(title)} ({len(items)} bullets)")
        section_below = i + 1 < len(heads) and heads[i + 1][1] == 3
        opening_end = items[0].first - 1 if items else end if section_below else n
        if level:
            add(*document.trim(n, opening_end), "-", "structure")
        opening = document.trim(n + 1, opening_end) if level else None
        own = span(*opening) if opening else ""
        if level < 3:
            above = own if level == 2 else ""
        others = ",".join(filter(None, [above, own])) if level == 3 else own
        for item in items:
            add(item.first, item.last, "", "", "", item.title, "" if item.in_table else others)
        loose = [k for k in range(n + 1, end + 1) if k not in covered and document.has_text(k)]
        remarks += document.remarks("no item", loose)
    return rows, remarks


def scan(process, tsv):
    rows, remarks = [f"# commit {git(process, 'rev-parse', 'HEAD').strip()}"], []
    for document in documents_on_disk(process).values():
        for first, last in document.old_spans:
            found, said = scan_span(document, first, last)
            rows += found
            remarks += said
    try:
        with open(tsv, "x", errors="surrogateescape") as f:
            f.write("\n".join(rows) + "\n")
    except FileExistsError:
        sys.exit(f"{tsv} exists already, and its rows can be filled")
    for remark in remarks:
        print(remark)


class Row(NamedTuple):
    place: str
    source: str
    first: int
    last: int
    target: str
    state: str
    origin: str
    title: str
    others: list

    @property
    def lines(self):
        """The numbers of its own lines, and of the other lines that it names."""
        return [n for first, last in [(self.first, self.last), *self.others] for n in range(first, last + 1)]

    @property
    def path(self):
        """The file that the row writes, or None."""
        return None if self.target == "-" else f"backlog/{self.target}"

    @property
    def declined(self):
        return self.target.startswith("declined/")


def refuse(errors):
    if errors:
        sys.exit("\n".join(errors))


def parse_span(text):
    match = SPAN.fullmatch(text)
    if not match:
        return None
    first, last = int(match[1]), int(match[2] or match[1])
    return (first, last) if first <= last else None


def read_rows(tsv):
    """The commit of the first line, and the rows."""
    head, *lines = Path(tsv).read_text(errors="surrogateescape").split("\n")
    commit = re.fullmatch(r"# commit ([0-9a-f]{7,64})", head.strip())
    if not commit:
        sys.exit(f"{tsv.name}:1: the first line must be: # commit <hash>")
    rows, errors = [], []
    for n, line in enumerate(lines, 2):
        if not line.strip():
            continue
        place = f"{tsv.name}:{n}"
        columns = [column.strip() for column in line.split("\t")]
        columns += [""] * (7 - len(columns))
        source, own, target, state, origin, title, others = columns[:7]
        own = parse_span(own)
        others = [parse_span(part) for part in others.split(",")] if others else []
        if any(columns[7:]):
            errors.append(f"{place}: more than seven columns")
        elif not own or None in others:
            errors.append(f"{place}: lines are written as 7 or 7-9, and other lines as 7,19-21")
        else:
            rows.append(Row(place, source, *own, target, state, origin, title, others))
    refuse(errors)
    return commit[1], rows


def header_fault(text, declined):
    """What is wrong with the header of an item file, or None."""
    lines = text.split("\n")
    state, form = START, "start: now | when <event> | ask <question>"
    if declined:
        state, form = DECLINED, "declined: <reason>"
    head = lines[1:3]
    if [lines[0], *lines[3:4]] != ["---", "---"] or not any(
            state.fullmatch(a) and FROM.fullmatch(b) for a, b in (head, head[::-1])):
        return f"the header must be ---, '{form}', 'from: YYYY-MM-DD…' and ---, not {lines[:4]}"
    for n, line in enumerate(lines[4:], 5):
        if line.startswith(("start:", "from:", "declined:")):
            return f"a line below the header begins with {line.split(':')[0]}: (line {n} of the item file)"
    return None


def own_text(row, document):
    """The own lines of an item without the marks of the old form.
    The title stays when the row has another one, or when its sentence runs on."""
    start, end = document.trim(row.first, row.last)
    first, below = document.lines[start - 1], document.lines[start:end]
    heading, bullet = HEADING.fullmatch(first), BULLET.match(first)
    if heading:
        text = "\n".join(document.part(start + 1, end))
        return text if plain(heading[2]) == plain(row.title) else f"{heading[2]}\n\n{text}"
    if bullet:
        width = len(bullet[0])
        text = "\n".join([first[width:], *(re.sub(rf"^ {{0,{width}}}", "", line) for line in below)])
        bold = BOLD.match(text)
        if not bold or plain(bold[2]) != plain(row.title):
            return text
        rest = text[bold.end():]
        ends_sentence = bold[2].rstrip("~").endswith((".", "?", "!", ":"))
        if not ends_sentence and rest.partition("\n")[0].strip():
            return text
        still_struck = "~~" if bold[1] and not bold[3] else ""
        return still_struck + rest.lstrip(" ")
    dashes = next((n for n in range(start - 1, 1, -1) if TABLE_DASHES.fullmatch(document.lines[n - 1])), None)
    if first.startswith("|") and dashes:
        names = cells(document.lines[dashes - 2])
        pairs = zip_longest(names, cells(first), fillvalue="")
        return "\n\n".join([*(f"**{name}:** {cell}" if name else cell for name, cell in pairs if cell), *below])
    return "\n".join([first, *below])


def item_text(row, document):
    other = {place: "\n".join(document.part(*place)) for place in row.others}
    parts = [
        f"---\n{'declined' if row.declined else 'start'}: {row.state}\nfrom: {row.origin}\n---",
        f"# {row.title}",
        *(text for (first, _), text in other.items() if first < row.first),
        own_text(row, document),
        *(text for (first, _), text in other.items() if first >= row.first),
    ]
    return "\n\n".join(part.strip("\n") for part in parts if part.strip()) + "\n"


class Links:
    """Where the links to the old backlog go."""

    def __init__(self, process, documents, owners):
        self.process = process
        self.documents = documents
        self.owners = owners

    def destination(self, name, fragment):
        """The new (file, fragment) of a link, or None when only a person can tell."""
        document = self.documents.get(name)
        if not document:
            return name, fragment
        if not fragment or LINE_LINK.match(fragment):
            return (name, fragment) if name == BACKLOG else FIND
        line = document.anchors.get(fragment)
        if line and line not in document.old_lines:
            return name, fragment
        row = self.owners.get((name, line))
        if row and row.path:
            return row.path, ""
        return FIND if row and row.state.startswith("structure") else None

    def correct(self, text, source, dest):
        """The text of source as the text of dest, and (line, target) of each link that needs a hand."""
        by_hand = []

        def corrected(match):
            path, _, fragment = match[2].partition("#")
            if URL.match(path) or path.startswith("/"):
                return match[0]
            name = os.path.relpath(self.process / Path(source).parent / path, self.process) if path else source
            old = (name, fragment)
            new = self.destination(*old)
            target = match[2]
            stays = source == dest and new in (None, old)
            unknown_heading = not new and not path
            if not stays and not unknown_heading:
                name, fragment = new or old
                target = os.path.relpath(self.process / name, (self.process / dest).parent)
                if path.endswith("/"):
                    target += "/"
                if fragment:
                    target += f"#{fragment}"
            if not new:
                by_hand.append((text.count("\n", 0, match.start(2)) + 1, target))
            return match[1] + target

        return LINK.sub(corrected, text), by_hand


def check_lines(rows, old):
    """Each fault in the lines that the rows name, and the row that owns each line."""
    errors, owners, named = [], {}, set()
    for row in rows:
        document = old.get(row.source)
        if not document:
            errors.append(f"{row.place}: {row.source} is no file of the old form")
            continue
        own = range(row.first, row.last + 1)
        outside = next((n for n in row.lines if n not in document.old_lines), None)
        if outside is not None:
            errors.append(f"{row.place}: {row.source} has no line {outside} in the old form")
            continue
        if row.path and not document.trim(row.first, row.last):
            errors.append(f"{row.place}: {row.source}:{span(row.first, row.last)} holds no text")
        taken = next((n for n in own if (row.source, n) in owners), None)
        if taken:
            errors.append(f"{row.place}: line {taken} of {row.source} belongs to {owners[row.source, taken].place}")
        owners.update(((row.source, n), row) for n in own)
        named.update((row.source, n) for n in row.lines)
    for name, document in old.items():
        loose = [n for n in document.old_lines if document.has_text(n) and (name, n) not in named]
        errors += [f"{name}:{place}: no row names this text" for place in spans(loose)]
    return errors, owners


def check_targets(rows):
    errors, slugs = [], {}
    for row in rows:
        if not row.path:
            if not DROPPED.fullmatch(row.state):
                errors.append(f"{row.place}: a row with the target - says structure, or done:, covered: or unwanted: "
                              "with the reason")
            continue
        target = TARGET.fullmatch(row.target)
        if not target:
            errors.append(f"{row.place}: the target {row.target!r} is not {{area}}/{{slug}}.md in kebab-case, or -")
            continue
        if not row.title:
            errors.append(f"{row.place}: the title is empty")
        other = slugs.setdefault(target[2], row)
        if other is not row:
            errors.append(f"{row.place}: {other.place} has the slug {target[2]} too")
    return errors


def plan(process, tsv):
    """The new text of each path that a tidy changes, None for a deletion, and the links that need a hand.
    Then the rows, and the old files by name. Exits with everything that is wrong."""
    if process not in tsv.parents:
        sys.exit("put ITEMS.tsv in a folder in PROCESS_DIR, beside the plan")
    commit, rows = read_rows(tsv)
    head = Head(process)
    on_disk = documents_on_disk(process)
    documents = {name: Document(name, head.text(name)) for name in sorted(head.names)
                 if name == BACKLOG or name.startswith("backlog/")}
    errors = [f"{name} is not in commit {commit}" for name, document in on_disk.items()
              if name not in documents and (document.old_spans or name == BACKLOG)]
    refuse(errors)
    old = {name: document for name, document in documents.items() if document.old_spans}
    since = changed_names(process, commit, "HEAD")
    errors += [f"{name} is not the same as in commit {commit}" for name in old if name in since]
    faults, owners = check_lines(rows, old)
    refuse(errors + faults + check_targets(rows))

    links = Links(process, {BACKLOG: documents[BACKLOG], **old}, owners)
    changes, by_hand = {}, []

    def change(name, text, source=None):
        changes[name], found = links.correct(text, source or name, name)
        by_hand.extend(f"{name}:{line}: {target}" for line, target in found)

    for row in rows:
        if row.path:
            change(row.path, item_text(row, old[row.source]), row.source)
            fault = header_fault(changes[row.path], row.declined)
            if fault:
                errors.append(f"{row.place}: {fault}")
    targets = {Path(name).name: name for name in changes}
    for name, document in on_disk.items():
        target = targets.get(Path(name).name)
        if document.old_spans or not target:
            continue
        # A file at the target that differs from HEAD is what a stopped apply wrote, or a change of it.
        committed = read(process / name) == head.text(name)
        if name != target or committed and head.text(name) != changes[name]:
            errors.append(f"{name} has the slug of a row already")

    run = tsv.parent.relative_to(process).as_posix() + "/"
    for name in sorted(git_names(process, "ls-files", "-z", "--cached", "--others", "--exclude-standard")):
        path = process / name
        if (not name.endswith(".md") or name.startswith(run) or name == BACKLOG or name in old or name in changes
                or path.is_symlink() or not path.is_file()):
            continue
        before, now = head.text(name), read(path)
        to_correct = {text for text in {before, now} - {None} if links.correct(text, name, name) != (text, [])}
        if before in to_correct:
            change(name, before)
        elif to_correct:
            errors.append(f"{name} has a link to correct, and a change without a commit")

    backlog = documents[BACKLOG]
    if backlog.areas is None:
        changes[BACKLOG] = read(TEMPLATE)
    elif BACKLOG in old:
        kept = "\n".join(line for n, line in enumerate(backlog.lines, 1) if n not in backlog.old_lines)
        change(BACKLOG, kept.rstrip("\n") + "\n")
    else:
        change(BACKLOG, head.text(BACKLOG))
    changes.update((name, None) for name in old if name not in changes)

    staged = changed_names(process, "--cached", "HEAD")
    for name, text in changes.items():
        if name in staged or read(process / name) not in (head.text(name), text):
            errors.append(f"{name} has a change without a commit")
        if re.search(r'["\r\n]', name):
            errors.append(f"{name!r}: a path with a quote or a line break does not fit the list for the commit")
    refuse(errors)
    return changes, by_hand, rows, old


def check(process, tsv):
    *_, rows, old = plan(process, tsv)
    for name, document in old.items():
        headings = {n for n, _, _ in document.headings}
        own_rows = [row for row in rows if row.source == name]
        dropped = {n for row in own_rows if not row.path and not row.state.startswith("structure")
                   for n in range(row.first, row.last + 1)}
        taken = {n for row in own_rows if row.path for n in row.lines}
        loose = [n for n in document.old_lines - dropped - taken - headings
                 if document.has_text(n) and not document.is_table_head(n)]
        for remark in document.remarks("no file", loose):
            print(remark)


def apply(process, tsv):
    changes, by_hand, *_ = plan(process, tsv)
    for name in changes:
        print(f"file: {name}")
    sys.stdout.flush()
    half_written = tsv.with_name("apply.part")
    for name, text in changes.items():
        path = process / name
        if text is None:
            path.unlink(missing_ok=True)
            try:
                os.removedirs(path.parent)
            except OSError:
                pass    # the folder holds other files, or is gone
        elif read(path) != text:
            path.parent.mkdir(parents=True, exist_ok=True)
            half_written.write_bytes(text.encode("utf-8", "surrogateescape"))
            os.replace(half_written, path)
    for link in by_hand:
        print(f"link: {link}")
    print("done")


def status(process):
    """Print the state of the backlog, and return whether it has a fault or something in the old form."""
    documents = documents_on_disk(process)
    backlog = documents[BACKLOG]
    listed = []
    if backlog.areas:
        end = next((n for n, _, _ in backlog.headings if n > backlog.areas), len(backlog.lines) + 1)
        listed = [match[1] for match in map(AREA.match, backlog.lines[backlog.areas:end - 1]) if match]
    areas = {area: [] for area in listed if area != "declined"}
    faults = [f"{BACKLOG}: declined is no area"] if "declined" in listed else []
    old_form, slugs, declined = [], {}, 0
    if backlog.areas:
        titles = {n: title for n, _, title in backlog.headings}
        old_form += [f"{BACKLOG}:{first} {titles[first]}" for first, _ in backlog.old_spans]
    for name, document in documents.items():
        if document.old_spans:
            if name != BACKLOG or not backlog.areas:
                old_form.append(name)
            continue
        if name == BACKLOG:
            continue
        slugs.setdefault(Path(name).name, []).append(name)
        target = TARGET.fullmatch(name.removeprefix("backlog/"))
        if not target:
            faults.append(f"{name} is not backlog/{{area}}/{{slug}}.md in kebab-case")
            continue
        area = target[1]
        fault = header_fault("\n".join(document.lines), area == "declined")
        if fault:
            faults.append(f"{name}: {fault}")
        if area == "declined":
            declined += 1
            continue
        found = areas.setdefault(area, [])
        if not fault:
            header = dict(line.split(": ", 1) for line in document.lines[1:3])
            found.append((header["start"].split()[0], header["from"][:10]))
    if backlog.areas:
        faults += [f"backlog/{area}/ has no line in {BACKLOG}" for area in areas if area not in listed]
    faults += [f"one slug in {' and '.join(names)}" for names in slugs.values() if len(names) > 1]

    width = max(map(len, [*areas, "declined"]))
    print(f"{'area':{width}}  now  when  ask  oldest from")
    for area, found in sorted(areas.items()):
        now, when, ask = (sum(state == word for state, _ in found) for word in ("now", "when", "ask"))
        oldest = min((date for _, date in found), default="-")
        print(f"{area:{width}}  {now:3}  {when:4}  {ask:3}  {oldest}")
    print(f"declined {declined}")
    for fault in faults:
        print(f"fault: {fault}")
    for name in old_form:
        print(f"old form: {name}")
    return bool(faults or old_form)


def main(argv):
    sys.stdout.reconfigure(errors="surrogateescape")
    commands = {"scan": scan, "check": check, "apply": apply}
    if len(argv) == 3 and argv[1] == "status":
        sys.exit(status(Path(argv[2]).resolve()))
    if len(argv) != 4 or argv[1] not in commands:
        sys.exit(__doc__)
    commands[argv[1]](Path(argv[2]).resolve(), Path(argv[3]).resolve())


if __name__ == "__main__":
    main(sys.argv)
