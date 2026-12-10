---
name: linear-ticket
description: Use when creating a new Linear ticket (issue) from a bug, an observation or a request, or when splitting work into a parent ticket and its children.
disable-model-invocation: true
---

# Linear Ticket

The product owner reads the title, Why and Desired Outcome, to learn what goes wrong without the work. The engineer reads What and the Acceptance Criteria, to learn what to change and how to check it.

The Reader section and the Writing rules of the `pr-description` skill (`../pr-description/SKILL.md`, from this skill's directory) apply to every ticket, with three changes:

- The Acceptance Criteria have as many items as there are results to check.
- Why uses no code names (functions, fields, files, ticket numbers), because its reader is not an engineer.
- A requirement uses "must".

## 1. Read the board

Read what the ticket depends on: the parent, the related tickets, a search for duplicates, and the titles of the team's recent tickets. For a ticket with a parent, follow the parent links upward to the ancestor that holds the group's Desired Outcome, and collect every ruling on the way. Take the title format and the provenance fields from the project's instructions; they outrank recent titles.

Done when you can name the parent's Why, the owning ancestor's Desired Outcome, those rulings, the title format, and any duplicate. When the work holds several items, read `references/splitting.md` in this skill's directory now.

## 2. Draft

First write the reader line: one sentence that names who reads the ticket and which words they already know. Where you disagree with the notes, draft what they say. Then write the draft into a scratchpad file, in this shape:

```markdown
# What?

<the task in one or two sentences: what must change, and where a user or a caller sees it>

**Example.** <one case with real values>
- Today: <what happens>
- Required: <what must happen>

<the observation, then its provenance line>

<each ancestor's ruling on a subject that this ticket's What or criteria name, copied with its marker>

>>> <a title that names the content>
<reference that only some readers need>
>>>

# Why?

<the consequence: what goes wrong for a user, a claim or the business without this work> <at most two more sentences>

# Desired Outcome?

<the state that resolves the Why, as requirements>

# Acceptance Criteria?

- [ ] <one result that this ticket changes>

# Not in this ticket

- [KEY-N](<issue URL>): <what that ticket does>
```

A ticket with a parent carries What, Why and Acceptance Criteria. Every other ticket carries all four sections.

**What** states each requirement as an input and the result that a user or a caller sees. Several cases go in a visible table: input, today, required. The steps the code takes (what it splits, looks up or checks first), a code path and a file name are the engineer's choice: they go on the Left out list. The Example appears when the work changes what a user sees.

**The observation** stays in What, with its provenance line right after it: the fields that the project's instructions name, else the environment, each build, the time (UTC) and the URL of the object. For a value you do not have, write a visible placeholder such as `<frontend bundle>`, finish the whole draft, and ask for the value in the approval.

**Why** answers one question: what goes wrong if nobody does this work. Its first sentence names who loses what: "An SOF read in the wrong time zone starts laytime three hours early, so the claim overstates demurrage." A cause, a background fact or a blocked ticket comes after it. A requirement goes in Desired Outcome, a specification in What, and a citation in one clause beside the claim it supports.

**Acceptance Criteria**: each criterion is one sentence that checks one result this ticket changes, and the assignee can check it alone. It states a condition: "A defaulted field says it is a default." A behaviour that stays as it is goes into a fold of cases.

**An open decision that someone else owns** becomes its own ticket, linked as blocking every ticket it gates. Their criteria leave its answer open. Its Why opens with "Until <owner> decides," and then the harm from the first sentence of the blocked ticket's Why.

**A fold** is `>>> <title>`, its content, and `>>>`, each on its own line. It holds text for people (cases, tables of sources, measured numbers) under a title that names it. Linear's server suggests an "Agent notes" fold; in a ticket, agent detail goes on the Left out list. Every requirement fact (a fact that changes the required result) stays in the ticket, visible or in a fold.

**`# Not in this ticket`**, optional and last, links each nearby ticket that a reader could take as part of this one.

**A ruling** is a decision that a named person made, with its date, in the notes or on the board; any other rule is a requirement. A ruling sits beside the thing it settles, opens with `**Ruling (<person>, <date>):**`, and names its ground: a quoted document, a trade practice, or one sentence of reasoning. A ruling that changes the scope says so in its marker.

**A parent and a child** split the sections like this:

| Section | Parent | Child |
|---|---|---|
| Why | the reason the group exists | its own reason, short |
| Desired Outcome | the group's outcome, once | none: the owning ancestor's stands for it |
| What | the group's scope, the standard the children match, the shared observation | its own locus and defect, the standard by name, its own observation if any |
| Rulings | each ruling about the group | each ancestor's ruling on a subject it names, repeated in full with its marker |
| Acceptance Criteria | only those no single child can check, else "acceptance lives in the children" | its own, checkable without the other children |

The test: an engineer can start a child without opening its parent.

**An image**: read `references/images.md` before you place or upload one.

## 3. Check

Four passes:

1. **Facts.** Check each claim against the notes and the tickets of step 1, and find in the draft each requirement fact of the input and each ancestor's ruling on a subject that the ticket names. Read the first sentence of each Why alone: when it names no user, claim or caller that loses something, rewrite it. Note what you could not verify.
2. **Clarity.** Dispatch a cold reader: a fresh subagent that gets the path of the draft and the reader line, and nothing else. It reports the problem and the change in its own words, what it guessed, every word the text did not explain, and every criterion the assignee could not check without asking. Fix the sentences behind a wrong restatement; a fix replaces a sentence. With no subagent, list every project noun beside the sentence that explains it; a noun without one is a finding.
3. **Length.** For each sentence of What, Why and Desired Outcome ask: does an earlier sentence already say it? Can the reader find it faster elsewhere? Would the reader miss it? Cut it unless the answers are no, no, yes. Move reference that only some readers need into a fold. Then count:

   ```bash
   python3 <this skill's directory>/scripts/prose_words.py <absolute path of the draft>
   ```

   The ceiling limits the `prose` count: **250 for a ticket with a parent, 350 for any other ticket**. While a ticket is over, cut or fold again.
4. **Linear text.** Write an issue reference as `[KEY-N](<bare issue URL>)`, a row number as "row 47", and a dotted name in backticks (`holiday.to`).

Done when every pass is clean, and each ticket is at or under its ceiling or the report says why not.

## 4. Report and approve

Show the user this one message. Write to Linear only after approval.

```
<for each ticket:>
<title> · <prose> prose words (ceiling <n>) · draft: <path>
Team <team> · parent <ticket or none> · assignee · priority · blocks · blocked by · related · images <where, or none>
<the body, in full>
<then, once:>
Length cuts (<n>): "<cut words>" (<the question it failed>)
Left out (ask for any): <background fact> (<where it lives: the notes, a ticket, the code>)
Not verified: <claim> (<the check it needs>)
Over ceiling: <section>: <why a reader needs it>
Needs your answer: <each placeholder, question about scope, and disagreement with the notes>
Approve or edit:
```

After an edit, show the message again. When the user declines, write nothing.

After approval, create the parent first, then each child with the parent's ID, then the relations (`blocks`, `blockedBy`, `relatedTo`). An image goes last (`references/images.md`). Read the saved body in each result and fix any text that Linear converted. After a failed write, read what exists, report it, and create nothing twice.
