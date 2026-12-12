#!/usr/bin/env bash
# Packs a scope's eligible files into reading areas, one snapshot per area.
#
#   bash split-areas.sh <run> [<areas>]
#   bash split-areas.sh --selftest
#
# Reads what Phase 1 wrote: <run>/scope.txt, the eligible lists <run>/{go,python,typescript}.txt, and <run>/mb
# in a diff. A codebase scope is a scope.txt whose only line is ".". A list whose only line is "." is read from
# <run>/<lang>-files.txt in its place; the script changes no list. Every path is read without a leading "./", so
# that every file it writes holds one form. Each snapshot says "surface: diff" with the "mb:" line when <run>/mb
# exists, else "surface: path". A unit is the eligible files of one directory, tests included. Units are packed in
# path order; a unit that would take its area above the limit starts a new area, and a unit is never cut.
#
# Without <areas>, the limit is AREA_SIZE bytes. If that gives more than MAX_AREAS areas, the split packs as for
# <areas> = MAX_AREAS. With <areas> = N, it packs with the smallest limit that gives at most N areas. Then, while
# there are fewer than N areas, it splits the largest area that holds two or more units before its last unit. So
# the result has N areas, or one per unit when the scope has fewer than N units. One area is the whole scope.
#
# Each area's scope.txt holds its eligible files, plus, outside a codebase scope, the scope's files that are not
# eligible: every area keeps those. Each area's owned.txt holds the paths where its findings may anchor, sorted with
# LC_ALL=C: its eligible files, and in area 1 also the scope's files that are not eligible. In a codebase scope,
# those are the files that git lists, minus the eligible ones. No path is in two owned.txt. Each area's
# whole-scope.txt is a byte copy of <run>/scope.txt, the raw manifest of the whole scope.
#
# A diff that deletes files has <run>/deleted.txt, one deleted path per line; its empty lines are skipped. Area 1
# owns every deleted path: its owned.txt lists them, and its scope-meta.txt has one "deleted: <path>" line per path,
# after its "files:" line. No scope.txt holds a deleted path.
#
# Exit 0: removes the <run>/a<k>/ of an earlier call, writes <run>/a<k>/scope.txt, scope-meta.txt, owned.txt and
# whole-scope.txt, and prints one line per area (also saved to <run>/areas.txt), then "areas: <n>, <bytes> eligible
# bytes" and "run: <absolute run>".
# Exit 1: an input is missing, <areas> is not a positive whole number, no file is eligible, or the areas do not hold
# every eligible file exactly once.
set -euo pipefail
# Cases for the split. Each makes a git repository of Go files of given sizes, plus a go.mod that is not eligible.
selftest() {
  local script tmp repo run out k spec rc
  script=$(realpath "${BASH_SOURCE[0]}")
  tmp=$(realpath "$(mktemp -d)")
  trap "rm -rf '$tmp'" EXIT
  fail() { echo "selftest FAIL: $*" >&2; exit 1; }
  eq() { [ "$1" = "$2" ] || fail "$3: got [$1], want [$2]"; }
  mk() { # mk <name> <path:bytes>...
    local spec p name=$1; shift
    repo=$tmp/$name; run=$tmp/$name-run
    mkdir -p "$repo" "$run"; git -C "$repo" init -q
    echo module > "$repo/go.mod"; echo go.mod > "$run/scope.txt"; : > "$run/go.txt"; echo abc123 > "$run/mb"
    for spec in "$@"; do
      p=${spec%:*}; mkdir -p "$repo/$(dirname "$p")"
      head -c "${spec#*:}" /dev/zero | tr '\0' x > "$repo/$p"
      echo "$p" | tee -a "$run/go.txt" >> "$run/scope.txt"
    done
  }
  split() { (cd "$repo" && bash "$script" "$@"); }
  shape() { sed 's/^[0-9]*: [0-9]* files, \([0-9]*\) bytes.* — /\1 /' "$run/areas.txt"; }
  once() { # once <case> [<snapshot file>]: each Go file of go.txt is in exactly one area's file (default scope.txt)
    cat "$run"/a[0-9]*/"${2:-scope.txt}" | grep -Fx -f "$run/go.txt" | LC_ALL=C sort \
      | cmp -s - <(LC_ALL=C sort "$run/go.txt") || fail "$1: a Go file is not in exactly one ${2:-scope.txt}"; }
  four=(d1/f.go:4000 d1/f_test.go:2322 d2/f.go:5003 d3/f.go:10262 d4/f.go:30495)

  mk c1 "${four[@]}"
  out=$(split "$run")
  eq "$out" "1: 5 files, 52082 bytes (49760 production) — d1, d2, d3, d4
areas: 1, 52082 eligible bytes
run: $run" "case 1 output"
  eq "$(LC_ALL=C sort "$run/a1/scope.txt" | tr '\n' ' ')" "d1/f.go d1/f_test.go d2/f.go d3/f.go d4/f.go go.mod " "case 1 scope"
  eq "$(cat "$run/a1/scope-meta.txt")" "surface: diff
mb: abc123
files: 6" "case 1 meta"
  once 1

  split "$run" 3 > /dev/null; eq "$(shape)" "11325 d1, d2
10262 d3
30495 d4" "case 2"; once 2
  split "$run" 2 > /dev/null; eq "$(shape)" "21587 d1, d2, d3
30495 d4" "case 3"; once 3
  eq "$(tr '\n' ' ' < "$run/a1/owned.txt")" "d1/f.go d1/f_test.go d2/f.go d3/f.go go.mod " "case 3 owned"
  eq "$(cat "$run/a2/owned.txt")" "d4/f.go" "case 3 owned"; once "case 3 owned" owned.txt
  for k in 1 2; do cmp -s "$run/a$k/whole-scope.txt" "$run/scope.txt" || fail "case 3 whole-scope: a$k"; done
  split "$run" 9 > /dev/null; eq "$(shape | wc -l)" 4 "case 4, 9 areas"; once 4
  split "$run" 1 > /dev/null; eq "$(shape | wc -l)" 1 "case 4, 1 area"; once 4

  specs=(); for k in $(seq -w 1 21); do specs+=("d$k/f.go:150000"); done
  mk c5 "${specs[@]}"
  eq "$(split "$run" | grep -c '^areas: 20, 3150000 eligible bytes$')" 1 "case 5 count"
  eq "$(shape | grep -c '^300000 ')" 1 "case 5 big area"
  eq "$(shape | grep -c '^150000 ')" 19 "case 5 small areas"; once 5

  mk c6 "${four[@]}"
  for k in 0 x; do ! split "$run" "$k" > /dev/null 2>&1 || fail "case 6: areas $k must exit 1"; done

  mk c7 "${four[@]}"
  split "$run" 4 > /dev/null; split "$run" 2 > /dev/null
  eq "$(cd "$run" && echo a[0-9]*)" "a1 a2" "case 7 areas"; once 7

  mk c8 "${four[@]}"
  out=$(cd "$repo" && bash "$script" ../c8-run)
  eq "$(tail -n 1 <<< "$out")" "run: $run" "case 8 last line"
  eq "$(head -n 1 <<< "$out")" "1: 5 files, 52082 bytes (49760 production) — d1, d2, d3, d4" "case 8 area line"; once 8

  mk c9 "${four[@]}"; rm "$run/mb"
  split "$run" > /dev/null
  eq "$(cat "$run/a1/scope-meta.txt")" "surface: path
files: 6" "case 9 meta without mb"; once 9
  : > "$run/mb"
  ! split "$run" > /dev/null 2>&1 || fail "case 9: an empty mb must exit 1"

  # Case 11: git ls-files lists an unmerged path once per stage, so scope.txt can hold go.mod twice.
  mk c11 "${four[@]}"; echo go.mod >> "$run/scope.txt"
  split "$run" 2 > /dev/null 2>&1 || fail "case 11, a path listed twice: the split failed"
  eq "$(grep -c '^go.mod$' "$run/a1/owned.txt")" 1 "case 11, a path listed twice"

  # Case 10, a codebase scope: scope.txt and go.txt are ".", go-files.txt lists the Go files as rg --files -- .
  # prints them, and every file is untracked. mk does not fit: it lists go.mod in scope.txt and writes an mb.
  repo=$tmp/c10; run=$tmp/c10-run
  mkdir -p "$repo/d1" "$repo/d2" "$repo/gen" "$run"; git -C "$repo" init -q
  for spec in d1/f.go:4000 d1/f_test.go:2000 d2/f.go:5000; do
    head -c "${spec#*:}" /dev/zero | tr '\0' x > "$repo/${spec%:*}"
  done
  echo module > "$repo/go.mod"; echo a > "$repo/gen/schema.yaml"; echo b > "$repo/gen/部署.yaml"
  echo . > "$run/scope.txt"; echo . > "$run/go.txt"
  printf '%s\n' ./d1/f.go ./d1/f_test.go ./d2/f.go > "$run/go-files.txt"
  split "$run" 2 > /dev/null; eq "$(shape)" "6000 d1
5000 d2" "case 10 shape"
  eq "$(tr '\n' ' ' < "$run/a1/scope.txt")" "d1/f.go d1/f_test.go " "case 10 scope"
  eq "$(cat "$run/a2/scope.txt")" "d2/f.go" "case 10 scope"
  eq "$(head -qn 1 "$run"/a[12]/scope-meta.txt)" "surface: path
surface: path" "case 10 meta"
  eq "$(tr '\n' ' ' < "$run/a1/owned.txt")" "d1/f.go d1/f_test.go gen/schema.yaml gen/部署.yaml go.mod " "case 10 owned"
  eq "$(cat "$run/a2/owned.txt")" "d2/f.go" "case 10 owned"
  eq "$(cat "$run/a1/whole-scope.txt" "$run/a2/whole-scope.txt")" ".
." "case 10 whole-scope"
  eq "$(cat "$run/go.txt")" "." "case 10 list kept"
  rm "$run/go-files.txt"
  rc=0; out=$(split "$run" 2 2>&1 > /dev/null) || rc=$?
  eq "$rc $out" "1 missing: $run/go-files.txt" "case 10 no files list"

  # Case 12, a diff with deletions: area 1 owns the deleted paths, and its snapshot names them after "files:".
  mk c12 "${four[@]}"; printf '%s\n' old/gone.go old/gone_test.go > "$run/deleted.txt"
  split "$run" 2 > /dev/null
  eq "$(cat "$run/a1/scope-meta.txt")" "surface: diff
mb: abc123
files: 5
deleted: old/gone.go
deleted: old/gone_test.go" "case 12 meta"
  eq "$(tr '\n' ' ' < "$run/a1/owned.txt")" \
    "d1/f.go d1/f_test.go d2/f.go d3/f.go go.mod old/gone.go old/gone_test.go " "case 12 owned"
  ! grep -q 'old/' "$run"/a[12]/scope.txt "$run/a2/owned.txt" "$run/a2/scope-meta.txt" || fail "case 12 elsewhere"
  for k in empty blank; do
    if [ $k = empty ]; then : > "$run/deleted.txt"; else echo > "$run/deleted.txt"; fi
    split "$run" 2 > /dev/null
    ! grep -q '^deleted:' "$run"/a[12]/scope-meta.txt || fail "case 12 empty: a deleted: line from a $k deleted.txt"
    ! grep -qx '' "$run/a1/owned.txt" || fail "case 12 empty: an empty line in a1/owned.txt from a $k deleted.txt"
  done
  echo "selftest ok"
}
if [ "${1:-}" = --selftest ]; then selftest; exit 0; fi

