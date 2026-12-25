---
name: tidy-docs
description: Sort a repository's docs into living docs and docs/process, one session folder per topic, and make docs/process a git repository of its own, synced to a remote.
argument-hint: "[repository path] [request]"
disable-model-invocation: true
---

# Tidy Docs

Arguments: `$ARGUMENTS`. When the first word is a directory, it is the repository, and the rest is the request. Otherwise the repository is the current one, and every word is the request. An instruction in the request outranks this skill.

A repository's documents have two homes:

- **Living docs**, in `docs/` outside `docs/process/`. They ship with the code and describe the system as it is: how to use it, run it and build on it, and why it has its shape.
- **Process**, in `docs/process/`: brainstorms, specs, plans, reviews, issues, probes, experiments, reports and handoffs. It does not ship with the code. Its home is a git repository of its own, nested in the main one, ignored by it, and synced to a remote of its own (section 5). A fresh clone and a git worktree of the main repository then do not contain it.

You analyse the repository, write a plan and stop. You carry the plan out after the user confirms it.

## 1. Read

The scope is `docs/` and each folder at the repository root that holds plans, specs, issues or reports, such as `plans/`. `docs/process/BACKLOG.md` and `docs/process/backlog/` are not in the scope, and their files stay where they are: `/tidy-backlog` sorts them. `move.py` still corrects their links to a document that moves. A `docs/` folder of a subproject, such as `frontend/docs/`, is a follow-up: name it in the plan.

- `git status` of the main repository and, when it exists, of `docs/process`. Both must be clean, apart from the tidy's own plan folder (section 6). Otherwise list the changes and ask the user to commit or stash them.
- `git -C docs/process rev-parse --show-toplevel`: a path equal to `docs/process` means nested; the repository root means tracked by the main repository; nothing means not versioned.
- `git check-ignore -v docs/process`: where the ignore rule lives, if there is one.
- `git -C docs/process remote -v`: the remote of a nested repository, if it has one.
- `.vscode/settings.json`, if it exists, and whether git ignores it (`git check-ignore -q .vscode/settings.json`).
- The current branch of the main repository.
- Every file in the scope: its name, its first lines, and its date.
- Every reference into process from outside it: `grep -rn 'process/'` over the living docs, `CLAUDE.md`, `AGENTS.md`, `README.md` and the code.

## 2. Sort each document

For each file and folder in the scope, ask: does a person or an agent in a fresh clone need it to understand, run or change the system as it is now?

- **Yes: living.** It stays in `docs/`, in the folder it has.
- **No: process.** It records a moment: a plan or spec, an issue with a `Status:` line, a dated report, review, audit, benchmark, comparison or handoff, or a document that a newer one replaces.

Two cases are settled:

- **ADRs are living**, in `docs/adr/`. The brainstorms, research and probes that led to an ADR are process.
- **A process document that living docs send readers to for details is living.** A living doc links to it for details that the living doc does not give, or `CLAUDE.md`, `AGENTS.md` or `README.md` tells readers to read it before they work on an area. It stays in, or moves to, `docs/`, under a name without a date, beside the living doc that sends readers to it (`docs/stack.md` and `docs/stack/`). The rest of its session folder stays in process. The plan adds a backlog item to distill it into living docs. The rule applies to links from documents that are living before the tidy, not to links from the documents it makes living.

Any other reference into process, such as a pointer to where work is tracked or an ADR that cites the brainstorm behind it, leaves its target in process: `move.py` updates the path. The plan adds a backlog item for the living docs that a fresh clone cannot follow.

Sort by what a document is, not by whether it is still correct. A living doc that no longer matches the code stays living and gets a backlog item.

## 3. The layout of docs/process

```
docs/process/
├── BACKLOG.md                 the backlog: its rules and areas, or its items when it is not tidied
├── backlog/{area}/{slug}.md   one open item for each file; rejected ones in backlog/declined/
├── README.md                  optional: the conventions of the process repository
└── {Y-m-d}-{topic}/           one session folder per topic, holding everything made for it
    ├── issue.md               the ticket or the backlog item that starts the topic
    ├── brainstorm.md          brainstorm
    ├── spec.md                grill-reverse
    ├── 00.plan.md, NN.*.md    implementation-plan
    ├── tasks/00.plan.md, tasks/NN.*.md    task-breakdown
    ├── {Y-m-d}-senior-review-{model}.md    senior-review; the date stays in the name
    ├── review-brainstorm/, review-spec/, review-plan/, review-<report name>/, tasks/review-plan/    feedback-give, feedback-get
    └── probes, research, reports, handoffs, under any name
```

