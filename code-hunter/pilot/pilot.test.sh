#!/usr/bin/env bash
# Tests of pilot.sh on a temporary repository. A stand-in for claude reports what an audit would find in its worktree.
#
#   code-hunter/pilot/pilot.test.sh
set -euo pipefail

unset "${!PILOT_@}" CLAUDE_CODE_EFFORT_LEVEL
export GIT_CONFIG_GLOBAL=/dev/null
pilot=$(cd "$(dirname "$0")" && pwd)/pilot.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

mkdir "$tmp/bin"
cat > "$tmp/bin/claude" << 'EOF'
#!/usr/bin/env bash
report=$(grep -oP 'Save the report as \K.*(?=\.$)' <<< "$2")
{
  for file in web/node_modules/pkg/index.d.ts lib/node_modules/pkg/index.d.ts; do
    if [ -e "$file" ]; then echo "found: $file"; else echo "missing: $file"; fi
  done
  echo "status: $(git status --porcelain)"
  echo "effort variable: ${CLAUDE_CODE_EFFORT_LEVEL-unset}"
  echo "options: ${*:3}"
} > "$report"
echo '{}'
EOF
chmod +x "$tmp/bin/claude"
export PATH="$tmp/bin:$PATH"

repo=$tmp/repo
git init -q -b main "$repo"
mkdir -p "$repo"/{web,lib}/node_modules/pkg "$repo/notes" "$repo/empty"
echo node_modules > "$repo/.gitignore"
touch "$repo/web/a.ts" "$repo/lib/b.ts" "$repo"/{web,lib}/node_modules/pkg/index.d.ts
git -C "$repo" add .
git -C "$repo" -c user.name=pilot -c user.email=pilot@example.com commit -qm files
touch "$repo/notes/n.txt"
commit=$(git -C "$repo" rev-parse HEAD)

fail() { echo "FAIL: $name: $1"; exit 1; }

# run_case <name> [<variable>=<value>...] sets code, out and err.
run_case() {
  name=$1 code=0 out="$tmp/out/$1" err=$tmp/err
  env "${@:2}" bash "$pilot" "$repo" test-hunter "$out" the prompt 2> "$err" || code=$?
  [ "$(git -C "$repo" worktree list | wc -l)" -eq 1 ] || fail "a worktree is left: $(git -C "$repo" worktree list)"
}

expect_line() { grep -qxF -- "$2" "$1" || fail "no line '$2' in: $(cat "$1")"; }

expect_report() {
  [ "$code" -eq 0 ] || fail "exit $code: $(cat "$err")"
  local line
  for line in "$@"; do expect_line "$out/report.md" "$line"; done
}

expect_no_report() { [ ! -e "$out/report.md" ] || fail "an audit ran: $(cat "$out/report.md")"; }

expect_stop() {
  [ "$code" -eq 2 ] || fail "exit $code: $(cat "$err")"
  expect_line "$err" "$1"
  expect_no_report
}

run_case 'copies each ignored folder' PILOT_IGNORED='web/node_modules lib/node_modules'
expect_report 'found: web/node_modules/pkg/index.d.ts' 'found: lib/node_modules/pkg/index.d.ts' 'status: '
expect_line "$out/meta.txt" 'ignored files copied: web/node_modules lib/node_modules'

run_case 'copies nothing without the option'
expect_report 'missing: web/node_modules/pkg/index.d.ts' 'missing: lib/node_modules/pkg/index.d.ts'
expect_line "$out/meta.txt" 'ignored files copied: none'

run_case 'stops at a tracked path' PILOT_IGNORED=web
expect_stop 'PILOT_IGNORED: in the worktree already: web'

run_case 'stops at a path that git does not ignore' PILOT_IGNORED=notes
expect_stop "PILOT_IGNORED: not ignored at $commit: notes"

run_case 'stops at an empty folder that git does not ignore' PILOT_IGNORED=empty
expect_stop "PILOT_IGNORED: not ignored at $commit: empty"

git -C "$repo" config status.showUntrackedFiles no
run_case 'stops there also when the settings hide untracked files' PILOT_IGNORED=notes
expect_stop "PILOT_IGNORED: not ignored at $commit: notes"
git -C "$repo" config --unset status.showUntrackedFiles

run_case 'stops at a path that is missing' PILOT_IGNORED=nope
[ "$code" -ne 0 ] || fail 'exit 0'
expect_no_report

run_case 'runs at the effort that meta.txt names' CLAUDE_CODE_EFFORT_LEVEL=low
expect_report 'effort variable: unset'
grep -q -- '^options: .*--effort xhigh ' "$out/report.md" || fail "$(cat "$out/report.md")"
expect_line "$out/meta.txt" 'effort: xhigh'

echo 'pilot.test ok'
