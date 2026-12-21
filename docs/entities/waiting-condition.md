# Waiting condition

## What it is

A Waiting condition is something your Tasks wait for, written in your own
words: "Breeder replies", "Tax office sends the assessment".

## Why it is its own block

Only a person can tell when it is true. The app does not check it. It keeps
the Tasks it holds off Home and keeps the reason in view until you resolve it.

## Rules

- A condition belongs to no Project. It holds the Tasks that wait for it, and
  those can be in several Projects or loose.
- A Task can wait for several conditions. Each resolves on its own.
- Resolving a condition releases the Tasks it holds, unless something else
  still blocks them. Undo blocks them again.
- The text is free prose. A condition does not point at a date or a calendar
  event.

## How it looks

The Waiting list shows every open condition with the Tasks it holds, or "Holds
nothing", and a Resolve action. It is under Browse on mobile and in the side
navigation on web. Each Project workspace also shows, under "Waiting on", the
open conditions that hold its Tasks, with the Tasks they also hold elsewhere.

## Interactions

- Task: holds the Tasks that list it as a blocker. Completing a Project Task
  offers "Waiting…" to write a new condition or reuse an open one, and to pick
  which of the Project's Tasks it holds.
- Project: none directly. A Project whose open Tasks are all blocked is
  Waiting, and its status names the conditions. Deleting a Project leaves its
  conditions.
- Medicine: none.
- Agents: list with the Tasks each holds, add, resolve, and delete. A Task
  waits for a condition through the Task's blockers.

## Left out on purpose

- Kinds of condition. Waiting for a Task or a Project is a Task blocker.
- Conditions on dates or calendar events.
- Editing or merging conditions.

## Ideas

- Zero resolves a condition when it sees the answer in email, the calendar, or
  other content it reads.
