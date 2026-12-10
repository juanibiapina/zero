# Task

## What it is

A Task is one line of work: "buy milk", "call the breeder", "renew passport".
It is the entry point of the app. Anything you jot down becomes a Task. A Task
can stand alone (a loose Task) or have one parent: a Project or a Medicine.

## Why it is its own block

Task is the only thing that goes in the list of work. It owns the things a list
needs: a text, an optional date, an optional repeat, a place in the manual
order, and completion. Everything else in the app either groups Tasks or
explains why they cannot happen yet.

## Rules

- A Task with an arrived date is on Home.
- A Task without a date is on Home, loose or in a Project, unless its Project
  is blocked by an open Waiting condition or an After. To do one Task of a
  blocked Project, give it today's date.
- A Task in a Backlog or Done Project stays off Home, with or without a date.
- A future date parks any Task in Upcoming. It returns to Home on its day.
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

## Interactions

- Project: a Task belongs to at most one Project. A Task with an arrived date
  makes its Project Active. A Task with a future date makes its Project Waiting
  until that day. Deleting a Project deletes its Tasks. Moving a Task into a
  Project keeps its date.
- Waiting: completing a Project Task offers "Waiting for…", to record what the
  Project now waits for. An open condition keeps the Project's Tasks without a
  date off Home.
- After: keeps the Project's Tasks without a date off Home. It never hides a
  dated Task.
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
- Home: shows the Tasks that are open and available today.
- Upcoming: shows open Tasks with a future date, grouped by day.
- Quick add: while you type a new Task, Zero suggests the Project it most likely
  belongs to. Choosing a Project or "No project" by hand ends the suggestion.
- Agents: list, add, edit, complete, reopen, set repeats, and link a Task to
  its Recording. Completing a restock Task over MCP does not add pills.

## Left out on purpose

- Priorities, subtasks, and labels. They went unused in Todoist.
- A separate inbox. See Capture under Removed blocks in the
  [README](README.md).
- A separate "take on" step.

## Ideas

- Zero proposes a Project and Tasks from a loose Task, and commits only after
  you confirm. See [`todo-task-to-project-ai.md`](https://github.com/juanibiapina/zero/blob/574911e0df656ba5923198819c9ec5d061f623c6/docs/plans/todo-task-to-project-ai.md).
