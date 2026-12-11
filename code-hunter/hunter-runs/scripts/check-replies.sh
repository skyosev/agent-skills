#!/usr/bin/env bash
# Decides the status of a reader's report or of a checker's verdict list, so that the merge never judges one by eye.
#
#   bash check-replies.sh report <k> <report file>
#   bash check-replies.sh verdicts <k> <reply file> <report file>...
#   bash check-replies.sh --selftest
#
# Prints one line: "completed", or "failed — <what>" with the first problem in the order given below.
#
# A report and a reply are read alike. Each line is read without its "*" and backticks, its leading spaces and a
# leading "- ". The header is the first line that is neither empty nor a code fence, and may go on after its form
# below. The lines before the header open no code block, so a report wrapped in a code fence reads as if it were not.
#
# A report's ID is its file name without .md. Its findings are its "### #<n>" headings inside "## Findings", outside
# fenced code blocks, where <n> is a whole number; a heading may go on after <n>, as "### #3 · Low severity · …" does.
# The "## Findings" heading may go on, as "## Findings (3)" does. A finding is named "<report ID> #<n>".
#
# A finding's anchor is the first word of its first "Location:" line, outside fenced code: the text up to the first
# space, without a comma at its end. Its path is that word without its line part, a ":" that a digit follows, up to
# the end of the word, with no letter, "." or "/" in it. So "a.go:87-88", "a.go:12:5" and "a.go (deleted)" all
# anchor in a.go, "notes:2024.md:7" in notes:2024.md, and "src/api,v2/h.go:12," in src/api,v2/h.go.
#
# report: the report of scope k is completed when its header is "area <k>: <N> findings" ("finding" also passes), it
# has exactly N findings, no two with one number, an "Audit completed:" line whose first word is N, and each
# finding's anchor in the owned.txt beside the report: the paths where the findings of its area may anchor, one per
# line, which split-areas.sh writes. Its problems: "no header", "<m> findings, not <N>", "two findings numbered #<n>"
# (at the second heading with that number), "no Audit completed line", "Audit completed says <m>, the header <N>",
# "no anchor: #<n>", "anchor outside the area: #<n> <path>". A gap in the numbers is no problem.
#
# verdicts: the reply of the checker of scope k, against the reports that the checker got. Its header is
# "verify <k>: <a> kept, <b> dropped, <c> fixed". A verdict line is one of
#   <finding>: keep
#   <finding>: drop — <rule> — <evidence>
#   <finding>: fix — <evidence> — <new Action text>
# Other lines are ignored. The list is completed when it gives exactly one verdict for each finding, a + b + c is the
# number of findings, and each drop and fix has both of its parts. Its problems: "no verify header", "header names
# area <j>", "no verdict for <finding>", "two verdicts for <finding>", "a verdict for unknown <finding>", "counts add
# up to <x> of <y> findings", "drop without a rule: <finding>", "fix without a new Action: <finding>". Within one
# kind of problem, the message names the first finding in report order (reports in argument order, findings in
# file order); for an unknown finding, the first such line of the reply.
#
# Exit 0: a status line, whatever the status. Exit 2: a usage error, or a file that cannot be read: a report, its
# owned.txt, or a verdict list. verdicts reads no owned.txt.
set -euo pipefail

