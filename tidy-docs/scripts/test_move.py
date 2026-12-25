#!/usr/bin/env python3
"""Check move.py on a small tree shaped like a real docs folder. Run: python3 test_move.py"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

SCRIPT = Path(__file__).with_name("move.py")
TIDY = "docs/process/2026-01-05-tidy-docs"

FILES = {
    "src/a.go": "package a\n",
    "README.md": "The plans are done. See `plans/README.md` and [stack](docs/stack.md).\n"
                 "Read docs/process/brainstorm/2026-01-01-x.md. Or [plans/001-x.md](plans/001-x.md).\n"
                 "[docs/process/brainstorm/2026-01-01-x.md](docs/process/brainstorm/2026-01-01-x.md)\n",
    "docs/process/2026-01-05-tidy-docs/plan.md": "- docs/stack/ ← docs/process/2026-01-03-stack/\n",
    "docs/process/2026-01-05-tidy-docs/probes/a.md": "- docs/stack/ ← docs/process/2026-01-03-stack/\n",
    "plans/README.md": "# Plans\n[one](001-x.md)\n",
    "plans/001-x.md": "Fix [a](../src/a.go#L1).\n",
    "docs/stack.md": "Why: [sync](process/2026-01-03-stack/issues/06.md#notes).\n",
    "docs/process/2026-01-03-stack/issues/06.md": "See [spec](../../../stack.md).\n",
    "docs/process/brainstorm/2026-01-01-x.md": "Plan: [plan](../specs/2026-01-02-x/00.plan.md)\n",
    "docs/process/specs/2026-01-02-x/00.plan.md": "Spec: [b](../../brainstorm/2026-01-01-x.md), `docs/process/specs/2026-01-02-x/01.y.md`\n",
    "docs/process/specs/2026-01-02-x/review-plan/round-1-codex.md": "[code](../../../../../src/a.go#L3) [plan](../00.plan.md)\n",
}

MOVES = """\
docs/process/specs/2026-01-02-x\tdocs/process/2026-01-01-x
docs/process/brainstorm/2026-01-01-x.md\tdocs/process/2026-01-01-x/brainstorm.md
docs/process/2026-01-03-stack\tdocs/stack
plans\tdocs/process/2026-01-04-improvement-plans
"""

EXPECTED = {
    "README.md": "The plans are done. See `docs/process/2026-01-04-improvement-plans/README.md` and [stack](docs/stack.md).\n"
                 "Read docs/process/2026-01-01-x/brainstorm.md. Or [docs/process/2026-01-04-improvement-plans/001-x.md](docs/process/2026-01-04-improvement-plans/001-x.md).\n"
                 "[docs/process/2026-01-01-x/brainstorm.md](docs/process/2026-01-01-x/brainstorm.md)\n",
    "docs/process/2026-01-05-tidy-docs/plan.md": "- docs/stack/ ← docs/process/2026-01-03-stack/\n",
    "docs/process/2026-01-05-tidy-docs/probes/a.md": "- docs/stack/ ← docs/process/2026-01-03-stack/\n",
    "docs/process/2026-01-04-improvement-plans/001-x.md": "Fix [a](../../../src/a.go#L1).\n",
    "docs/process/2026-01-04-improvement-plans/README.md": "# Plans\n[one](001-x.md)\n",
    "docs/stack.md": "Why: [sync](stack/issues/06.md#notes).\n",
    "docs/stack/issues/06.md": "See [spec](../../stack.md).\n",
    "docs/process/2026-01-01-x/brainstorm.md": "Plan: [plan](00.plan.md)\n",
    "docs/process/2026-01-01-x/00.plan.md": "Spec: [b](brainstorm.md), `docs/process/2026-01-01-x/01.y.md`\n",
    "docs/process/2026-01-01-x/review-plan/round-1-codex.md": "[code](../../../../src/a.go#L3) [plan](../00.plan.md)\n",
}


def run(*args):
    home = {**os.environ, "HOME": str(Path(args[1]).parent)}
    return subprocess.run([sys.executable, str(SCRIPT), *args], capture_output=True, text=True, env=home)


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    for name, text in FILES.items():
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_text(text)
    (root / TIDY / "moves.tsv").write_text(MOVES)
    home_path = f"~/{root.name}/docs/process/brainstorm/2026-01-01-x.md"
    (root / "docs/notes.md").write_text(f"Kept at {home_path} and {root}/docs/process/brainstorm/2026-01-01-x.md-old.\n")

    (root / "docs/process/specs/2026-01-02-x/old.md").write_text("[gone](nowhere.md) [far](../../../../../away.md)\n")
    result = run("apply", tmp, str(root / TIDY / "moves.tsv"))
    assert result.returncode == 0, result.stderr
    assert "broken by the moves" not in result.stdout, "a link broken before the moves is not blamed on them"
    assert (root / "docs/notes.md").read_text() == (
        f"Kept at ~/{root.name}/docs/process/2026-01-01-x/brainstorm.md and {root}/docs/process/brainstorm/2026-01-01-x.md-old.\n"
    ), "a path under the home folder moves; a longer name that starts with a moved path does not"
    for name, text in EXPECTED.items():
        actual = (root / name).read_text()
        assert actual == text, f"{name}:\n  got  {actual!r}\n  want {text!r}"
    assert not (root / "plans").exists() and not (root / "docs/process/specs").joinpath("2026-01-02-x").exists()
    assert (root / "docs/process/2026-01-01-x/old.md").read_text() == "[gone](nowhere.md) [far](../../../../away.md)\n"

    (root / TIDY / "clash.tsv").write_text("docs/stack.md\tREADME.md\n")
    assert run("apply", tmp, str(root / TIDY / "clash.tsv")).returncode != 0, "a move onto an existing file is refused"
    (root / TIDY / "twice.tsv").write_text("docs/stack.md\tx.md\nREADME.md\tx.md\n")
    assert run("apply", tmp, str(root / TIDY / "twice.tsv")).returncode != 0, "two moves onto one target are refused"
    (root / TIDY / "nested.tsv").write_text("docs\tmanual\ndocs/stack.md\tstack.md\n")
    assert run("apply", tmp, str(root / TIDY / "nested.tsv")).returncode != 0, "a source inside another source is refused"
    (root / "root.tsv").write_text("docs/stack.md\tdocs/overview.md\n")
    assert run("apply", tmp, str(root / "root.tsv")).returncode != 0, "a moves file at the root is refused: its folder is never relinked"

print("ok")
