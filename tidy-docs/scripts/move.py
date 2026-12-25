#!/usr/bin/env python3
"""Move documents and keep the links between them working.

  move.py plan  ROOT MOVES.tsv   list the files whose links the moves change; change nothing
  move.py apply ROOT MOVES.tsv   rewrite those links, move the files and folders, then
                                 list each link that pointed to a file before and now does not

MOVES.tsv holds one move per line, "old<TAB>new", both relative to ROOT.
A folder moves with everything in it. No source may lie inside another source,
and a target must not exist yet: to merge folders, move files one by one.
MOVES.tsv sits in a folder of its own, beside the plan that lists the moves:
the files of that folder keep the old paths they name.

Links: every markdown link target, [text](target), that is a relative path or
an absolute path. Mentions: a moved path written as text, ROOT-relative
(`docs/process/specs/x`), absolute, or under ~. The walk covers ROOT and every nested
repository under it.
"""
import os
import re
import sys
from pathlib import Path

LINK = re.compile(r"(\]\(\s*<?)([^)\s>]+)")
URL = re.compile(r"^[a-z][a-z0-9+.-]*:", re.I)
SKIP_DIRS = {".git", "node_modules", ".venv", "vendor"}


def md_files(root, skip=None):
    for dirpath, dirs, files in os.walk(root):
        if Path(dirpath) == skip:
            dirs.clear()
            continue
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for name in files:
            if name.endswith(".md"):
                yield Path(dirpath, name).relative_to(root).as_posix()


def inside(path, folder):
    return path == folder or path.startswith(folder + "/")


def read_moves(root, tsv):
    moves = []
    for n, line in enumerate(Path(tsv).read_text().splitlines(), 1):
        if line.strip():
            old, new = (part.strip().strip("/") for part in line.split("\t"))
            moves.append((old, new, n))
    sources = [old for old, _, _ in moves]
    landing = {}
    for old, new, n in moves:
        if not (root / old).exists():
            sys.exit(f"line {n}: {old} does not exist")
        if (root / new).exists():
            sys.exit(f"line {n}: {new} exists already")
        if any(other != old and inside(old, other) for other in sources):
            sys.exit(f"line {n}: {old} lies inside another source")
        files = [root / old] if (root / old).is_file() else (root / old).rglob("*")
        for f in files:
            dest = new + f.relative_to(root).as_posix()[len(old):]
            if dest in landing:
                sys.exit(f"line {n}: {dest} is also the target of {landing[dest]}")
            landing[dest] = old
    return [(old, new) for old, new, _ in moves]


def moved(path, moves):
    for old, new in sorted(moves, key=lambda m: -len(m[0])):
        if inside(path, old):
            return new + path[len(old):]
    return path


def relative_to_root(root, path):
    try:
        return path.relative_to(root).as_posix()
    except ValueError:
        return None


def rewrite(root, source, text, moves, bases):
    new_source = moved(source, moves)

    def relink(match):
        path, hash_, fragment = match.group(2).partition("#")
        if not path or URL.match(path):
            return match.group(0)
        absolute = path.startswith("/")
        old_target = Path(os.path.normpath(path if absolute else root / Path(source).parent / path))
        rel = relative_to_root(root, old_target)
        new_target = root / moved(rel, moves) if rel is not None else old_target
        if absolute:
            new_path = new_target.as_posix()
        else:
            new_path = Path(os.path.relpath(new_target, root / Path(new_source).parent)).as_posix()
        if path.endswith("/"):
            new_path += "/"
        if os.path.normpath(new_path) == os.path.normpath(path):
            return match.group(0)
        return match.group(1) + new_path + hash_ + fragment

    text = LINK.sub(relink, text)
    for old, new in sorted(moves, key=lambda m: -len(m[0])):
        # A one-word path such as `plans` counts only when a path follows it.
        follow = r"(?=/)" if "/" not in old else r"(?=[/\s`)\]'\"#:,;]|\.(?:\s|$)|$)"
        for base in bases:
            start = re.escape(base) if base else r"(?<![\w./~-])"
            text = re.sub(start + re.escape(old) + follow, lambda _: base + new, text, flags=re.M)
    return text


def broken(root, skip, moves=()):
    """Each link that points to nothing, as (source, line, target), with the
    source and target paths given where the moves take them."""
    found = set()
    for source in md_files(root, skip):
        text = (root / source).read_text(errors="surrogateescape")
        for n, line in enumerate(text.splitlines(), 1):
            for match in LINK.finditer(line):
                path = match.group(2).partition("#")[0]
                if not path or URL.match(path):
                    continue
                target = Path(os.path.normpath(path if path.startswith("/") else root / Path(source).parent / path))
                if not target.exists():
                    rel = relative_to_root(root, target)
                    where = moved(rel, moves) if rel is not None else target.as_posix()
                    found.add((moved(source, moves), n, where))
    return found


def main(argv):
    if len(argv) != 4 or argv[1] not in {"plan", "apply"}:
        sys.exit(__doc__)
    root = Path(argv[2]).resolve()
    skip = Path(argv[3]).resolve().parent
    if skip == root or root not in skip.parents:
        sys.exit("put MOVES.tsv in a folder of its own under ROOT, beside the plan")
    moves = read_moves(root, argv[3])
    # The ways a document can write ROOT before a path: not at all, absolute, or under ~.
    bases = ["", f"{root}/"]
    if Path.home() in root.parents:
        bases.append(f"~/{root.relative_to(Path.home()).as_posix()}/")
    edits = []
    for source in md_files(root, skip):
        before = (root / source).read_text(errors="surrogateescape")
        after = rewrite(root, source, before, moves, bases)
        if after != before:
            edits.append((source, after))
            changed = sum(a != b for a, b in zip(before.splitlines(), after.splitlines()))
            print(f"{source}: {changed} line(s)")
    if argv[1] == "plan":
        return
    broken_before = broken(root, skip, moves)
    for source, after in edits:
        (root / source).write_text(after, errors="surrogateescape")
    # A move into a folder that another move creates runs after that move.
    for old, new in sorted(moves, key=lambda m: len(m[1])):
        (root / new).parent.mkdir(parents=True, exist_ok=True)
        (root / old).rename(root / new)
    print(f"moved {len(moves)}, relinked {len(edits)} file(s)")
    for source, n, target in sorted(broken(root, skip) - broken_before):
        print(f"broken by the moves: {source}:{n}: {target}")


if __name__ == "__main__":
    main(sys.argv)