- **Folder name:** a session folder that has this form already keeps its name. A new one takes the date of the topic's oldest document, then kebab-case words for the topic, with a ticket id first when there is one. Take a date from a file name when it has one, else from git: `git log --diff-filter=A --format=%ad --date=short -- <path> | tail -1`.
- **One topic, one folder:** documents share a folder when they share a slug after the date, or a ticket id in their names or titles. Every other pairing is a decision for the user in the plan. Work made together, such as a batch of plans with one index, stays together as one topic.
- **File names:** a file whose name carries its date and topic gives both to the folder and takes the name the tree shows for its kind: `brainstorm/2026-07-29-x.md` becomes `2026-07-29-x/brainstorm.md`. An issue file becomes `issue.md` in a session folder of its own. When no work has started on it and `BACKLOG.md` has a line `## Areas`, it becomes a backlog item instead, by the section Add of that file: `moves.tsv` gives it the path `docs/process/backlog/{area}/{slug}.md`, and after the move you add the header, and the line of a new area. Search the backlog for its subject before you write that path. When an open item covers it already, the issue file becomes `issue.md` in a session folder as before, and the item gets what is new in it, with a link to it. The plan names both. Every other file keeps its name, and a folder moves as one unit with its contents unchanged.
- **Side folders:** a folder beside a document of the same name (`brainstorm/x/` beside `brainstorm/x.md`) holds that document's probes and samples. Its files go straight into the session folder, where the `brainstorm` skill puts them today. A name that clashes is a decision for the user.

## 4. What a tidy changes

The plan changes these things, and only these:

- where files and folders live, and the file names that section 3 sets;
- the links and path mentions that a move breaks: `scripts/move.py` fixes them in markdown files. You fix by hand each mention of a folder whose files go to different places, and each path in another file under `docs/`, such as a probe script. Make no hand fixes in a finished record, such as a dated report or a closed plan: its words describe how things stood then;
- the git setup of `docs/process` (section 5);
- new or extended backlog items. Read `tidy-backlog/references/add-an-item.md`, beside this skill's directory, and follow it. In a backlog that is not tidied, new ones stand at the end of `BACKLOG.md` under `## From tidy-docs (<Y-m-d>)`, one `###` item each: what, why it waits, and what would start it. An item that you extend keeps each sentence that is still true.

Every other problem the analysis finds becomes one of those items: a living doc to distill or correct, an ADR without a status, a code comment that names a process file, a link that was broken before the tidy.

Nothing is deleted. A document that a newer one replaces moves to process.

## 5. Git setup of docs/process

The plan's Decisions offer what the setup of `docs/process` lacks:

- **A repository of its own**, when the main repository tracks `docs/process` or nothing versions it. Recommend it: the process documents then stay out of every clone of the code. When the user declines, the tidy still sorts the folders, and git stays as it is.
- **A remote**, when the process repository has none. Ask which one:
  - **a branch of a shared specs repository**: one branch per project, named after the main repository's folder, and never merged into the shared repository's default branch. Offer it first when the user's instructions name such a repository.
  - **a repository of its own**, empty, at a URL the user gives;
  - **none**: the process repository lives on this disk only.

  Check that the remote is private, for GitHub with `gh repo view <url> --json visibility`. When it is public, say so in the decision, and recommend a private one. When the main repository's remote has another owner than the remote the user names, say so in the decision: this project's process documents would leave its owner's hosting.
- **VS Code settings**, when `docs/process` is nested or becomes nested, and `.vscode/settings.json` lacks these keys. Recommend them: VS Code does not find a git repository that is two folders deep and ignored, and it can hide ignored folders in the Explorer.

  ```jsonc
  "git.scanRepositories": ["docs/process"],
  // Keep gitignored paths visible in the Explorer, otherwise the nested repos
  // disappear from the file tree entirely.
  "explorer.excludeGitIgnore": false,
  ```

  Create the file when it does not exist. Otherwise add only the missing keys, add `docs/process` to an existing `git.scanRepositories` list, and keep the other keys and comments. Unless git ignores the file, the change is a commit in the main repository, and it reaches every user of the repository: say so in the decision.

**The ignore line:** when `git check-ignore` found a rule, it stays where it is. A shared repository keeps it in `.git/info/exclude`, outside its `.gitignore`. When there is no rule, add `docs/process/` to `.gitignore`.

