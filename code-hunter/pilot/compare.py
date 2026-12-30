"""Compare hunter reports across setups and runs.

    python3 code-hunter/pilot/compare.py S=<dir> W=<dir> [--within PREFIX ...] [--tol 3] [--marks FILE ...] [--out FILE]
    python3 code-hunter/pilot/compare.py --selftest

Each setup dir holds one sub-dir per run, with the report.md and result.json that pilot.sh writes. A finding's anchor is
its first location: in a report of finding blocks ("### #<n> · … · <Category>"), the block's **Location:** line; in a
Findings table, the row's Location or Locations cell, by the table's last header row. The anchor is the location's first
word, as path and line; its line is 0 when the word has no line part ("a.go (deleted)", a bare "a.go"). A table with no
Location column takes the first file:line of the row. Neither reader takes a line from the evidence. A run dir without a
report.md is skipped. Findings in one file are one site across runs, whatever their category (two runs can file one
defect under two categories), when their lines are at most --tol apart, or when neither has a line. A finding without a
line and one with a line are never one site. --within keeps only findings whose anchor file starts with one of the
prefixes (the premise test compares only the subset's findings). Prints a runs table, rows per category, and a site
matrix; writes the sites that only one setup found to --out, for review.

--marks scores each run against findings that were judged by hand: how many of the real defects it found, how many wrong
ones it reported, and how many of its sites have no mark. A marks file has one "## <path>:<line>" heading per site, and
under it a line that starts with "**Proposed mark: real" or "**Corrected mark after review: wrong"; the last one counts.
A site that repeats the defect of another marked site, such as the same false sentence on a second function, also has a
line that starts with "**Same defect as <path>:<line>". The two count as one defect, and a run finds it at either site.
The marks hold for the fixture commit they were made on, so score only runs on that commit. A mark counts for its site,
whatever category a run filed it under.
"""
import argparse, json, pathlib, re, sys

ANCHOR = re.compile(r"([\w./@+-]+\.\w+):(\d+)")
MARKED_SITE = re.compile(r"^## (\S+):(\d+)$")
MARK = re.compile(r"^\*\*\w+ mark[^:]*: (real|wrong)\b")
SAME_DEFECT = re.compile(r"^\*\*Same defect as (\S+):(\d+)\b")
LINE_PART = re.compile(r":(\d+)[^/.A-Za-z]*$")
CELL = re.compile(r"(?<!\\)\|")
COMPLETED = re.compile(r"Audit completed:\s*(\d+)")
FINDING = re.compile(r"^### #\d+ · .* · (.+)$")


def anchor(location):
    """(path, line) of a location's first word; line 0 when the word has no line part."""
    words = location.replace("*", "").replace("`", "").replace("Location:", "", 1).split()
    word = words[0].rstrip(",") if words else ""
    m = LINE_PART.search(word)
    if not m:
        return word, 0
    return word[: m.start()], int(m.group(1))


def parse(text):
    """Findings of a report: (category, file, line, text), from table rows or from finding blocks."""
    rows, category, in_findings, block, location_column = [], None, False, False, None
    for line in text.splitlines():
        if line.startswith("## "):
            in_findings = line.strip() == "## Findings"
            category = None
        elif in_findings and line.startswith("### "):
            m = FINDING.match(line.strip())
            block = bool(m)
            category = m.group(1).strip() if m else line[4:].strip()
            location_column = None
        elif in_findings and block and line.startswith("**Location:**"):
            rows.append((category, *anchor(line), line.strip()))
            block = False
        elif in_findings and category and line.startswith("|"):
            cells = [c.strip() for c in CELL.split(line)]
            if len(cells) < 4 or set(cells[1]) <= set("-: "):
                continue
            if cells[1] == "#":
                names = [c for c in cells if c in ("Location", "Locations")]
                location_column = cells.index(names[0]) if names else None
                continue
            if location_column is not None:
                rows.append((category, *anchor(cells[location_column]), line.strip()))
                continue
            m = ANCHOR.search(line)
            rows.append((category, m.group(1) if m else cells[2], int(m.group(2)) if m else 0, line.strip()))
    return rows


def load(setup_dir):
    runs = {}
    for d in sorted(p for p in pathlib.Path(setup_dir).iterdir() if p.is_dir()):
        report, result = d / "report.md", d / "result.json"
        if not report.exists():
            print(f"warning: {d}: no report.md, run skipped", file=sys.stderr)
            continue
        text = report.read_text()
        res = json.loads(result.read_text()) if result.exists() and result.stat().st_size else {}
        rows = parse(text)
        m = COMPLETED.search(text)
        if m and int(m.group(1)) != len(rows):
            print(f"warning: {report}: Audit completed {m.group(1)}, parsed {len(rows)} rows", file=sys.stderr)
        runs[d.name] = {"rows": rows, "result": res}
    return runs


