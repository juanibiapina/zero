# Task

## What it is

A Task is one line of work: "buy milk", "call the breeder", "renew passport".
It is the entry point of the app. Anything you jot down becomes a Task. A Task
can stand alone (a loose Task) or have one parent: a Project or a Medicine.

## Why it is its own block

Task is the only thing that goes in the list of work. It owns the things a list
needs: a text, an optional date, an optional repeat, a place in the manual
order, completion, and what it waits for. Everything else in the app either
groups Tasks or is something a Task waits for.

## Rules

- Home shows an open Task when its date has arrived or it has none, it is loose
  or its [Project](project.md) is in play, and nothing blocks it. To do a
  blocked Task anyway, remove its blocker.
- A Task can wait for other Tasks (in any Project, or loose), for Projects, and
  for [Waiting conditions](waiting-condition.md). These are its blockers. It is
  blocked while any of them is open: a Task until it is completed or its
  Project is Done, a Project until it is Done, a condition until you resolve
  it. A blocker that is deleted no longer blocks.
- Blockers never form a loop. A Task cannot wait for itself, for its own
  Project, or for anything that already waits for it, across Projects too.
- A date never brings a blocked Task to Home. It shows on its day once nothing
  blocks it.
- A future date parks any Task in Upcoming. It returns to Home on its day.
- A Task in a Backlog or Done Project never reaches Home.
- A repeating Task stays one Task. Completing it moves it to the next date.
  "Every" counts from the planned date and can stay overdue to catch up. "Every!"
  counts from the day you complete it. The Task leaves only when the repeat ends.
- There is one manual order. Home and each Project show slices of it, and moving
  a Task in either place moves it everywhere.
- Completion happens at once and can be undone.
- Dates follow the user's local day.

## How it looks

A row with a circle to complete it and its text. A repeating Task shows a small
repeat mark and its rule under the text, such as "every Monday" or "after
completion". Typing a date or repeat into the title highlights the phrase and
turns it into the schedule. Tapping the phrase keeps the words as plain text.

A blocked Task is dimmed, its circle is dashed, and one line under the text
names the first thing it waits for, such as "Waiting: Gas bill arrives" or
"After Find the divorce doc +1". The editor has a "Waits for…" chip that opens
the blockers sheet: the current blockers with Remove (and Resolve for
conditions), "After the task above" as one tap, and one search field that
offers a new condition from the typed words, open conditions, Projects, and
Tasks. Options that are not allowed say why. When a blocker goes, the toast
says where the released Tasks went, and they flash once in their list.

## Interactions

- Task: can wait for another Task. Completing that Task releases it, and Undo
  blocks it again.
- Project: a Task belongs to at most one Project. Deleting a Project deletes
  its Tasks. Moving a Task into a Project keeps its date. A Task can also wait
  for a Project until it is Done.
- Waiting: a Task can wait for any number of conditions. Completing a Project
  Task offers "Waiting…", to record what the Project now waits for and which of
  its Tasks that holds.
- Medicine: when a Medicine's supply gets low, Zero adds a loose 💊 Task
  "Buy <name>" under it. The Task is yours from then on: Zero never renames,
  dates, or deletes it. Its detail shows "For <Medicine>" instead of the Project
  picker and opens the Medicine. Completing it first asks how many pills you
  got; saving adds them and completes the Task, and Undo takes both back.
  Deleting the Medicine leaves the Task loose.
- Recording: a Task can refer to the Recording it came from, usually because
  an agent made it from a voice note. The editor shows the Recording's title
  under the Project, and tapping it opens the Recording. A Task refers to at
  most one Recording, and the link goes away when the Recording is deleted.
- Home: shows the Tasks that are open, available today, and not blocked.
- Upcoming: shows open Tasks with a future date, grouped by day, blocked ones
  dimmed with their reason.
- Quick add in a Project: the "Then" toggle makes each new Task wait for the
  one added before it.
- Quick add: while you type a new Task, Zero suggests the Project it most likely
  belongs to. Choosing a Project or "No project" by hand ends the suggestion.
- Agents: list, add, edit, complete, reopen, set repeats, add and remove
  blockers, and link a Task to its Recording. Completing a restock Task over
  MCP does not add pills.

## Left out on purpose

- Priorities, subtasks, and labels. They went unused in Todoist.
- A separate inbox. See Capture under Removed blocks in the
  [README](README.md).
- A separate "take on" step.

## Ideas

- Zero proposes a Project and Tasks from a loose Task, and commits only after
  you confirm. See [`todo-task-to-project-ai.md`](https://github.com/juanibiapina/zero/blob/574911e0df656ba5923198819c9ec5d061f623c6/docs/plans/todo-task-to-project-ai.md).