After the moves, stage them with `git add -A` in each repository. Both repositories were clean at the start, so this stages only the tidy. In the main repository, the ignore line comes first: a `git add -A` without it stages the nested repository as an embedded one.

- **Tracked by the main repository:** commit the moves in the main repository first. Then split the history of `docs/process` into a repository of its own:

  ```sh
  git subtree split -q --prefix=docs/process -b process-history
  git rm -r -q --cached docs/process
  git -C docs/process init -q
  git -C docs/process fetch -q "$PWD" process-history
  git -C docs/process reset -q FETCH_HEAD
  git branch -D process-history
  ```

  Then add the ignore line, stage it with `git add` of that one file, and commit it with the removal. The old commits of the main repository, and its remote, still hold the process files. Rewriting that history is a separate decision for the user.

  Git overwrites ignored files when it checks out a commit. So a checkout of a main-repository commit from before the split writes the old process files over `docs/process`, and the next checkout of a later commit deletes them. When the tidy sits on a branch of its own, bring the default branch up to it with `git fetch . <branch>:<default branch>` before you switch to the default branch. Other branches and worktrees from before the split meet the same problem: say so in the report, with the fix `git -C docs/process checkout .`.
- **Nested:** a move within `docs/process` is a commit there. A move between the two repositories is a removal in one and an addition in the other.
- **Not versioned:** `git -C docs/process init`, then add the ignore line.
- Commit on the branch the plan names.

Connect the remote after the last commit. With `P=docs/process` and the URL the user gave:

- **A branch of a shared repository**, with `B` the name of the main repository's folder:

  ```sh
  git -C $P remote add origin <url>
  git ls-remote --exit-code --heads <url> "$B"   # exit code 2: no branch has this name yet
  git -C $P push -u origin "HEAD:$B"
  git -C $P config push.default upstream          # a plain `git push` then goes to $B
  ```

  When the branch exists already, stop: it is a decision for the user.
- **A repository of its own:** `git -C $P remote add origin <url>`, check that `git ls-remote <url>` prints nothing, then `git -C $P push -u origin HEAD`.

Push only the process repository, and only after the user confirms the plan. The report says how a fresh clone gets `docs/process` back: `git clone -b <B> --single-branch <url> docs/process`, or `git clone <url> docs/process`.

## 6. Write the plan

Write `moves.tsv`, one move per line: `old<TAB>new`, relative to the repository root. Put it in `docs/process/{today}-tidy-docs/`, beside the plan. Set `M="python3 <this skill's directory>/scripts/move.py"` and run `$M plan <repository> <moves.tsv>`. It refuses a missing source, a target that exists, or two moves to one target, and it lists the files whose links the moves change.

Then write `plan.md` in that folder, with these parts in this order:

1. `# Tidy docs: <repository>`, then one paragraph: what moves where, the count of moves and of relinked files, and how many decisions wait for the user.
2. `## Result`: the tree after the tidy, with `← <old path>` beside each item that moves. An unchanged folder is one line.
3. `## Hand fixes`: each reference that `move.py` cannot fix (section 4), with its file and line and the new text.
4. `## Decisions`: each open question, such as an uncertain pairing or an unclear sort. Give its options with their costs, and your recommendation first.
5. `## Git`: the setup steps of section 5 that apply, and each commit with its repository and branch.
6. `## Backlog`: the items the tidy adds or extends, each with its path when the backlog is tidied.

`moves.tsv` is the list of moves. The plan does not repeat it.

In chat, show the Result tree and the path of `plan.md`, and ask the Decisions with AskUserQuestion when you have it. Then stop.

## 7. Carry it out

After the user confirms:

1. Update `moves.tsv` and `plan.md` with the user's answers.
2. Run `$M apply <repository> <moves.tsv>`. It rewrites the links, moves the files, and lists each link that worked before and is broken now. Fix each listed link, then make the hand fixes of the plan.
3. Add or extend the backlog items.
4. Set up git and commit, as in section 5 and the plan's Git part.
5. Check: `git status` is clean in both repositories, `git -C docs/process rev-parse --show-toplevel` prints `docs/process`, `git -C docs/process status -sb` shows no commit ahead of a remote, and `git grep -n 'process/' -- docs` in the main repository finds only the references that the plan keeps.

Report the commits, the backlog items and the follow-ups in a few lines.
