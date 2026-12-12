# Boundary Hunter — split runs

hunter-runs reads this file on every run that it handles. Readers and checkers read it in a split run.

## Phases

- Checkers run Phase 1 steps 5 and 6, Phase 4 and Phase 5. Step 5 records the layer map, the prohibitions and the
  policy that a Basis, a boundary source and a `Policy:` withdrawal rest on; step 6 the emit settings that classify a
  TypeScript cycle's edges. None of them restores a list, so checkers skip steps 1 to 4.
- Checkers skip Phase 2: Phases 4 and 5 judge a finding from the edges, importers and declarations that it names, and
  Phase 4 finds those with searches of the whole repository, not in the graph.
- Phase 2 builds the import graph of the whole repository, on `.`, in every reader, for each language of the reader's
  area: a reader anchors only in its area, so it needs no graph of another language. A language is of the area when
  Phase 1 step 4 leaves it an eligible file. Test paths are not eligible, so a reader's manifest can name a language
  only through another area's test files; that reader builds no graph for it. Plan line:
  `Repeats    in every reader: the import graph of the whole repository (Phase 2)`

## Checker focus

For each finding, after the category's evidence bar:

1. The ownership tests of Phase 5: the category applies in the finding's language (the loaded reference's
   Applicability table); the export definition, the rewrite test, the publication rule (an open unit withdraws a Dead
   Exports finding with a `Limitation` line), the boundary-source rule and the mirror answer.
2. A `Policy:` line (Phase 1 step 5) withdraws what it names. An edge that instructions forbid and a configuration
   permits stays a finding.
3. The judgment of the loaded reference's Phase 5 block for the finding's language.

## Action checks

- The Action names the edit and what it removes. An Action that changes a published surface, a serialized shape or
  an initialization order names the risk.
- The Action of the finding's category in What to Hunt, by the edit that the language reference names: a `test only`
  Dead Exports Action names the public behavior that the test asserts after the unexport; a provable Cyclic
  Dependencies Action names the entry and the statement that fails; an External Type Leaks finding that took a member
  from Leaked Internals names, `file:line`, the inward consumer that needs the owned type.
- Some wording always passes: every category has a remedy. A checker fixes the Action and never drops a finding for
  it.

## Join

- Precedence: Within-skill precedence.
- Leaked Internals: the Location lists the export and each consumer, those in other areas included, and the anchor is
  in the reader's area. Two copies then share their locations, and the merge's near-location rule joins them.
- Cyclic Dependencies: the Location lists each edge of the cycle, those in other areas included, and the anchor is an
  edge in the reader's area. Two copies of one cycle then share their locations.
- Generic Boundary Names: two findings that name the same unit in their Unit field are candidates for one. A unit
  whose files sit in two areas anchors in each.

## Scope lines

- Once: `Layer map: {source} — {mapping} | none`.
- Per entry: `Prohibitions: {contract type, file} | none`, one entry per source: a reader reads the contract
  configurations of its area's language references. The merged line is `none` only when every completed report's line
  is `none`.
- Per unit: `Dependency Direction Violations and External Type Leaks not evaluated — no boundary source`. A reader
  writes it from its own Prohibitions line, so it differs by area. The merge keeps it only when the merged Layer map
  and Prohibitions lines are both `none`.
- Per entry: `Graph: …`, one line per language.
- Once: `Emit: TypeScript …`, from the TypeScript package, the lockfile and `tsconfig.json`. A reader with no
  TypeScript file writes none.
- Per unit: `Enumeration: …`.
- Per unit: `Limitation: …`, each of its forms.
- Per unit: `Policy: "{quoted instruction or rule}" — withdraws {category} at {sites}`.

## Recommendation entries

- Layering. Its condition: the merged `Layer map` line names a map, and the merged `Prohibitions` line is `none`. It
  names the map, and the enforcing rule of each language that a completed report loaded. Readers supply nothing: the
  merge writes the entry from the merged Scope lines, so a reader's report ends after its findings.

## Default shape

one reader
