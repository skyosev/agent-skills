# The fact model

One JSON file. It is the only content source of the page: the renderer draws what the model holds and adds nothing.
`scripts/check.mjs` validates it against the code at the frozen commit; errors block the render.

A **location** is a string `path`, `path:line` or `path:start-end`, relative to the code repository's root, at
`code.sha`. Every location must exist at that commit, and its lines must be inside the file. Only a module's `where` may name a
folder (a package), and then without lines.

A **source** is a string that names the section of the design document that says it: a heading, or a heading and an
item (`"Decisions · D3"`). For a fact that comes from a linked file, prefix the file name (`"spec.md · Scope"`).

Leave out an optional field when the document says nothing for it. Text fields hold plain sentences. Backticks mark code (`Cart.Total`, `cart.go:5-9`); the page shows them as code.

## Top level

```json
{
  "title": "Discounts in the cart",         // the change in 3–7 words
  "summary": "…",                            // 40 words at most: what the design changes, and why
  "doc":  { "path": "docs/process/…/brainstorm.md", "read": ["docs/process/…/spec.md"] },
  "code": { "repo": "/abs/path/to/clone", "sha": "<40 hex>", "ref": "origin/main",
            "tip": "<40 hex>", "note": "…" },
  "groups": [], "modules": [], "seams": [], "case": {},
  "decisions": [], "openQuestions": [], "risks": [], "notChanging": [], "omitted": [],
  "checked": { "confirmed": [], "contradicted": [], "unverifiable": [] },
  "layout": {}
}
```