run=$(realpath -m "${1:?usage: split-areas.sh <run> [<areas>]}")
areas=${2:-0}
AREA_SIZE=160000  # packing limit of one area when the caller does not ask for a number of areas
MAX_AREAS=20      # the hunter's cap: Claude Code runs at most 20 Claude agents at once
if ! [[ $areas =~ ^[0-9]+$ ]] || { [ $# -ge 2 ] && [ "$areas" -lt 1 ]; }; then
  echo "<areas> must be a positive whole number: $2" >&2
  exit 1
fi
cd "$(git rev-parse --show-toplevel)"
[ -s "$run/scope.txt" ] || { echo "missing or empty: $run/scope.txt" >&2; exit 1; }
surface='surface: path'
if [ -e "$run/mb" ]; then
  [ -s "$run/mb" ] || { echo "empty: $run/mb" >&2; exit 1; }
  surface=$(printf 'surface: diff\nmb: %s' "$(cat "$run/mb")")
fi
rm -rf "$run"/a[0-9]*/
only_dot() { [ "$(cat "$1")" = . ]; }
paths() { sed 's|^\./||' "$1"; }
codebase=false
if only_dot "$run/scope.txt"; then codebase=true; fi

# One line per eligible file: directory, bytes, prod|test, path. Three fixed test-path patterns, one per language,
# set the production bytes of each area line.
for lang in go python typescript; do
  list=$run/$lang.txt
  [ -f "$list" ] || continue
  if only_dot "$list"; then
    list=$run/$lang-files.txt
    [ -f "$list" ] || { echo "missing: $list" >&2; exit 1; }
  fi
  case $lang in
    go) tests='_test\.go$' ;;
    python) tests='(^|/)(test_[^/]*|[^/]*_test|conftest)\.py$|(^|/)tests/' ;;
    typescript) tests='\.(test|spec|e2e)\.[^/]*$|(^|/)__tests__/' ;;
  esac
  while read -r f; do
    kind=prod
    if printf '%s\n' "$f" | grep -Eq "$tests"; then kind=test; fi
    printf '%s %s %s %s\n' "$(dirname "$f")" "$(wc -c < "$f" | tr -d ' ')" "$kind" "$f"
  done < <(paths "$list")
