# Security Hunter — split runs

hunter-runs reads this file on every run that it handles. Readers and checkers read it in a split run.

## Phases

- Checkers run Phase 1 steps 1 to 6, Phase 3 and Phase 4. Step 5 restores the all-file list that step 4 writes, and
  records the language versions, boundaries, auth and deployment evidence that a Severity and a remedy rest on; step 6
  the policy that marks a finding `accepted by policy`.
- The all-file and manifest scans of Phase 2 and the deployment evidence of Phase 1 step 5 read `<run>/all.txt`, which
  a reader builds from the whole-scope manifest (Reader rules). They read the whole scope in every reader, whatever its
  area. Plan line:
  `Repeats    in every reader: the all-file scans and the deployment evidence (Phase 1 step 5, Phase 2)`

## Checker focus

For each finding, after the category's evidence bar:

1. Repository policy (Phase 1 step 6): a policy drops no finding and changes no Severity. A covered finding's evidence
   ends with `accepted by policy`, and the `Policy:` line names it. An allowlist or a sanctioned use that the policy
   claims is verified in the code.
2. The Phase 4 block of `security-common.md` and of the loaded reference for the finding's language.
3. Severity: outside Hardcoded Secrets, Critical needs the traced path; a path whose boundary auth could not be
   determined takes High and says so in the evidence field. An untraced path, or a hash whose role cannot be read, is
   no finding.

## Action checks

- A remedy is proposed only when the recorded version supports it. With a version `unknown`, the Action names the
  version that the remedy needs (Phase 1 step 5).
- The Action is a form that the category's **Action:** and the language reference name: Unvalidated Boundary Input
  selects fields at runtime, never with a type that removes no field at runtime, and rejects a value, never coerces or
  defaults it.
- Some wording always passes: every category has a remedy. A checker fixes the Action and never drops a finding for
  it.

## Join

- Precedence: Within-skill routing.
- No key: an Injection finding's Location lists the sink, the source and each hop of its Path, and an Auth Gaps
  finding's lists the peer route, those in other areas included. Two copies then share their locations, and the
  merge's near-location rule joins them.

## Scope lines

- Per entry: `Boundaries: …` and `Auth: …`. Phase 1 step 5 finds them with each loaded reference's inventory scans,
  which read the area's language lists. The merge writes each boundary kind and each way of applying auth once, with
  the files of every report.
- Per entry: `Language versions: …`, one entry per language and per resolved library.
- Once: `Deployment evidence: …`, from the all-file list, which every reader builds from the whole-scope manifest.
- Counted: `Untraced: {N} candidates (budget)`.
- Per unit: `Policy: "{quoted instruction}" — accepted by policy: {category} findings {#, #} at {boundary}`. It cites
  finding numbers.

## Recommendation entries

- Rate limiting. Its condition: the repository applies no limiter anywhere; the merge checks it once, over the
  repository. A reader whose area has a credential route supplies the entry with its area's credential routes,
  whether or not its area shows a limiter: it does not check the condition. The merged entry names the credential
  routes of every area, and says that a gateway may provide the limit.
- Taint analyzer. Its condition: the repository runs none (one `rg` for its configuration, or its name in a CI
  workflow). It names the taint tool that each loaded language reference names, Semgrep Community Edition, or
  CodeQL. Readers supply nothing.

## Reader rules

- Build `<run>/all.txt` from `<snap>/whole-scope.txt`, as a one-reader run builds it from the raw manifest
  (`security-common.md`, All-file list): every committed file when it is the one line `.`, else its paths, test paths
  included. Step 5's deployment evidence and the all-file scans then read the same files as a one-reader run.
- A hit of the all-file and manifest scans belongs to the area whose `<snap>/owned.txt` lists its file. Only that
  area's readers trace it and count it in `Untraced`; the others read the file as context.

## Default shape

one reader
