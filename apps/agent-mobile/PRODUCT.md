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
capture individual actions; Projects hold outcomes and calculate their visible
status from lifecycle state, dated work, and unresolved conditions. Success means
the user can trust Home to show current work and Projects to preserve everything
that does not need attention yet.

## Positioning

The app distinguishes manual lifecycle decisions from calculated attention:
Backlog and Done are explicit Project state, while Active, Waiting, and After
follow from Waiting conditions and After relationships. Each entity is a block with
deliberate interactions; see `docs/entities/README.md`.

## Operating Context

- Home is the flat list of available Tasks.
- Browse is the rightmost tab; its Upcoming destination holds future-dated Tasks.
- Projects remains a direct tab grouped by calculated Project status.
- A Project screen is the durable place to collect Tasks and manage what
  blocks the Project.
- A Project screen is a Project workspace: identity, dominant status,
  description, all manual Waiting conditions, After relationships, and Tasks are
  sibling regions in that order. Waiting and After are not Task-list footers.
- The app is local-first and writes optimistically through durable offline
  collections.
- Completion persists immediately and offers Undo through transient feedback.
- Mobile changes are verified on the physical Pixel 7.

## Capabilities and Constraints

- Which Tasks reach Home and how a Project calculates its status are defined in
  `docs/entities/`.
- Dates belong to Tasks. Project-to-Task dependencies, Project-level dates,
  exact times, and calendar triggers are out of scope.
- The After section is hidden when empty and collapsed by default when present.
- Projects show only their dominant current status in the Projects list;
  Waiting conditions and After relationships stay visible inside the Project.
- There are no product notifications for After resolution yet. Resolution only
  returns the Project to its correctly calculated section.

## Brand Commitments

The product is Zero. Its incumbent mobile identity is quiet, compact, and
native-feeling, with a blue accent, white/graphite surfaces, restrained status
copy, and direct controls. Preserve the established visual system and Android
interaction expectations rather than introducing a separate visual language for
Waiting and After.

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
2. Home shows current work: dated work arrives on its day, and undated work
   stays in its Project while the Project is Waiting or After.
3. The system must distinguish conditions the user reviews from triggers the
   system can observe.
4. Completion writes immediately; transient UI never owns or delays the action.
5. Prefer one clear interaction in the user’s real workflow over a generic
   builder that exposes the storage model.

## Accessibility & Inclusion

All actions must have semantic labels, survive large Android font scales, meet
48 dp touch targets, support dark mode, and remain operable through Android Back
and screen-reader navigation. Status cannot be communicated by color alone.