done | LC_ALL=C sort -k1,1 -k4,4 > "$run/eligible.txt"

total=$(awk '{ t += $2 } END { print t + 0 }' "$run/eligible.txt")
if [ ! -s "$run/eligible.txt" ]; then
  echo "no eligible file in $run" >&2
  exit 1
fi

# Prefix each line with its area number. The areas are runs of consecutive directories: cut[i] marks the
# directory that starts one.
awk -v size="$AREA_SIZE" -v max="$MAX_AREAS" -v want="$areas" -v total="$total" '
  function pack(limit,   i, k, bytes) {
    for (i = 1; i <= dirs; i++) {
      cut[i] = (k == 0 || bytes + dbytes[i] > limit)
      if (cut[i]) { k++; bytes = 0 }
      bytes += dbytes[i]
    }
    return k
  }
  $1 != last { dirs++; last = $1 }
  { dbytes[dirs] += $2; line[NR] = $0; dir[NR] = dirs }
  END {
    n = pack(size)
    if (want != 0 || n > max) {
      if (want == 0) want = max
      lo = 1; hi = total
      while (lo < hi) { mid = int((lo + hi) / 2); if (pack(mid) <= want) hi = mid; else lo = mid + 1 }
      n = pack(lo)
      while (n < want) {
        found = 0
        for (i = 1; i <= dirs; i = j + 1) {
          bytes = dbytes[i]
          for (j = i; j < dirs && !cut[j + 1]; ) { j++; bytes += dbytes[j] }
          if (j > i && (!found || bytes > best)) { found = 1; best = bytes; last_dir = j }
        }
        if (!found) break
        cut[last_dir] = 1; n++
      }
    }
    for (i = 1; i <= NR; i++) {
      while (dir[i] > seen) { seen++; if (cut[seen]) k++ }
      print k, line[i]
    }
  }' "$run/eligible.txt" > "$run/split.txt"

