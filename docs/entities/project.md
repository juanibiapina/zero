# Project

## What it is

A Project is an outcome you want, such as "Buy a house", "Get the diploma", or
"Adopt a dog". It groups the work toward that outcome and tells you how much
attention it needs right now.

## Why it is its own block

A Project calculates its attention from its Tasks. You decide only whether it
is in play, in the backlog, or done. The app works out the rest from whether
its open Tasks are blocked.

## Rules

- Your choice outranks the calculation. Backlog and Done always win.
- A Project in play is:
  - Active when at least one of its open Tasks is not blocked.
  - Waiting when every open Task is blocked. Its status names only the reasons
    from outside the Project: Waiting conditions, other Projects, and Tasks in
    other Projects. A chain of its own Tasks is the plan, not the reason.
  - No next step when it has no open Tasks.
- Task dates never change a Project's status.
- Projects have no dates. Dates belong to Tasks.
- A Project waits for nothing as a whole. To put a whole Project aside, move it
  to the Backlog.
- Completing a Project happens at once and can be undone.

## How it looks

Each Project has one emoji icon and a title, such as 🏠 Buy a house. While you
type a title, Zero suggests icons. A status pill explains the current
attention, for example "Active · 2 to do" or "Waiting · Gas bill arrives".

The Projects list groups Projects in this order: Active, Waiting, No next step,
Backlog. Empty groups are absent. Backlog starts collapsed. Each row says
"2 to do · 1 blocked", what a Waiting Project waits for, "Add the next step",
or how many Tasks a Backlog Project holds. Every Project picker uses the same
groups, all open.

A Project opens its own workspace, in this order: title and icon, status and
lifecycle actions, description, "Waiting on", and Tasks. "Waiting on" lists the
open Waiting conditions that hold this Project's Tasks, each with Resolve and
the Tasks it also holds elsewhere. It appears only when there is one. Tasks keep
their manual order, and blocked ones are dimmed with their reason. With no open
Tasks, the workspace says "No next step yet." and offers to add one.

## Interactions

- Task: holds any number. Deleting the Project deletes its Tasks. A Task
  anywhere can wait for the Project: marking it Done releases those Tasks and
  the Tasks that wait for its Tasks, and Undo blocks them again.
- Waiting: a condition holds Tasks, not Projects. A Project is Waiting when its
  open Tasks are all blocked. Deleting the Project leaves the conditions.
- Medicine: none.
- Home: its Tasks reach Home as [Task](task.md) describes.
- Agents: list, add, edit, change state, and delete.

## Left out on purpose

- Project dates and deadlines.
- A Project that waits as a whole. It went away with After, see Removed blocks
  in the [README](README.md).
- Notifications when Tasks are released.

## Ideas

- A Project could hold agent sessions and documents, and spin off other
  Projects or People.
- Project slots that start at one to teach the game.
- Templates that create a Project from a workflow.