def read_marks(text):
    """Marks of a marks file: {site: ("real" or "wrong", defect)}. A site is a (path, line), and its defect is the site
    that its "Same defect as" line names, or else the site itself. A site's last mark counts: a correction follows the
    proposal."""
    marks, repeats, site = {}, {}, None
    for line in text.splitlines():
        if line.startswith("## "):
            m = MARKED_SITE.match(line)
            site = (m.group(1), int(m.group(2))) if m else None
        elif site and (m := MARK.match(line)):
            marks[site] = m.group(1)
        elif site and (m := SAME_DEFECT.match(line)):
            repeats[site] = (m.group(1), int(m.group(2)))
    return {site: (mark, repeats.get(site, site)) for site, mark in marks.items()}


def same_site(a, b, tol):
    """a, b: (path, line). An anchor without a line (0) and one with a line are never one site."""
    return a[0] == b[0] and (a[1] == 0) == (b[1] == 0) and abs(a[1] - b[1]) <= tol


def cluster(findings, tol):
    """findings: (setup, run, category, file, line, text). Returns lists of findings at the same site."""
    groups = []
    for f in sorted(findings, key=lambda f: (f[3], f[4])):
        if groups and same_site(groups[-1][0][3:5], f[3:5], tol):
            groups[-1].append(f)
        else:
            groups.append([f])
    return groups


def score(cols, groups, marks, tol):
    """Lines that score each run (setup, run) of cols against the marks."""
    def marked_defect(finding):
        near = [site for site in marks if same_site(site, finding[3:5], tol)]
        return marks[min(near, key=lambda site: abs(site[1] - finding[4]))][1] if near else None

    names = lambda sites: ", ".join(f"{path}:{line}" for path, line in sites) or "none"
    real = {defect for mark, defect in marks.values() if mark == "real"}
    out = ["| Setup | Run | Real defects found | Wrong | Unmarked |", "|---|---|---|---|---|"]
    found, unmarked = set(), set()
    for col in cols:
        hits, unmarked_in_run = set(), set()
        for g in groups:
            defects = {marked_defect(f) for f in g if f[:2] == col}
            hits |= defects - {None}
            if defects == {None}:
                unmarked_in_run.add(g[0][3:5])
        out.append(f"| {col[0]} | {col[1]} | {len(hits & real)} of {len(real)} | {len(hits - real)} | {len(unmarked_in_run)} |")
        found |= hits
        unmarked |= unmarked_in_run
    return out + ["", f"Real defects that no run found: {names(sorted(real - found))}", "",
                  f"Sites without a mark: {names(sorted(unmarked))}"]


def report(setups, within, tol, marks):
    in_scope = lambda path: not within or any(path.startswith(p) for p in within)
    out = ["| Setup | Run | Rows | Rows kept | Cost USD | Minutes | Turns | Output tokens | Denials |", "|---|---|---|---|---|---|---|---|---|"]
    findings = []
    for name, runs in setups.items():
        for run, data in runs.items():
            res, kept = data["result"], [r for r in data["rows"] if in_scope(r[1])]
            findings += [(name, run, *r) for r in kept]
            usage = res.get("usage") or {}
            out.append(f"| {name} | {run} | {len(data['rows'])} | {len(kept)} | {res.get('total_cost_usd', 0):.2f} | "
                       f"{res.get('duration_ms', 0) / 60000:.1f} | {res.get('num_turns', '')} | "
                       f"{usage.get('output_tokens', '')} | {len(res.get('permission_denials') or [])} |")
    names = list(setups)
    out += ["", "| Category | " + " | ".join(f"{n}: rows per run" for n in names) + " |", "|---|" + "---|" * len(names)]
    for cat in sorted({f[2] for f in findings}):
        out.append(f"| {cat} | " + " | ".join(" / ".join(str(sum(1 for f in findings if f[:3] == (n, run, cat)))
                                                    for run in setups[n]) for n in names) + " |")
    cols = [(n, run) for n in names for run in setups[n]]
    out += ["", "| Site | " + " | ".join(n + run for n, run in cols) + " | Categories |", "|---|" + "---|" * (len(cols) + 1)]
    groups = cluster(findings, tol)
    for g in groups:
        have = {f[:2] for f in g}
        out.append(f"| {g[0][3]}:{g[0][4]} | " + " | ".join("x" if c in have else "" for c in cols) +
                   f" | {', '.join(sorted({f[2] for f in g}))} |")
    out.append("| sites per run | " + " | ".join(str(sum(1 for g in groups if c in {f[:2] for f in g})) for c in cols) + " | |")
    if marks:
        out += ["", *score(cols, groups, {site: mark for site, mark in marks.items() if in_scope(site[0])}, tol)]
    return "\n".join(out), [g for g in groups if len({f[0] for f in g}) == 1]


