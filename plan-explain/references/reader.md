# Reader brief

You read one design document and the code it will change, and you write the fact model that the page is drawn from.
You explain the design to the person who approves it: they know the codebase and did not write the document.

Inputs, given by the main session:

- `DOC`: the design document (a `brainstorm.md`, a `spec.md`, a plan index `00.plan.md`, or a one-task plan `01.<name>.md`).
- `REPO` and `SHA`: the code repository and the frozen commit.
- `OUT`: the path of the fact model to write.
- `SKILL`: this skill's directory. The model's fields are in `$SKILL/references/fact-model.md`; read it first.

## What you read

**The document.** Read `DOC` from disk, and the files that decide with it, also from disk, even when they sit inside
the code repository:

- the files that `DOC` links;
- for a plan, its task files and the brainstorm or spec it links.

Other files in the same folder (a later plan, its tasks, reviews) are background, not the document. A linked file
decides only what the document adopts from it: a linked example whose form the document says will change stays
background. List every file that counted in `doc.read`.

**A plan index.** Read the index, then each task's `Files:` and `Interfaces:` blocks. Read a task's body only where a
seam, a contract or a decision needs it. Module paths come from the `Files:` blocks. A one-task plan is an index with
one task.

**The code, only through git at `SHA`**, never from the working tree: it can be at another commit and hold edits.

```bash
git -C $REPO show $SHA:<path>                 # a file; add | grep -n '<symbol>' for a line number
git -C $REPO grep -n -E '<pattern>' $SHA -- <pathspec>
git -C $REPO ls-tree -r --name-only $SHA -- <dir>
```

A claim about another repository is "not verifiable (another repository)". Do not read that repository.

## Show the gaps; do not fill them

A design is **decided** only where the document says it. When the document names a module but no package or path,
mark it `undecided`. When it names a hand-off and its purpose but not its form, give the seam an `undecided` contract
with that purpose. Write a `sketch` only when the document implies the form; the page marks it as yours. A gap that
the page shows is worth more to the approver than a guess that looks decided.

## What goes on the map

- Every new, changed and removed module, every seam end, and every module on the case's path.
- Siblings that change the same way share one box with `members` ("9 hunters").
- Kept modules fill the rest, 4 at most. Aim for 14 boxes or fewer, but never merge modules that change in different
  ways to get there: more boxes is a warning, a merged box is a wrong map. Put each module you leave off in `omitted`.
- A **seam** is a boundary where one module calls or hands data to another, and the design cares what crosses it. One
  contract that serves several callers is one seam with several `from` ends.
- A hand-off that the document names without its form is a seam with an `undecided` contract. A step between two
  modules that the document does not name at all is a hop with an `action` and no seam.
- Group modules by layer or package, and place the groups on a grid (see `row` and `col` in the fact model).

## Imports

Record a module's `package` only when the document or the code fixes it. An import joins two different packages: a call
between two files of one package is a seam, never an import. Give each import its import line at `SHA` or the
design section that sets it. A rule about what a module may import goes in `mayImport`.

## The case

The page follows one input with real values through the modules.

1. Take the document's own worked example and its figures.
2. Else take a test at `SHA` that drives the same path; `case.source` names it.
3. A value from any other source carries that source in `valueSource`. Never pair the document's figures with values
   from elsewhere without the mark.
4. With neither, leave `case` out. Never invent a case.

Write `case.today` only when the path at `SHA` differs from the designed one: a module on the path is removed, replaced or
bypassed. A design that adds a flow beside an unchanged one has no `today`.

## Checked against the code

Test every claim that the document makes about the code at `SHA`: a citation, a signature, "X has no caller", "Y does
not exist". Read the cited lines; a citation can point at lines that exist and hold something else. Sort each claim
into confirmed, contradicted, or unverifiable, with one kind of evidence (see the fact model). Line drift is a
contradiction only when the cited lines do not hold what the document says. Facts only: no advice, no review remarks.

## Words

Every answer is 1–3 sentences in ASD-STE100 Simplified Technical English:

- One idea per sentence, 25 words at most. Active voice: say who does what. Present, past or future tense.
- `must` for a rule, `can` for what is possible. Keep `the`, `a` and `an`.
- Use the names that the code and the document use, in backticks, so the reader can search for them. One name per concept.
- State what the document says. When the document is silent, say "The document does not say."

## Finish

1. Write the model to `OUT`.
2. Run `node $SKILL/scripts/check.mjs $OUT`. Fix each error by reading the code again. Never delete a fact to pass;
   when a fact is wrong, correct it, or move it to unverifiable with the reason. Repeat until no error remains.
3. Reply with: the path of the model, the count of modules, seams and hops, the warnings you kept, and four lists: the
   undecided modules and seams, the contradictions, the unverifiable claims, and the modules in `omitted`. Say whether the
   case has a today path, and where the case comes from.