# The first rules of both awk programs, so that a report's header and a reply's header are found and read alike.
READ_LINES='
  function plain(s) { gsub(/[*`]/, "", s); sub(/^[ \t]+/, "", s); sub(/^- /, "", s); return s }
  { t = $0; sub(/^[ \t]+/, "", t); sub(/[ \t\r]+$/, "", t); mark = substr(t, 1, 3); line = plain(t) }
  !started { if (t != "" && mark != "```" && mark != "~~~") { started = 1; header = line }; next }
'

report_parts() {
  LC_ALL=C awk -v k="$1" -v id="$(basename "$2" .md)" "$READ_LINES"'
    fence != "" { if (mark == fence) fence = ""; next }
    mark == "```" || mark == "~~~" { fence = mark; next }
    line ~ /^## / { in_findings = (line ~ /^## Findings([^A-Za-z0-9_]|$)/); in_finding = 0; next }
    in_findings && line ~ /^### #[0-9]+([^0-9]|$)/ {
      n = substr(line, 6); sub(/[^0-9].*/, "", n); print "finding " id " #" n
      in_finding = 1; located = 0
      next
    }
    # The anchor: the first word of the first Location line, without a comma at its end, and without its line part.
    in_finding && !located && line ~ /^Location:/ {
      located = 1
      a = line; sub(/^[ \t]*(- )?Location:[ \t]*/, "", a)
      sub(/[ \t].*$/, "", a); sub(/,$/, "", a)
      p = a; sub(":[0-9][^/.A-Za-z]*$", "", p)
      if (a != "") print "anchor " p
    }
    line ~ /^Audit completed:/ {
      m = line; sub(/^Audit completed:[ \t]*/, "", m); sub(/[ \t].*$/, "", m); print "audit " m
    }
    END {
      if (header ~ ("^area " k ": [0-9]+ findings?([^A-Za-z0-9_]|$)")) { split(header, w, " "); print "header " w[3] }
    }
  ' "$2"
}

report() {
  report_parts "$1" "$2" | LC_ALL=C awk -v owned="$3" '
    function fail(what) { print "failed — " what; exit }
    BEGIN { while ((getline p < owned) > 0) own[p] = 1 }
    $1 == "header" { n = $2 }
    $1 == "finding" { found++; num[found] = $NF }
    $1 == "anchor" { anchor[found] = substr($0, length("anchor ") + 1) }
    $1 == "audit" && !audit { audit = 1; says = $2 }
    END {
      if (n == "") fail("no header")
      if (found + 0 != n + 0) fail((found + 0) " findings, not " n)
      for (i = 1; i <= found; i++) { if (num[i] in seen) fail("two findings numbered " num[i]); seen[num[i]] }
      if (!audit) fail("no Audit completed line")
      if (says != n) fail("Audit completed says " says ", the header " n)
      for (i = 1; i <= found; i++) if (!(i in anchor)) fail("no anchor: " num[i])
      for (i = 1; i <= found; i++) if (!(anchor[i] in own)) fail("anchor outside the area: " num[i] " " anchor[i])
      print "completed"
    }'
}

verdicts() {
  local k=$1 reply=$2 f findings
  shift 2
  findings=$(for f in "$@"; do report_parts "$k" "$f"; done | sed -n 's/^finding //p')
  FINDINGS=$findings LC_ALL=C awk -v k="$k" -v sep=" — " "$READ_LINES"'
    function fail(what) { print "failed — " what; exit }
    # Whether the text after a drop or fix verdict is " — <part> — <part>", both parts not blank.
    function both_parts(rest,   i) {
      if (index(rest, sep) != 1) return 0
      rest = substr(rest, length(sep) + 1)
      i = index(rest, sep)
      return i > 0 && substr(rest, 1, i - 1) ~ /[^ \t]/ && substr(rest, i + length(sep)) ~ /[^ \t]/
    }
    BEGIN { n = split(ENVIRON["FINDINGS"], want, "\n"); for (i = 1; i <= n; i++) known[want[i]] = 1 }
    match(line, / #[0-9]+: (keep|drop|fix)/) {
      head = substr(line, 1, RSTART - 1); tail = substr(line, RSTART, RLENGTH); rest = substr(line, RSTART + RLENGTH)
      if (head !~ /^[^ ]+$/ || rest ~ /^[A-Za-z0-9_]/) next
      i = index(tail, ": "); finding = head substr(tail, 1, i - 1); verdict = substr(tail, i + 2)
      if (!(finding in known)) { if (unknown == "") unknown = finding; next }
      verdicts[finding]++
      if (verdict != "keep" && !both_parts(rest)) incomplete[finding] = verdict
    }
    END {
      if (header !~ /^verify [0-9]+: [0-9]+ kept, [0-9]+ dropped, [0-9]+ fixed([^A-Za-z0-9_]|$)/)
        fail("no verify header")
      split(header, w, /[ :,]+/); area = w[2]; counted = w[3] + w[5] + w[7]
      if (area + 0 != k + 0) fail("header names area " area)
      for (i = 1; i <= n; i++) if (!verdicts[want[i]]) fail("no verdict for " want[i])
      for (i = 1; i <= n; i++) if (verdicts[want[i]] > 1) fail("two verdicts for " want[i])
      if (unknown != "") fail("a verdict for unknown " unknown)
      if (counted != n) fail("counts add up to " counted " of " (n + 0) " findings")
      for (i = 1; i <= n; i++) if (incomplete[want[i]] == "drop") fail("drop without a rule: " want[i])
      for (i = 1; i <= n; i++) if (incomplete[want[i]] == "fix") fail("fix without a new Action: " want[i])
      print "completed"
    }
  ' "$reply"
}

selftest() {
  local self tmp rc i loc path line
  self=$(realpath "${BASH_SOURCE[0]}")
  tmp=$(mktemp -d)
  trap "rm -rf '$tmp'" EXIT
  cd "$tmp"
  fail() { echo "selftest FAIL: $*" >&2; exit 1; }
  # check <want> <argument>...: the script prints the status line <want> for these arguments.
  check() {
    local want=$1 got
    shift
    got=$(bash "$self" "$@") || fail "$*: exit $?"
    [ "$got" = "$want" ] || fail "$*: got [$got], want [$want]"
  }
  # reply <want>: the verdict list on stdin has the status <want> against r1.md and r2.md.
  reply() { cat > v.md; check "$1" verdicts 2 v.md r1.md r2.md; }

  # Two fenced blocks, one in a ``` fence and one in a ~~~ fence, hold lines that would be findings. The heading under
  # Recommendations is outside Findings.
  cat > r1.md <<'EOF'
area 2: 3 findings

## Scope

- Audit completed: 3 findings

## Findings

### #1 · High severity · Medium impact · Duplication

**Location:** `a.go:1`

```go
### #9 · fenced
```

**Action:** Share it

### #2 · Medium severity · Medium impact · Duplication

**Location:** `a.go:9`

**Action:** Share it

### #3 · Low severity · Low impact · Channel & Goroutine Overuse

**Location:** `b.go:3`

~~~go
### #8 · fenced
~~~

**Action:** Use a mutex

## Recommendations (Priority Order)

### #4 · not a finding
EOF
  cat > r2.md <<'EOF'
area 2: 1 finding

## Scope

- **Audit completed:** 1 finding

## Findings

### #1 · Low severity · Medium impact · Dead Code Paths

**Location:** `c.go:5`

**Action:** Delete
EOF
  cat > reply.md <<'EOF'

```text
verify 2: 2 kept, 1 dropped, 1 fixed
- r1 #1: keep
**r1 #2**: drop — Duplication rule 2 — a.go:9 has the same loop
r1 #3: fix — b.go:3 starts one goroutine — Use a mutex — not a channel
`r2 #1`: keep
```
EOF

  printf '%s\n' a.go b.go c.go > owned.txt
  check completed report 2 r1.md
  check completed report 2 r2.md
  check "failed — no header" report 1 r1.md
  sed '1s/3 findings/4 findings/' r1.md > count.md
  check "failed — 3 findings, not 4" report 2 count.md
  grep -v 'Audit completed' r1.md > audit.md
  check "failed — no Audit completed line" report 2 audit.md
  sed 's/^- Audit completed/* Audit completed/' r1.md > bullet.md
  check completed report 2 bullet.md
  sed '1s/.*/**area 2: 1 finding** (one Go file)/' r2.md > bold.md
  check completed report 2 bold.md
  { echo '```markdown'; cat r1.md; echo '```'; } > fenced.md
  check completed report 2 fenced.md
  sed 's/^### #1 · High/### **#1** · High/' r1.md > bold-number.md
  check completed report 2 bold-number.md
  sed 's/^## Findings$/## Findings (3)/' r1.md > counted.md
  check completed report 2 counted.md
  # A table row is not a finding.
  printf '%s\n' 'area 2: 1 finding' '' '- Audit completed: 1 finding' '' '## Findings' '' '### Dead Code Paths' '' \
    '| # | Location | Action |' '| - | - | - |' '| 1 | `c.go:5` | Delete |' > table.md
  check "failed — 0 findings, not 1" report 2 table.md

  # Each case below writes its report into its own folder, beside the owned.txt that it needs.
  # area <dir> <owned path>...: makes the folder <dir> with an owned.txt that lists the paths.
  area() { mkdir -p "$1"; printf '%s\n' "${@:2}" > "$1/owned.txt"; }
  # one <dir> <location> <owned path>...: a one-finding report of area 1 at <location>, in <dir>/r.md.
  one() {
    area "$1" "${@:3}"
    printf '%s\n' 'area 1: 1 finding' '' '- Audit completed: 1 finding' '' '## Findings' '' \
      '### #1 · Low severity · Low impact · Dead Code Paths' '' "**Location:** $2" '' '**Action:** Delete' > "$1/r.md"
  }
  area dup a.go b.go c.go; sed 's/^### #3 ·/### #2 ·/' r1.md > dup/r.md
  check "failed — two findings numbered #2" report 2 dup/r.md
  area says a.go b.go c.go; sed 's/^- Audit completed: 3/- Audit completed: 4/' r1.md > says/r.md
  check "failed — Audit completed says 4, the header 3" report 2 says/r.md
  area noloc a.go b.go c.go; sed '/`b.go:3`/d' r1.md > noloc/r.md
  check "failed — no anchor: #3" report 2 noloc/r.md
  area outside a.go b.go c.go; sed 's|`b.go:3`|`x/context.go:4`|' r1.md > outside/r.md
  check "failed — anchor outside the area: #3 x/context.go" report 2 outside/r.md
  # One area: its owned.txt lists every file of the scope.
  area whole a.go b.go c.go gen/schema.yaml
  sed -e '1s/area 2/area 1/' -e '/`b.go:3`/d' r1.md > whole/noloc.md
  check "failed — no anchor: #3" report 1 whole/noloc.md
  sed -e '1s/area 2/area 1/' -e 's|`b.go:3`|`x/context.go:4`|' r1.md > whole/outside.md
  check "failed — anchor outside the area: #3 x/context.go" report 1 whole/outside.md
  sed -e '1s/area 2/area 1/' -e 's|`b.go:3`|`gen/schema.yaml:1`|' r1.md > whole/gen.md
  check completed report 1 whole/gen.md
  # Anchors without a line.
  one gone '`old/gone_test.go (deleted)`' old/gone_test.go; check completed report 1 gone/r.md
  one gone-out '`old/gone_test.go (deleted)`' a.go
  check "failed — anchor outside the area: #1 old/gone_test.go" report 1 gone-out/r.md
  one bare '`worker_test.go`' worker_test.go; check completed report 1 bare/r.md
  # The anchor's inputs: a Location, its path, its line. The status names the path that the script read.
  i=0
  while IFS='|' read -r loc path line; do
    i=$((i + 1))
    one "row$i" "$loc" "$path"; check completed report 1 "row$i/r.md"
    one "row$i-out" "$loc" other.go; check "failed — anchor outside the area: #1 $path" report 1 "row$i-out/r.md"
  done <<'EOF'
`a.go:12`|a.go|12
`a.go:87-88`|a.go|87
`a.go:12:5`|a.go|12
`a.go:12 (removed: f)`|a.go|12
`a.go:12;` `b.go:3`|a.go|12
`a.go:12–15`|a.go|12
`a.go:12,15,20`|a.go|12
`a.go (deleted)`|a.go|
`a.go`|a.go|
`src/api,v2/h.go:12`, `x.go:3`|src/api,v2/h.go|12
`src/v:2/f.go:12`|src/v:2/f.go|12
`notes:2024.md:7`|notes:2024.md|7
`notes:2024.md (deleted)`|notes:2024.md|
`gen/部署.yaml:1`|gen/部署.yaml|1
EOF
  # A gap in the numbers is no failure: the session drops a finding whose anchor it cannot repair.
  area gap a.go b.go c.go
  printf '%s\n' 'area 2: 2 findings' '' '- Audit completed: 2 findings' '' '## Findings' '' \
    '### #1 · Low severity · Low impact · Dead Code Paths' '' '**Location:** `a.go:1`' '' \
    '### #3 · Low severity · Low impact · Dead Code Paths' '' '**Location:** `b.go:3`' > gap/r.md
  check completed report 2 gap/r.md
  mkdir lone; cp r2.md lone/
  rc=0
  bash "$self" report 2 lone/r2.md > /dev/null 2>&1 || rc=$?
  [ "$rc" = 2 ] || fail "a report without owned.txt: exit $rc, want 2"

  reply completed < reply.md
  reply completed < <(sed 's/^verify 2:/* verify 2:/' reply.md)
  reply completed < <(sed 's/^- r1 #1/* r1 #1/' reply.md)
  reply "failed — no verify header" < <(echo "Verdicts:"; cat reply.md)
  reply "failed — no verify header" < <(sed 's/^verify 2: .*/verify 2: 4 kept/' reply.md)
  reply "failed — header names area 3" < <(sed 's/^verify 2:/verify 3:/' reply.md)
  reply "failed — no verdict for r1 #2" < <(grep -v 'r1 #2' reply.md)
  reply "failed — two verdicts for r1 #1" < <(cat reply.md; echo "r1 #1: keep")
  reply "failed — a verdict for unknown r3 #1" < <(cat reply.md; echo "r3 #1: keep"; echo "r1 #7: keep")
  reply "failed — counts add up to 5 of 4 findings" < <(sed 's/1 fixed/2 fixed/' reply.md)
  reply "failed — drop without a rule: r1 #2" < <(sed 's/ — a.go:9 has the same loop//' reply.md)
  reply "failed — fix without a new Action: r1 #3" < <(sed 's/ — Use a mutex — not a channel//' reply.md)
  # A line that names a finding inside a sentence is not a verdict.
  reply completed < <(cat reply.md; echo "see r1 #2: keep the loop")

  rc=0
  bash "$self" verdicts 2 reply.md none.md > /dev/null 2>&1 || rc=$?
  [ "$rc" = 2 ] || fail "a missing report: exit $rc, want 2"
  echo "selftest ok"
}

usage() {
  echo "usage: check-replies.sh report <k> <report file> | verdicts <k> <reply file> <report file>... | --selftest" >&2
  exit 2
}
readable() {
  local f
  for f in "$@"; do
    [ -f "$f" ] && [ -r "$f" ] || { echo "cannot read: $f" >&2; exit 2; }
  done
}

case ${1:-} in
  --selftest) selftest ;;
  report)
    [ $# -eq 3 ] && [[ $2 =~ ^[0-9]+$ ]] || usage
    owned=$(dirname "$3")/owned.txt
    readable "$3" "$owned"; report "$2" "$3" "$owned" ;;
  verdicts) [ $# -ge 4 ] && [[ $2 =~ ^[0-9]+$ ]] || usage; readable "${@:3}"; verdicts "${@:2}" ;;
  *) usage ;;
esac
