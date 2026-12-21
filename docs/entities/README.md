# Entities are blocks

This folder describes how we think about the things in the todo app. Each
entity is a block, in the sense of a block in Minecraft. A new block is not a
new table. It is a new piece of the game, and adding it means deciding how it
behaves when it meets every other piece.

Game design thinking, not foreign keys. Water next to lava makes obsidian.
Redstone next to a piston pushes it. Those rules make the game, and nobody
derives them from a schema. In the same way, an open Waiting condition keeps
the Tasks that wait for it off Home, and completing a Task releases the Tasks
that wait for it. Each rule is a decision someone made on purpose.

So we prefer specific blocks with specific behavior over generic ones. A typed
Preference that flags a movie without original audio beats a generic Note that
holds the same sentence and does nothing with it.

## What every block decides

Each block has a card in this folder. A card answers these questions, in this
order:

1. What it is: one paragraph in the user's terms, with an example.
2. Why it is its own block: the behavior that only it has.
3. Rules: the few invariants that define it.
4. How it looks: its visual identity and where it appears.
5. Interactions: what happens when it meets each other block, each place, each
   workflow, and an agent. A missing interaction is named and is deliberate.
6. Left out on purpose: ideas we rejected for this block.
7. Ideas: open product ideas for this block.

Cards describe the product. How a block is stored, synchronized, and served
lives in the code and in [`storage.md`](../storage.md) and [`mcp.md`](../mcp.md).

## Blocks today

- [Task](task.md): one line of work.
- [Project](project.md): an outcome that groups work and shows how much
  attention it needs.
- [Waiting condition](waiting-condition.md): something Tasks wait for that a
  person must check.
- [Medicine](medicine.md): a daily routine of doses, with its Doses, or a
  medicine taken as needed, with its Intakes.
- [Night routine](night-routine.md): the built-in checklist before bed, one
  page per night.
- [Recording](recording.md): a voice note captured with one tap.
- [Shopping item](shopping-item.md): one thing to buy, on the Shopping list.
- [Prompt](prompt.md): a question an agent asks you, answered in the app.

## Interactions

Read a row as "this block, when it meets that one".

| | Task | Project | Waiting | Medicine | Night routine | Recording | Shopping item | Prompt |
|---|---|---|---|---|---|---|---|---|
| **Task** | Shares one manual order. Can wait for another, in any Project, never in a loop | Belongs to at most one. Can wait for one until it is Done | Can wait for any number. Completing a Project Task offers to add what the Project now waits for | A restock Task belongs to it, shows 💊, and asks how many pills you got when completed | None | Refers to at most one, and opens it from the editor | None | None |
| **Project** | Deleting it deletes its Tasks. Active, Waiting, or No next step follows from whether its open Tasks are blocked. Done releases the Tasks that wait for it | None | Its "Waiting on" lists the conditions that hold its Tasks. Deleting it leaves them | None | None | None | None | None |
| **Waiting** | Keeps the Tasks that wait for it off Home until it is resolved | Names the reason a Waiting Project waits | Each resolves on its own | None | None | None | None | None |
| **Medicine** | A low supply adds one restock Task. Deleting it leaves its Tasks loose | None | None | Each Medicine has its own Doses, or its own Intakes when taken as needed | None | None | None | None |
| **Night routine** | None | None | None | None | One per user. Each night is a copy of the one before | None | None | None |
| **Recording** | Lists the open Tasks that refer to it. Deleting it keeps them without the link | None | None | None | None | Each stands alone. Only its transcript is added after saving | None | None |
| **Shopping item** | None | None | None | None | None | None | Shares one manual order | None |
| **Prompt** | None | None | None | None | None | None | None | Each stands alone. Only opening and answering it change it |

Medicine stands apart from Projects on purpose. It never changes how much
attention a Project needs; only its restock Tasks reach Home. The Night routine
stands apart from every block: its steps are not Tasks and never reach the work
lists. Shopping items stand apart the same way: they live on their own list.

Places and agents:

| | Home | Upcoming | Projects | Medicines | Agents |
|---|---|---|---|---|---|
| **Task** | Open Tasks with an arrived date or none, loose or in an in-play Project, that nothing blocks | Tasks with a future date, blocked ones dimmed | Inside its Project, blocked ones dimmed in order | | List, add, edit, complete, reopen, set repeats, add and remove blockers, link to a Recording |
| **Project** | | | Grouped by attention, each with its own workspace | | List, add, edit, change state, delete |
| **Waiting** | | | In each Project whose Tasks it holds, and in the Waiting list | | List, add, resolve, delete |
| **Medicine** | Its restock Tasks, as loose Tasks | | | Its own list and detail | List only |
| **Night routine** | A 🌙 button from its opening time | | | | None |
| **Recording** | A mic button that starts one | | | | List and read transcripts with their Tasks |
| **Shopping item** | The Shopping option in the add drawer | | | | List, add, edit, move, buy, put back |
| **Prompt** | A button that counts unanswered Prompts | | | | Ask, wait, read, list, delete |

## Removed blocks

Capture was the first block: a raw thought dropped into an inbox and processed
later into a typed Task. The split proved premature, because the user worked in
one list. Task absorbed Capture's role as the entry point, together with its
optional date and manual order. The reasoning is in
[`todo-single-list-overview.md`](https://github.com/juanibiapina/zero/blob/574911e0df656ba5923198819c9ec5d061f623c6/docs/plans/todo-single-list-overview.md).

After made a whole Project wait until another Project was Done, and Waiting
conditions belonged to one Project. Both blocked a Project, but Projects mix
Tasks you can do with Tasks you cannot, so a Project-level hold either hid
doable work or left blocked Tasks on Home. Blockers on Tasks replaced both: a
Task waits for another Task, a Project, or a condition, and a Project's status
follows from its Tasks. A Project that waits as a whole goes to the Backlog.

## Candidate blocks

These are ideas, not plans:

- Person: first class, with a round avatar. Connects to Tasks and Projects, so
  you can see how many people a piece of work touches. Seeded from Google
  Contacts, with family shown clearly and where you first met someone.
- Vault and typed notes: notes shared across Projects. We would rather have many
  typed notes with behavior than one generic Note.
- Preference: a written taste, such as "I strongly prefer original audio
  movies", that the system checks in context and flags when something breaks
  it.
- Workflow: such as "process email" or "watch a movie in the cinema". Each
  block it touches adds its own influence. A template can create Projects.
- Email: attaches to something, likely a Project. Shown with its attached
  blocks and suggested updates that you accept, reject, or discuss.
- Session: an AI session with tools for every block, which shows every block it
  read or saved.
- Domain blocks such as Movie ticket, Trip, Invoice, Bill, Delivery,
  Newsletter, Album, and Wallet.

Problems that motivate these blocks:

- Zero booked a movie in the calendar but ignored that the confirmation named
  two tickets, so another Person was coming.
- Zero's email workflow did not follow a safe ticket link to learn more.
- Movie tickets belong in Google Wallet without asking.
- A movie Project could ask for a review and a photo with the poster after the
  show, and ask who came.

Parked ideas: a timeline that feels like a game, and Project slots that start
at one to teach the game.

## Open questions

- Can the code refuse to build when a new block does not wire its required
  interactions? For a Task's parent, yes: every Task rule switches on the
  parent kind, so a new kind does not compile until each rule handles it.
- Do we list the interactions a block allows, or the ones it forbids?
