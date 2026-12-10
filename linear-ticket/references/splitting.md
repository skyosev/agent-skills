# Splitting work into a parent and children

Read this when the work holds several items. The table in `SKILL.md` says what the parent and each child carry; this file says when to split and where each item goes.

## When to split

Split when several items share a locus (usually one screen or one panel) and any of these holds:

- there are three or more distinct items;
- the items land with different people or in different parts of the system;
- the items can ship independently of each other.

Two items that must ship as one change stay in one ticket, as a short list in What.

## Where each item goes

- **A child is an item the parent's Why justifies.** An item that answers a different Why is a sibling: its own ticket with all four sections, wherever its problem belongs.
- **A child's locus is strictly narrower than the parent's.** Work that cuts across every child, such as a shared control or one treatment applied everywhere, is its own ticket that the children are blocked by.
- **Name the standard in the child, explain it in the parent.** When one existing implementation shows the target, every child names it ("match the popover of the Port field"), and only the parent says what it does. Name every part of it.
- **Provenance belongs to its observation.** The parent's provenance line covers the shared observation. A child seen apart (another claim, another screen, a later build) carries its own line and its own screenshot. A child with no observation of its own carries no provenance line.
- **One term for one thing across the group.** The parent names the term once; every child uses it.
- **Depth is a judgement, not a cap.** A group whose parent has a parent is normal. The deeper the group, the more each child must stand on its own.
- **Linear lists the children.** The parent's body leaves them out.

## Drafting and approval

Draft the parent and the children together, each in its own scratchpad file. Count each ticket against the ceiling of its role: a child against 250, the parent and any ticket with no parent against 350. Show the whole group in one approval message, parent first.
