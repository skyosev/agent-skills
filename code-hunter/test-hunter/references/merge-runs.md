# Test Hunter — merging runs

Read only when one report merges separate runs of this hunter (for example, one run per folder). hunter-runs merges a
split run by its own steps, and applies rule 3 through the Join and rule 4 through the Action pairs of
`references/split-runs.md`: rules 1 and 2 do not run on top of its merge.

1. Copy each run's reproduction input, expected value and commit as the run wrote them. Change one only after you
   check it against the code, and then check the finding's evidence bar again.
2. When the runs record different commits, or HEAD has moved since the runs, keep each run's commit and say so in
   Scope. The commit is where the evidence was read, not where the merge ran.
3. Judge each construct once. When two runs judge it differently (a cast as a double, and as data), decide once and
   apply the decision to both findings.
4. Judge the deletions of all runs together: one test of a unit with logic of its own stays (Brittle Tests, Action).
