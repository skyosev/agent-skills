# Fill the rows of one part

A part is a range of rows of `items.tsv`, the list that `scan` wrote from the old backlog. You fill these rows and write them into a file of their own. You know:

- `P`: the folder `docs/process`. The paths in the first column start there.
- `R`: the folder of the run.
- your rows, as line numbers of `$R/items.tsv`, and the file to write, such as `$R/parts/02.tsv`.

Write nothing else, and do not check the code: the review of an area does that later.

## 1. Read

1. The areas, in `$R/plan.md`.
2. Your rows: `sed -n '86,166p' "$R/items.tsv"`.
3. The remarks of `scan` whose lines lie in your part, in `$R/parts/scan.txt`.
4. The text of the old backlog for your rows, with line numbers: the lines of each row, the other lines that it names, and the `##` heading above it, which often names the session folder.

## 2. Fill

An item is deferred work that one change closes. A tab stands between the columns:

| Column | Value |
|---|---|
| source, lines | as `scan` wrote them |
| target | `{area}/{slug}.md`, `declined/{slug}.md`, or `-` for a row that writes no file |
| state | the text after `start:`: `now`, `when` and the event, or `ask` and the question. In a `declined/` row: why, and what would reopen it. In a `-` row: `structure`, or `done:`, `covered:` or `unwanted:` with the reason |
| from | the session folder that the item comes from, which its heading or its introduction names. Without one: the date and the place where it was found. It begins with a date, `YYYY-MM-DD` |
| title | the problem or the wanted change, as a sentence |
| other lines | the introduction that `scan` wrote for the item: keep it. A row that takes the text of a `covered:` row also takes the introduction of that row. Add what else the item needs, in the form `7,19-21`. Several items can name the same lines |

```text
BACKLOG.md	212-214	checkout/voucher-code-is-case-sensitive.md	when a customer reports a refused voucher, or the lookup by `vouchers.code` changes	2026-03-10-shop-88-vouchers	The checkout refuses a voucher code in lower case	198
BACKLOG.md	305-311	search/results-ignore-stock.md	when a search returns more than one page, or a customer orders a sold-out product	2026-03-24-product-search	Show products in stock first in the search results	301-303
BACKLOG.md	318-324	checkout/guest-orders-never-expire.md	ask After how many days may a guest order be deleted?	2026-04-02 review of the checkout	Guest orders stay in the database for ever
BACKLOG.md	420-426	-	done: removed in SHOP-41
```

- **Area:** the part of the system that the item is about, not its state and not the plan it comes from. Take one of the list. When none fits, leave the target empty, fill the other columns, and name the row in your reply.
- **Slug:** the problem in a few kebab-case words. An ID that code or a document already uses stands first in it: `w47-top-corner-notches-rejected`.
- **`start:`** comes from the text of the item. Take the first of these that holds:
  - The text names an event: `when`, with every event that it names. A ticket or a merge request that must decide or finish something first is an event.
  - The text leaves a choice open, needs an answer or a permission from a person, or does not say enough to act: `ask`, with the question.
  - Otherwise: `now`. A missing start condition alone is no reason for a question.
- **An item leaves only with the user's consent.** Drop an item only when its own text says that it is done, or that another one covers it. An idea that the backlog rejects goes to `declined/`. When the text says that a code comment already holds the item, the user decides in the plan: move it or drop it. Until then, its row has what you recommend. An item that only the user drops has the state `unwanted:` with the reason.
- **Two items that look alike stay two rows.** An item is covered only when its own text says so, and never when it can start `now` and the other one waits. When both wait, the `start:` of the one that stays names the events of both.

Two kinds of remark in `scan.txt` need you:

- `group:` is a `###` heading with two or more bullets that start with a bold title. The rows take each bullet as an item. When the section is one item, one row for all its lines takes the place of its rows and of the `structure` row of its heading. Its last column keeps the introduction lines that stand above the section.
- `no item:` is text that belongs to no item. Add its lines to the last column of each item that needs them, or give them a row of their own: an item, or `-` with `structure`.

## 3. Save

Write the file once, with all rows of the part and without a header line: a file in `parts/` means that its part is done. Then compare it with the list:

```sh
diff <(sed -n '86,166p' "$R/items.tsv" | cut -f1,2,7) <(cut -f1,2,7 "$R/parts/02.tsv")
```

It must show only rows that you joined or added, and other lines that you added.

## 4. Reply

Reply with these points only, each with its lines in the old backlog:

- each row without a target, and why no area fits
- each item for which the user must choose between moving and dropping it
- text that holds for the whole backlog and not for an item
