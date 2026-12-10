# Project

## What it is

A Project is an outcome you want, such as "Buy a house", "Get the diploma", or
"Adopt a dog". It groups the work toward that outcome and tells you how much
attention it needs right now.

## Why it is its own block

A Project calculates its attention. You decide only whether it is in play, in
the backlog, or done. The app works out the rest from its Tasks, its Waiting
conditions, and its After relationships.

## Rules

- Your choice outranks the calculation. Backlog and Done always win.
- For a Project in play, the first match decides its status:
  1. Waiting: a Waiting condition is open.
  2. After: a Project it follows is not Done yet.
  3. Active: anything else, including an empty Project.
- Task dates never change a Project's status.
- Projects have no dates. Dates belong to Tasks.
- Completing a Project happens at once and can be undone.

## How it looks

Each Project has one emoji icon and a title, such as 🏠 Buy a house. While you
type a title, Zero suggests icons. A status pill explains the current
attention, for example "After · 🏠 Buy a house".

The Projects list groups Projects in this order: Active, Waiting, After,
Backlog. Empty groups are absent. After and Backlog start collapsed. Every
Project picker uses the same groups, all open.

A Project opens its own workspace, in this order: title and icon, status and
lifecycle actions, description, Waiting conditions, After relationships, and
Tasks. Waiting and After appear only when they have something in them.

## Interactions

- Task: holds any number. Deleting the Project deletes its Tasks.
- Waiting: owns any number. Deleting the Project deletes them.
- After: a Project can follow other Projects, and others can follow it.
  Completing it releases the Projects that follow it. Undo puts them back.
  Deleting it removes the relationship and warns which Projects can change
  group.
- Medicine: none.
- Home: its Tasks reach Home as [Task](task.md) describes.
- Agents: list, add, edit, change state, and delete.

## Left out on purpose

- Project dates and deadlines.
- Notifications when a Project it follows is Done.

## Ideas

- A Project could hold agent sessions and documents, and spin off other
  Projects or People.
- Project slots that start at one to teach the game.
- Templates that create a Project from a workflow.
