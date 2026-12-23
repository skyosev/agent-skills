---
name: task-enrich
description: Add a short design sketch (types, signatures, wiring) to each task that describes a design without code, so that reviewers can judge it before implementation.
argument-hint: "<file, folder or tickets with the tasks> [request]"
disable-model-invocation: true
---

# Task Enrich

Arguments: `$ARGUMENTS`. They name the tasks and may add a request, which outranks this skill.

A task in prose hides its design until the code exists. A **sketch** shows that design early: the parts, what each one promises, and how they meet. Its reader is a peer reviewer who asks whether these are the right parts, and whether they fit together.

A sketch is a quick **proposal**. Write the design that you would pick, from the code and from what you already know, and let the review test it. The work is reading and writing: compiling and running wait for the implementation. A wrong guess costs one review comment.

## 1. Read

Read the tasks and the code that they touch, once. A **contract** is what one component sees of another: a type, a signature, a message between processes, a stored format, or who creates whom. Start to sketch as soon as you can list the contracts that each task adds or changes.

## 2. Sketch

A task that adds or changes a contract gets one sketch. Every other task stays as it is: a new value, a document, a change inside one function.

**A line belongs in the sketch when changing it would change what another component sees.** The rest belongs to the implementer.

Put the sketch at the end of its task, under `**Design sketch**`. The text of the task stays word for word. A sketch has these parts, in this order, and leaves out a part that would be empty:

1. **Declarations.** One code block with the interfaces, classes and signatures, in the language and the names of the project. Each declaration has its file, and the mark `new`, `changed` or `existing`. Bodies are left out. A dependency such as a clock or a store shows in the signature. A promise that the signature leaves open, such as an error, an order or a second call, gets a one-line comment.
2. **Wiring.** The few lines where one component creates, receives or calls another across a boundary. For a boundary between processes, one example message.
3. **To review.** At most three lines: the choices that a reviewer is most likely to dispute, and the questions that only the author of the task can answer. Each line says what the sketch assumes, and why.

Declare each contract once, in the first task that needs it. A later task uses its name, and shows only what it changes.

A sketch fits on one screen, about 40 lines. A task that needs more holds more than one design: sketch the main one, and suggest the split under **To review**.

Edit the tasks where they are. For tasks in a tracker, show the sketches to the user first, and write them there after approval.

### Example

````markdown
## Task 2: Remind customers before an invoice is due

Send a reminder three days before the due date. Send each reminder once.

**Design sketch**

```ts
// new · billing/reminders.ts
interface ReminderLog {
  /** Records the reminder. False when this invoice already has one. */
  claim(invoice: InvoiceId): Promise<boolean>;
}

class DueReminders {
  constructor(invoices: InvoiceStore, log: ReminderLog, mailer: Mailer, clock: Clock);
  /** Sends the reminders of today. A failed mail does not stop the others. */
  run(): Promise<{ sent: number; failed: InvoiceId[] }>;
}

// changed · billing/invoiceStore.ts
interface InvoiceStore {
  dueOn(day: LocalDate): Promise<Invoice[]>; // new; unpaid invoices only
}

// wiring · jobs/index.ts: the runner knows only `run`
jobs.daily("due-reminders", () => dueReminders.run());
```

**To review:**
- `claim` comes before the mail, so a crash between the two loses a reminder and never sends it twice.
- "Three days before" uses our time zone. With the customer's zone, `dueOn` needs more than a day.
````

## 3. Hand over

Read the sketches once more, together. Every name in them is declared in a sketch or exists in the code, and has the same signature in every task. Two implementers could write different bodies, and both would fit.

Then report, in a few lines, which tasks got a sketch and which needed none.