n=$(tail -n 1 "$run/split.txt" | cut -d' ' -f1)
# The scope's files that are not eligible (dependency manifests too). git lists an unmerged path once per stage.
cut -d' ' -f5 "$run/split.txt" | LC_ALL=C sort > "$run/eligible-files.txt"
if $codebase; then
  git -c core.quotePath=false ls-files --cached --others --exclude-standard | LC_ALL=C sort -u
else
  paths "$run/scope.txt" | LC_ALL=C sort -u
fi | LC_ALL=C comm -23 - "$run/eligible-files.txt" > "$run/not-eligible.txt"
: > "$run/deleted-paths.txt"
if [ -f "$run/deleted.txt" ]; then paths "$run/deleted.txt" | { grep -v '^$' || true; } > "$run/deleted-paths.txt"; fi
for k in $(seq 1 "$n"); do
  mkdir -p "$run/a$k"
  awk -v k="$k" '$1 == k { print $5 }' "$run/split.txt" > "$run/a$k/scope.txt"
  not_eligible=/dev/null deleted=/dev/null
  if [ "$k" = 1 ]; then not_eligible=$run/not-eligible.txt deleted=$run/deleted-paths.txt; fi
  LC_ALL=C sort -u "$run/a$k/scope.txt" "$not_eligible" "$deleted" > "$run/a$k/owned.txt"
  if ! $codebase; then cat "$run/not-eligible.txt" >> "$run/a$k/scope.txt"; fi
  cp "$run/scope.txt" "$run/a$k/whole-scope.txt"
  {
    printf '%s\nfiles: %s\n' "$surface" "$(wc -l < "$run/a$k/scope.txt" | tr -d ' ')"
    sed 's/^/deleted: /' "$deleted"
  } > "$run/a$k/scope-meta.txt"
done

if ! cat "$run"/a*/scope.txt | grep -Fx -f "$run/eligible-files.txt" | LC_ALL=C sort \
    | cmp -s - "$run/eligible-files.txt"; then
  echo "split check failed: the areas in $run/a*/ do not hold every eligible file exactly once" >&2
  exit 1
fi
if [ -n "$(cat "$run"/a*/owned.txt | LC_ALL=C sort | uniq -d)" ] \
    || [ -n "$(cat "$run"/a*/owned.txt | LC_ALL=C sort | LC_ALL=C comm -13 - "$run/eligible-files.txt")" ]; then
  echo "split check failed: the lists in $run/a*/owned.txt share a path, or miss an eligible file" >&2
  exit 1
fi

awk '
  { f[$1]++; b[$1] += $3; if ($4 == "prod") p[$1] += $3
    if (!(($1, $2) in seen)) { seen[$1, $2]; u[$1] = u[$1] (u[$1] == "" ? "" : ", ") $2 } }
  END { for (k = 1; k in f; k++) printf "%d: %d files, %d bytes (%d production) — %s\n", k, f[k], b[k], p[k], u[k] }
' "$run/split.txt" | tee "$run/areas.txt"
echo "areas: $n, $total eligible bytes"
echo "run: $run"
