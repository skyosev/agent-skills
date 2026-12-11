---
name: plan-explain
description: Explain a brainstorm, spec or implementation plan as one interactive HTML page — a map of the modules it adds and changes, the seams between them and what crosses each one, one real case traced across the map, and the document's claims checked against the code at a frozen commit. Use when the user types /plan-explain.
disable-model-invocation: true
---

# plan-explain

Explain this design document: $ARGUMENTS (a path to a `brainstorm.md`, a `spec.md`, a plan index `00.plan.md` or a one-task
plan `01.<name>.md`, then optionally `at <ref>`).

The page is for the person who approves the design: they know the codebase and did not write the document. It shows
the structure the design proposes against the code it will change. It explains; it does not review: no advice, no
remarks on the design. A gap in the design stays a gap on the page, drawn dashed.

You do not write the page. A sub-agent reads the document and the code and writes a fact model (JSON). Scripts in this
skill check the model against the code and draw the page from it.

## Needs

`S=<this skill's directory>`. Node runs `$S/scripts/check.mjs` and `$S/scripts/render.mjs`. Work in
`D=<session scratchpad, else ${TMPDIR:-/tmp}>/plan-explain/<document folder name>`.

## 1. Find the code repository and freeze the commit

If the document path does not exist, stop and ask.

**The repository** is the first that applies:

1. `T=$(git -C <document folder> rev-parse --show-toplevel)`. When `T` ends in `docs/process`, it is a nested process repository:
   the code repository is the one that holds it, `git -C $T/../.. rev-parse --show-toplevel`. Otherwise it is `T`.
2. The document is in no repository: the repository the document names, if it is on this machine.
3. Else stop and ask.

One repository per run. A claim about another repository is "not verifiable (another repository)".

**The commit** is the first that applies:

1. `at <ref>`: `git rev-parse --verify '<ref>^{commit}'`. If it names no commit, stop and ask.
2. The baseline commit that the document states for this repository. If the clone does not have it, fetch once
   (`git fetch origin <sha>`); if it is still missing, stop and ask. If the document states several baselines for this
   repository, stop and ask which one.
3. The tip of the remote's default branch: `git fetch origin`, then `git ls-remote --symref origin HEAD` names the
   branch (`ref: refs/heads/<branch>`), and the commit is `git rev-parse origin/<branch>`. Use the advertised branch,
   not the cached `origin/HEAD`: a fetch does not move it when the remote changes its default branch.
4. Only when the remote does not answer: the cached `origin/HEAD`, else `origin/main` or `origin/master`, else the local
   `main` or `master`. Write the fallback in `code.note` of the model ("The remote did not answer; the code is the
   cached `origin/HEAD`."). With none of these, stop and ask for a ref.

Never guess the commit from the document's date. With case 1 or 2, also find the tip of case 3 (`TIP`): the renderer
lists the cited files that changed between the frozen commit and the tip.

Tell the user the repository, the full commit, and why that commit, in one line.

## 2. Read: the sub-agent

Give one sub-agent this brief: "Read `$S/references/reader.md` and follow it." with the inputs `DOC` (absolute path),
`REPO`, `SHA` (full), `OUT=$D/model.json` and `SKILL=$S`. After the brief, add the facts you fixed in step 1:
`code.ref` (how the commit was chosen), `code.tip` and `code.note` when they apply.

The reading costs about 150k tokens; the sub-agent keeps them out of this session. Without a sub-agent tool, follow
`reader.md` yourself.

## 3. Check

```bash
node $S/scripts/check.mjs $D/model.json
```

- Fix each error with the sub-agent, or by reading the cited lines yourself (`git -C $REPO show $SHA:<path> | sed -n 'a,bp'`).
  Never delete a fact to pass: correct it, or move it to unverifiable with the reason. If errors remain after the
  fixes, render nothing and report the errors.
- Keep each warning for the hand-over.
- Then read every line that the "Checked against the code" list and the real contracts cite. Each item must say what
  its lines show: a citation can point at lines that exist and hold something else. Correct the model where it does
  not, and run the check again. The check script already ran each search again.

The fields and the rules are in `$S/references/fact-model.md`.

## 4. Render

Where the page goes:

- The document is in a session folder (`docs/process/<Y-m-d>-<topic>/`): beside it.
- Else the project has `docs/process/`: a new session folder there, `<today>-<topic of the document>`. In a git worktree,
  use the main checkout's `docs/process/` (the first line of `git worktree list`), never a new one in the worktree.
- Else `$D`; the hand-over says so.

The file name is the document's name with `.explain.html`: `brainstorm.md` gives `brainstorm.explain.html`.

```bash
node $S/scripts/render.mjs $D/model.json -o $PAGE
```

The renderer runs the check again, copies every real contract from git, and prints the files whose text is now on the
page. Keep that output for the hand-over.

## 5. Look

```bash
export AGENT_BROWSER_SESSION="$(agent-browser session id --scope worktree --prefix plan-explain)"
agent-browser set viewport 1280 900
agent-browser open "file://$PAGE"
agent-browser network requests        # one request: the page itself
agent-browser errors                  # nothing
agent-browser screenshot $D/desk.png
agent-browser set viewport 390 844
agent-browser screenshot $D/phone.png
agent-browser click '#map .box'       # a module: the panel opens at the bottom
agent-browser screenshot $D/phone-module.png
agent-browser click '#map .lbl'       # a seam, when the map has one
agent-browser screenshot $D/phone-seam.png
agent-browser press Escape
agent-browser click '#bar button'     # with a case: Trace the case
agent-browser press ArrowRight        # step through every hop
agent-browser screenshot $D/phone-hop.png
agent-browser close
```

Open each image. Check that no arrow crosses a label, that labels and boxes do not overlap, and at 390 that the active
hop's value and the Prev and Next buttons are in view. Without a case, check that the panel says the document gives no
worked example. Fix an overlap through the model: move a module to another cell, or set a layout hint
(`fact-model.md`, "Layout hints"). Then check, render and look again.

If `agent-browser` is not on `PATH`, skip the screenshots and say so. Then search the page for outside references
instead of recording requests: `grep -nE '(src|href)=|url\([^#]|@import|fetch\(' $PAGE`. The SVG namespace string is not a
request, and a match inside the model's data (`<script type="application/json">`) is text, not a request.

## 6. Hand over

- The page path, and where the page went (step 4).
- The repository, the frozen commit and why that commit; the cited files that changed since, when the renderer listed
  them.
- The gaps: the undecided modules and seams. If most modules are undecided, say that the document decides little
  structure.
- The contradictions, and the claims that could not be verified, with the reason.
- Whether the trace has a Today switch, and where the case comes from; or that the document gives no worked example.
- The modules left off the map, with the reason.
- The check warnings you kept.

End with an offer to publish the page. Offer only a tool that creates an artifact that only the user can see until
they share it: in Claude Code the built-in `Artifact` tool, elsewhere the publish tool of the `claude-artifacts` server.
Never offer a tool that makes a public link. The offer says that only the user can see the artifact until they share
it, and names what goes online: the design documents whose text the page carries (decisions, case values, ticket ids)
and the code files it quotes, from the renderer's output. On a yes, render again with `--artifact` and publish
`<page>.artifact.html`. Do not commit the page.