- `doc.read`: the other files that counted as the document (linked files, a plan's task files). The page lists them.
- `code.ref`: how the commit was chosen, as the page header says it: `"at v2.3"`, `"baseline a17d484"`,
  `"origin/main"`.
- `code.tip`: set it when the commit is the document's baseline or an `at` ref, to the tip of the default branch. The
  renderer then lists the cited files that changed between `sha` and `tip`, on the page and in its output.
- `code.note`: a fallback the page must state ("The remote did not answer; the code is the cached `origin/HEAD`.").

## Groups and modules

```json
"groups":  [{ "id": "shop", "label": "shop" }],
"modules": [{
  "id": "cart", "name": "cart.Cart", "status": "changed", "package": "shop/cart",
  "group": "shop", "row": 0, "col": 0,
  "undecided": false,
  "members": [{ "id": "web-cart", "name": "WebCart" }],
  "does": "…", "owns": "…", "mayImport": "…",
  "imports": [{ "module": "price", "at": "shop/cart/cart.go:3" }, { "module": "discount", "source": "The discount step" }],
  "externalImports": ["encoding/json"],
  "where": [{ "at": "shop/cart/cart.go:5-9" }, { "proposed": "shop/cart/discount.go" }, { "note": "the payment provider's SDK" }],
  "decisions": ["d2"]
}]
```

- `status`: `new`, `changed`, `kept`, `removed`, or `outside` (a seam end outside the change or outside the code
  repository: the front end, a vendor SDK). A kept module is on the map only as the context of a new or changed one.
- `row`, `col`: the module's cell on the map grid, from 0. One module per cell. A group's frame is the rectangle
  of its members' cells, so no module of another group may sit inside that rectangle. Put groups side by side on both
  axes; aim for 3–4 columns. Place a caller above or left of its callee where the groups allow it.
- `package`: only when the document or the code fixes it. A box with members has one only when all members share it.
  Import arrows need it on both ends.
- `undecided`: true when the document names the module but does not place it (no package, no path). The box is
  dashed and labelled "not decided by the document".
- `members`: siblings that change the same way share one box; `name` then carries the count ("9 hunters").
  Member ids share the id space of modules; a hop names a member with `fromMember` or `toMember`.
- `does` (required), `owns`, `mayImport`: the answers to *What does it do? What does it own? What may it import?*,
  1–3 sentences each. `mayImport` holds a rule ("only the port, never the adapter"); it stays text, never an arrow.
- `imports`: real or designed imports of another module, drawn as arrows in the import view. Both modules need a
  `package`, and the packages must differ. Each import gives `at` (the import line at the frozen commit) or
  `source` (the design section that sets it). "Who imports it" is derived.
- `where`: each entry is exactly one of `at` (a location; lines are optional here), `proposed` (a path the document
  proposes), `note` (a place outside the repository). An empty list means "not decided by the document".
- `decisions`: ids of the decisions that touch this module.

## Seams and contracts

```json
"seams": [{
  "id": "cart-price", "label": "Sum(items)", "from": ["cart"], "to": ["price"], "views": "both",
  "contract": { "kind": "proposed", "lang": "go", "code": "Sum(items []int, percentOff int) int" },
  "today": { "kind": "real", "slices": ["shop/price/price.go:3-4"] },
  "crosses": "…", "mustNotCross": "…", "source": "The discount step"
}]
```

- `label`: the arrow label, the contract's name in 22 characters or fewer.
- `from`, `to`: the callers and the callees. A seam may join several callers to one callee, or one caller to several
  callees, when one contract serves them all. The map draws one route per pair and the label once.
- `views`: `after` (exists only after the design), `today` (exists only at the frozen commit), or `both`. The map shows
  the `after` and `both` seams; the `today` seams appear only in the trace's Today view, when the case has a today path.
- `contract`, one of:
  - `{"kind": "real", "slices": [location with lines, …]}`: it exists at the frozen commit. The renderer copies the
    lines from git, so the page cannot misquote them. Several slices for a contract spread over a file.
  - `{"kind": "proposed", "lang": "go", "code": "…"}`: copied from the document.
  - `{"kind": "sketch", "lang": "go", "code": "…"}`: implied by the document, written by the reader; the page marks it.
  - `{"kind": "undecided", "purpose": "…"}`: the document names the hand-off and its purpose, not its form. The arrow
    is dashed.
- `today`: the contract at the frozen commit, only when the design changes it. When the ends change too (today the
  call goes to a module that the design removes), write two seams: one with `views: "today"`, one with `"after"`.
- `crosses` (required), `mustNotCross`: *What crosses? What must not cross?* 1–3 sentences each.

## The case

```json
"case": {
  "source": "the document, The concrete case",
  "input": "A cart holds two items of 100 and 250 cents, and the customer has a 10% coupon.",
  "after": [hop, …],
  "today": [hop, …]
}
```

Leave `case` out when neither the document nor a test at the frozen commit gives a worked example. Give `today` only
when the path at the frozen commit differs from the designed one (a removed, replaced or bypassed module on the path);
the page then gets an "After the design | Today" switch. `input` is 1–3 sentences with real values.

```json
{ "from": "cart", "to": "price", "seam": "cart-price", "kind": "call",
  "fromMember": "…", "toMember": "…", "action": "…",
  "value": "Sum([100, 250], 10)", "valueSource": "shop/cart/cart_test.go:12-20",
  "why": "…", "mark": "new" }
```

- `kind`: `call` (from a caller to a callee of the seam), `return` (from a callee back to a caller), or `local` (a
  step inside one module: no seam, `from` = `to`, an `action`).
- A hop crosses at most one seam, and the seam belongs to the hop's view (`both` or the same view).
- A hop between two modules with no seam gives an `action` ("loads the template"); the map draws a dashed arrow for that
  step only.
- `value` (required): the value at this hop. `valueSource`: where it comes from, when that is not the document, as free
  text (a location, or a file and its section).
- `why` (required): *Why this module and not its neighbour?* 1–3 sentences.
- `mark`: `new`, `changed`, or `same` (same as today).

## Below the map

```json
"decisions":     [{ "id": "d1", "choice": "…", "rejected": "…", "reason": "…", "source": "Decisions · D1" }],
"openQuestions": [{ "text": "…", "owner": "…" }],
"risks":         [{ "text": "…", "source": "Risks" }],
"notChanging":   ["…"],
"omitted":       [{ "name": "cart.Session", "why": "kept; on no seam the design names" }]
```

- A rule of separation of concerns that spans modules ("no new package is named `gateway`") is a decision.
- `risks`: only the risks the document names, in its words. No severity the document does not state.
- `omitted`: each module the reader left off the map, with the reason.

## Checked against the code

```json
"checked": {
  "confirmed":    [{ "claim": "…", "docAt": "Today · step 2", "evidence": { "at": "shop/price/price.go:3-4" } }],
  "contradicted": [{ "claim": "No caller uses price.Round.", "docAt": "…",
                     "evidence": { "search": { "op": "grep", "pattern": "price\\.Round\\(", "pathspec": ["shop"] }, "found": true },
                     "note": "…" }],
  "unverifiable": [{ "claim": "…", "docAt": "…", "evidence": { "reason": "another repository" } }]
}
```

Facts only, no advice. `claim` is what the document states, or a fact its design takes for granted ("the cart gets
the prices from `price.Sum`"). `docAt` is where the document makes it or relies on it. `note`, on any item, says
what the code shows ("true, but `Gate` is at line 74, not 58"). A defect inside the document alone (a typo, a wrong heading) is not an item; a file that the document links but the
code repository lacks at the commit is one (`ls-tree` evidence, `found: false`). Evidence is exactly one of:

- `at`: a location with lines at the frozen commit.
- `search` and `found`: a search that the check script runs again at the frozen commit, as argument lists, never a
  shell. `{"op": "grep", "pattern": "<extended regex>", "pathspec": ["<path>", …]}` runs
  `git grep -q -I -E -e <pattern> <sha> -- <paths>` (pathspec is optional; each path must exist at the commit); `{"op": "ls-tree", "path": "<path>"}` runs
  `git ls-tree <sha> -- <path>`. `found` states the result; it shows an absence (no caller, no file) with `false`.
- `reason`: only on an unverifiable item ("another repository", "runtime behaviour").

## Layout hints

```json
"layout": { "gapX": 80, "gapY": 64, "nodeW": 190, "labelPair": { "cart-price": 1 } }
```

All optional. `gapX` and `gapY` widen the space between cells; `nodeW` fixes the box width; `labelPair` puts a
seam's label on the route of its n-th (from, to) pair, counted from 0 over `from × to` in order. Use them to fix overlaps
that the screenshots show. Moving a module to another cell is the other fix.

## What the check script enforces

Errors (they block the render):

- Ids are unique across groups, modules, members, seams and decisions. Every reference names an existing id.
- Every module has a valid status, a name, `does`, an existing group and a free cell; no module sits inside another
  group's frame.
- Every location exists at the frozen commit, with its lines inside the file. Real contracts, import `at` and `at`
  evidence need lines.
- Every search runs again and gives the stated result; a search that fails to run is an error.
- A `reason` only on an unverifiable item, and every unverifiable item has one.
- Every import joins two modules with known, different packages, and has `at` or `source`.
- Every hop has a value, a why and a mark, and follows the hop rules above.
- A case has a source, an input and at least one hop after the design.
- No text in the model, and no line a real contract quotes, matches a secret pattern.

Warnings (they go to the hand-over): a summary over 40 words; an answer (`does`, `owns`, `mayImport`, `crosses`,
`mustNotCross`, `why`) over 3 sentences, or a sentence over 25 words; more than 14 boxes.