def disagreements(only, setups):
    lines = ["# Sites that only one setup found", ""]
    for g in only:
        name, runs = g[0][0], sorted({f[1] for f in g})
        lines += [f"## {g[0][3]}:{g[0][4]}", "", f"Found by {name}, runs {', '.join(runs)} of {len(setups[name])}.", ""]
        for cat in sorted({f[2] for f in g}):
            lines += [f"{cat}:", "", next(f[5] for f in g if f[2] == cat)[:600], ""]
    return "\n".join(lines)


def selftest():
    a = "## Scope\n- Audit completed: 2 findings\n\n## Findings\n\n### Magic Numbers\n\n| # | Location | Value |\n|---|---|---|\n" \
        "| 1 | `internal/a.go:10` | `x \\| y` |\n| 2 | internal/b.go:5, internal/c.go:7 | 3 |\n| 3 | Dockerfile:12 | 1 |\n\n### Coexisting Generations\n\n" \
        "| # | Concern | Strata |\n|---|---|---|\n| 1 | HTTP | `lib/old.go:3` and `lib/new.go:8` |\n\n## Recommendations\n| 1 | z.go:1 |\n"
    rows = parse(a)
    assert [(r[0], r[1], r[2]) for r in rows] == [("Magic Numbers", "internal/a.go", 10), ("Magic Numbers", "internal/b.go", 5), ("Magic Numbers", "Dockerfile", 12),
                                                ("Coexisting Generations", "lib/old.go", 3)], rows
    fs = [("S", "1", "M", "a.go", 10, ""), ("W", "1", "M", "a.go", 12, ""), ("W", "1", "M", "a.go", 20, ""), ("S", "1", "N", "a.go", 10, ""),
          ("S", "1", "M", "b.go", 11, "")]
    b = "## Findings\n\n### #1 · High severity · Low impact · Dead Code Paths\n\n**Location:** `src/a.ts:4`, `src/b.ts:9`\n\n" \
        "~~~ts\n// src/z.ts:1\n~~~\n\n### #2 · Low severity · Low impact · Over-Parameterized APIs\n\n**Location:** lib/c.ts:7\n\n" \
        "## Recommendations (Priority Order)\n\n**Location:** z.ts:1\n"
    assert [(r[0], r[1], r[2]) for r in parse(b)] == [("Dead Code Paths", "src/a.ts", 4), ("Over-Parameterized APIs", "lib/c.ts", 7)], parse(b)
    assert [len(g) for g in cluster(fs, 3)] == [3, 1, 1]  # one site whatever the category; another file is another site

    deleted_row = "## Findings\n\n### Weakened Assertions\n\n" \
        "| # | Location | Test | Kind | Accepted Defect | … |\n|---|---|---|---|---|---|\n" \
        "| 2 | auth_test.go (deleted) | … | ErrorIs(err, ErrForbidden) at merge base auth_test.go:31 | … | … |\n"
    deleted_block = "## Findings\n\n### #1 · High severity · Low impact · Weakened Assertions\n\n" \
        "**Location:** `auth_test.go (deleted)`\n"
    from_row, from_block = parse(deleted_row), parse(deleted_block)
    assert [r[:3] for r in from_row] == [("Weakened Assertions", "auth_test.go", 0)], from_row
    assert [r[:3] for r in from_block] == [("Weakened Assertions", "auth_test.go", 0)], from_block
    findings = lambda rows: [("S", str(i), *r) for i, r in enumerate(rows)]
    assert len(cluster(findings(from_row + from_block), 3)) == 1

    def block(location):
        return f"## Findings\n\n### #1 · Low severity · Low impact · Dead Code Paths\n\n**Location:** {location}\n"

    two_deleted = parse(block("`a_test.go (deleted)`")) + parse(block("`b_test.go (deleted)`"))
    assert len(cluster(findings(two_deleted), 3)) == 2
    bare_and_lined = [("S", "1", "M", "worker_test.go", 0, ""), ("W", "1", "M", "worker_test.go", 2, "")]
    assert len(cluster(bare_and_lined, 3)) == 2  # a finding without a line is a site of its own
    assert parse(block("`vertexclaude.go:87-88`"))[0][1:3] == ("vertexclaude.go", 87)
    anchor_inputs = [  # the anchor's inputs of the plan's Task 1, Step 2, as (location, path, line)
        ("`a.go:12`", "a.go", 12), ("`a.go:87-88`", "a.go", 87), ("`a.go:12:5`", "a.go", 12),
        ("`a.go:12 (removed: f)`", "a.go", 12), ("`a.go:12;` `b.go:3`", "a.go", 12), ("`a.go:12–15`", "a.go", 12),
        ("`a.go:12,15,20`", "a.go", 12), ("`a.go (deleted)`", "a.go", 0), ("`a.go`", "a.go", 0),
        ("`src/api,v2/h.go:12`, `x.go:3`", "src/api,v2/h.go", 12), ("`src/v:2/f.go:12`", "src/v:2/f.go", 12),
        ("`notes:2024.md:7`", "notes:2024.md", 7), ("`notes:2024.md (deleted)`", "notes:2024.md", 0),
        ("`gen/部署.yaml:1`", "gen/部署.yaml", 1),
    ]
    for location, path, line in anchor_inputs:
        assert parse(block(location))[0][1:3] == (path, line), (location, parse(block(location)))
    line_and_column = parse(block("`a.go:12`")) + parse(block("`a.go:12:5`"))
    assert len(cluster(findings(line_and_column), 3)) == 1
    locations_column = "## Findings\n\n### Test Setup Duplication\n\n" \
        "| # | Pattern | Locations | Severity | Impact | Action |\n|---|---|---|---|---|---|\n" \
        "| 1 | Same order builder | order_test.go:12, invoice_test.go:9 | Low | Low | x.go:1 |\n"
    from_locations = parse(locations_column)
    assert [r[:3] for r in from_locations] == [("Test Setup Duplication", "order_test.go", 12)], from_locations

    marks_file = "# Marks\n\n## a.go:10\n\n**Proposed mark: real.** It holds.\n\n**Corrected mark after review: wrong. It does not.**\n\n" \
        "## b.go:5\n\n**Proposed mark: real.** It holds.\n\n## c.go:7\n\n**Proposed mark: real.** It holds.\n\n" \
        "## c.go:40\n\n**Proposed mark: real.** It holds.\n\n**Same defect as b.go:5.**\n\n" \
        "## lib/d.go:3\n\n**Proposed mark: real.** It holds.\n\n## Totals\n\n**Final mark: wrong.** Not a site.\n"
    marks = read_marks(marks_file)
    assert marks == {("a.go", 10): ("wrong", ("a.go", 10)), ("b.go", 5): ("real", ("b.go", 5)), ("c.go", 7): ("real", ("c.go", 7)),
                     ("c.go", 40): ("real", ("b.go", 5)), ("lib/d.go", 3): ("real", ("lib/d.go", 3))}, marks
    run = lambda *rows: {"rows": [("M", path, line, "") for path, line in rows], "result": {}}
    runs = {"1": run(("a.go", 12), ("b.go", 5), ("b.go", 6), ("b.go", 30), ("c.go", 0), ("c.go", 40)), "2": run(), "3": run(("c.go", 40))}
    table, _ = report({"S": runs}, ["a.go", "b.go", "c.go"], 3, marks)
    # b.go:5 and :6 are one site, and c.go:40 repeats its defect; c.go without a line is not c.go:7
    assert "| S | 1 | 1 of 2 | 1 | 2 |" in table, table
    assert "| S | 2 | 0 of 2 | 0 | 0 |" in table, table
    assert "| S | 3 | 1 of 2 | 0 | 0 |" in table, table  # the repeat alone still finds the defect
    assert "Real defects that no run found: c.go:7\n" in table, table  # lib/ is outside --within
    assert table.endswith("Sites without a mark: b.go:30, c.go:0"), table
    print("selftest ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["--selftest"]:
        selftest()
        sys.exit()
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("setups", nargs="+", metavar="NAME=DIR")
    p.add_argument("--within", action="append", default=[])
    p.add_argument("--tol", type=int, default=3)
    p.add_argument("--marks", action="append", default=[], metavar="FILE")
    p.add_argument("--out", default="disagreements.md")
    args = p.parse_args()
    marks = {}
    for path in args.marks:
        in_file = read_marks(pathlib.Path(path).read_text())
        if not in_file:
            p.error(f"no marks in {path}")
        marks |= in_file
    for (path, line), (mark, defect) in marks.items():
        if marks.get(defect) != (mark, defect):
            p.error(f"{path}:{line} repeats {defect[0]}:{defect[1]}, which must have a mark of its own, also {mark}")
    setups = {s.split("=", 1)[0]: load(s.split("=", 1)[1]) for s in args.setups}
    table, only = report(setups, args.within, args.tol, marks)
    print(table)
    pathlib.Path(args.out).write_text(disagreements(only, setups))
    print(f"\n{len(only)} sites found by one setup only -> {args.out}")
