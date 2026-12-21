# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Users

People replacing a conventional todo list with one place for loose Tasks,
project work, schedules, and the surrounding workflows. The product is currently
dogfooded on a Pixel 7, with the mobile app as the primary daily surface and the
web app as a companion surface.

## Product Purpose

Zero is the daily entry point for deciding what deserves attention now. Tasks
capture individual actions and say what they wait for; Projects hold outcomes and
calculate their visible status from lifecycle state and whether their open Tasks
are blocked. Success means
the user can trust Home to show current work and Projects to preserve everything
that does not need attention yet.

## Positioning

The app distinguishes manual lifecycle decisions from calculated attention:
Backlog and Done are explicit Project state, while Active, Waiting, and No next
step follow from Task blockers. Each entity is a block with
deliberate interactions; see `docs/entities/README.md`.

## Operating Context

- Home is the flat list of available Tasks.
- Browse is the rightmost tab; its Upcoming destination holds future-dated Tasks,
  and its Waiting destination lists every open Waiting condition with the Tasks
  it holds.
- Projects remains a direct tab grouped by calculated Project status.
- A Project screen is a Project workspace: identity, dominant status,
  description, "Waiting on" (the open conditions that hold its Tasks), and Tasks
  are sibling regions in that order. Blocked Tasks stay in manual order, dimmed
  with their reason.
- The app is local-first and writes optimistically through durable offline
  collections.
- Completion persists immediately and offers Undo through transient feedback.
- Mobile changes are verified on the physical Pixel 7.

## Capabilities and Constraints

- Which Tasks reach Home and how a Project calculates its status are defined in
  `docs/entities/`.
- Dates belong to Tasks. A Task can wait for a Task, a Project, or a Waiting
  condition, across Projects. Project-level dates and holds, exact times, and
  calendar triggers are out of scope.
- Projects show only their dominant current status in the Projects list;
  what their Tasks wait for stays visible inside the Project.
- There are no product notifications when Tasks are released. Release shows in
  the toast that caused it and in the row flashing once.

## Brand Commitments

The product is Zero. Its incumbent mobile identity is quiet, compact, and
native-feeling, with a blue accent, white/graphite surfaces, restrained status
copy, and direct controls. Preserve the established visual system and Android
interaction expectations rather than introducing a separate visual language for
blocked Tasks and Waiting conditions.

## Evidence on Hand

- Product vision and tracking: `docs/todo-app.md`
- Entity behavior: `docs/entities/` (start at `README.md`)
- Current Project surface:
  `src/app/(todo)/projects/[id].tsx`
- Current shared Task editor: `src/components/task-editor-sheet.tsx`
- Current transient feedback: `src/components/toaster.tsx`
- Current tokens: `global.css`
- Historical plans under [`docs/plans/`](https://github.com/juanibiapina/zero/tree/574911e0df656ba5923198819c9ec5d061f623c6/docs/plans), including Waiting affordance, Project
  status, Task completion, and Project dependency work.

## Product Principles

1. Manual lifecycle decisions outrank calculated attention state.
2. Home shows current work: dated work arrives on its day, and a blocked Task
   stays in its Project until what it waits for is done.
3. The system must distinguish conditions the user reviews from triggers the
   system can observe.
4. Completion writes immediately; transient UI never owns or delays the action.
5. Prefer one clear interaction in the user’s real workflow over a generic
   builder that exposes the storage model.

## Accessibility & Inclusion

All actions must have semantic labels, survive large Android font scales, meet
48 dp touch targets, support dark mode, and remain operable through Android Back
and screen-reader navigation. Status cannot be communicated by color alone.
