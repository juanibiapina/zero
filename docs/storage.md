# Storage (how the todo app saves data)

How the todo app persists its entities, across both layers. Entity docs
(`docs/entities/*`) describe an entity's shape and behavior and point here for the
storage mechanics — they do not re-explain how data is saved. This file is the
source of truth for that.

There are two layers: the **server** (authoritative for synchronized accounts)
and the **client**. `TaskDO` is the only server authority for todo data. Mobile
and web open a local TinyBase workspace immediately, including when no account
is signed in. Acknowledged local writes persist offline; after first sign-in,
that guest work merges into the bound account and synchronizes with the server.
Both use the shared replica implementation with platform persistence and
lifecycle adapters.
Older installed clients can still use the code bundled into those builds, but
their REST requests reach the same `TaskDO`.

## TaskDO local-replica path

Every signed-in account uses a separate `TaskDO`, resolved by
`TASK_DO.idFromName(clerkUserId)`. Its TinyBase mergeable store persists to the
Durable Object's SQLite storage. The platform-neutral `TodoModel` in
`@zero/agent-core` operates directly on any TinyBase mergeable store. It owns
row decoding, accepted projections, todo mutations, recurrence, ordering,
cascades, conflict checks, and recovery classification and repair. The
in-process `TaskDomain` is the TaskDO adapter: it rejects erased-account writes,
saves successful typed mutations, and maps canonical conflicts and issues to
the established RPC and REST values. It also runs operation catalog entries for
the MCP server ([`mcp.md`](mcp.md)) with the same erasure and save policy. `TaskDO` retains the Durable Object
lifecycle: SQL persistence, WebSocket synchronization, socket shutdown, and
account purge/erasure protection. Mobile persists its current workspace in Expo
SQLite; web persists an account-named IndexedDB replica. Bound mobile workspaces
and web replicas synchronize through the same authenticated WebSocket. The
shared replica adapter exposes one replica with `tasks`, `projects`, and `waits`
operation groups. It
builds their TanStack collections, publishes query projections, maps
client-facing errors and recovery actions, and waits for local persistence
before reporting a transaction persisted. Current clients do not open retired todo caches or
outboxes, and upgrades leave those legacy files and browser databases untouched.
Project deletion tombstones the Project and removes its known children.
REST also edits Projects. A late offline child or
arbitrary missing-Project reference remains in the raw replica but appears as
loose work in Task REST, with the original relationship listed at
`/api/task-recoveries`. Invalid condition rows remain in the replica
and appear in the same recovery report instead of in the accepted open list.

A Task's blockers are one JSON cell on its row, `blockers`: a list of
`{ kind: "task", taskId }`, `{ kind: "project", projectId }`, and
`{ kind: "waiting", conditionId }`. One cell keeps each entry's kind and id
together; two devices that edit the same Task's blockers offline resolve by last
writer wins, like `parent`. Whether a blocker is open is derived on read, so a
missing target reads as released and Undo of a completion, a resolve, or a Done
needs no bookkeeping. A resolved entry stays in the cell. Entries this build
cannot parse are dropped on read. A Waiting condition is a `conditions` row with
`kind: "free-text"`, `text`, `createdAt`, and `resolvedAt`. Rows written
before conditions left Projects keep a `projectId` cell that is ignored, and
After rows (`kind: "project-status"`) are no longer read.
REST also handles Task dates, ordering, completion/Undo, and recurrence
with retry-safe occurrence cursors. Invalid synced recurrence stays in the raw
replica, appears in the recovery report, and blocks occurrence completion. The
Home lists recovery IDs, work text, reasons, and safe repair actions. A
real-Worker restart/fresh-WebSocket proof retains terminal,
recurring, resolved, and recoverable rows. Concurrent same-field edits use
TinyBase last-writer-wins by decision; a losing value is not retained. Direct
TinyBase sync still accepts arbitrary cells, so invalid relationships remain raw
and are excluded from accepted views until repaired. Old REST clients keep their
existing URLs, so durable queued actions also land in `TaskDO`. Account deletion
retains a marker in `TaskDO` so a stale offline replica cannot repopulate erased
data on reconnect.

## Server layer (authoritative)

- Every signed-in account stores todo entities in its per-account `TaskDO`
  TinyBase mergeable store. Todo REST routes and WebSocket synchronization use
  that same authority.
- `UserDO` owns the account's settings. Migration 0057 removed its retired
  physical todo tables after TaskDO became the sole authority.

## Client replicas

The canonical `@zero/agent-core` model owns projection, recovery, and mutation
rules. The shared replica is a TanStack adapter with one screen-facing
interface. Its three entity collections share one store, transaction model,
recovery channel, and replica-level refresh operation. A shared synchronization
lifecycle owns connection-attempt deduplication, TinyBase synchronization,
bounded reconnect backoff, refresh, and race-safe teardown. Web's shared
account-replica owner immediately hides the previous account, serializes its
teardown before opening the next account, and ignores stale opens and events.
Mobile wraps the replica with its device-workspace lifecycle. Platform adapters
own persistence, authentication, WebSocket construction, connection
eligibility, durability reporting, and platform lifecycle events.

- **Mobile:** one saved workspace descriptor selects the current Expo SQLite
  file. A fresh signed-out install creates
  `taskdo-workspace-<device-workspace-id>.sqlite` and uses it locally without a
  server connection. The first sign-in binds that same file to the Clerk
  account and enables TaskDO WebSocket synchronization; it does not copy the
  rows into a second database. Existing account-first installs keep opening
  `taskdo-fixture-<account-id>.sqlite`, preserving the historical filename.
  App foregrounding prompts reconnection; pull-to-refresh requests a TinyBase
  synchronization round or reconnects first. Each SQLite file has one active
  owner, which loads it once on open and automatically saves subsequent changes.
  Refresh keeps the live store intact; reloading disk snapshots during edits can
  overwrite changes and make TinyBase skip saves.
- **Web:** account replicas use `zero-taskdo-replica-<account-id>` in IndexedDB;
  guests use a separate `zero-taskdo-replica-guest-<uuid>` database without a
  server connection. The localStorage registry `zero.todo-workspaces.v1`
  selects the guest and records pending first-account adoptions. A browser-wide
  Web Lock serializes ownership changes. Binding takes the guest persistence
  lock before recording the account; stale guest tabs then reject writes.
  Adoption merges complete TinyBase content into the existing account store
  under its persistence lock before synchronization begins. Only a durable
  destination save retires the adoption record. Failed adoption remains
  retryable for the bound account and never becomes available to another
  account. The retired guest database remains inert.
  Bound replicas open same-origin `/api/task-sync`; Clerk authenticates the
  upgrade from the existing session cookie. No token is placed in the URL.
  Reconnect uses bounded exponential backoff and retries immediately when the
  browser comes online or the document becomes visible. Sync details also
  offer explicit Refresh.
- **Local-first:** screens render the persisted replica without waiting for the
  network. A disconnected WebSocket is ordinary offline operation. Mutations
  update the local mergeable store and retain TinyBase merge metadata, including
  terminal rows needed for Undo and recurrence.
- **Multi-tab:** an account-specific Web Lock serializes each persistence
  operation. Before saving, a tab loads persisted mergeable content into a
  temporary store and merges it into its live store; it never replaces live
  content with a stale snapshot. After saving, it notifies sibling tabs through
  an account-specific BroadcastChannel. Visible tabs also refresh every ten
  seconds as a safety net and refresh immediately when they become visible;
  hidden tabs do not poll. This preserves concurrent offline changes and merge
  metadata while allowing every tab to receive current rows promptly.
- **Durability failures:** a failed local save rejects the transaction's
  persistence acknowledgment, reports unavailable offline storage, and retains
  raw local intent. A successful local retry restores durability.
- **Fallback:** unavailable IndexedDB produces an in-memory replica and a
  durability warning. An account with no guest registry can also synchronize
  in memory when Web Locks are unavailable. Guest ownership and adoption
  require Web Locks and localStorage. Unavailable or contradictory ownership
  information produces a retry state and keeps existing databases intact.
- **Account lifecycle:** mobile owns the device workspace around the shared
  replica. Explicit sign-out first checkpoints acknowledged sync, closes the
  persistence handle, deletes the bound local database and account-only caches,
  and then creates a fresh guest workspace. If Clerk loses authentication
  unexpectedly, the descriptor stays bound and the local rows remain locked;
  signing back into that account unlocks them. A different account cannot open
  or rebind the workspace: the user can sign that account out while retaining
  the locked copy, or explicitly delete the device copy before continuing.
  Web closes one workspace before exposing another and hides stale opens and
  events. Sign-out retains the account database and opens a separate guest
  workspace. Switching accounts opens only that account's replica; guest data
  already bound to another account is excluded. Storage notifications cause
  signed-out sibling tabs to reopen the current guest after adoption.

The retired web OPFS database and IndexedDB outbox are not opened, migrated,
replayed, or deleted. They remain inert in existing browser profiles.

## Medicine and Dose storage

The same TinyBase workspace synchronizes `medicines` and `doses`. Medicine stores validated details as one serialized value and retains a deletion tombstone. Daily slots remain nested configuration. Dose keys encode Medicine, slot, and local date; confirmations store action identity, taken time, and the schedule snapshot together in one cell. Concurrent same-cell writes use the existing last-writer-wins policy. Invalid rows remain raw and appear in recovery; deleted parents suppress late offline children.

A course that runs until the pills run out stores its end inside `details` as `endsOn` plus `endsBefore`, the first dose time on that day the pills no longer cover, so the two always change together. Archiving sets a separate `archivedAt` cell, so a concurrent edit of `details` cannot undo it.

An as-needed Medicine stores `asNeeded: true` in `details` with no slots; `MedicineModel.edit` refuses to switch a Medicine between the two kinds. Its Intakes live in the `intakes` table, one row per intake keyed by a random id: `{ medicineId, takenAt, amount }`. Random keys keep two offline intakes on one day apart. `takeAsNeeded` writes the row and subtracts `amount` from `pillsLeft` in one transaction; `removeIntake` deletes the row and adds `amount` back. Deleting the Medicine deletes its Intakes, and invalid or orphaned rows appear in recovery.

Supply lives in its own Medicine cells, separate from `details`: `pillsLeft`, `leadDays`, and `refill` (the last restock amount). A dose time's pills are `amount` inside `details`, and a slot stored without it reads as 1. `MedicineModel.take` and `undo` change `pillsLeft` only when the Dose changes between untaken and taken, in the same transaction as the confirmation. A write that takes the supply from not low to low creates the restock Task in that transaction. Two devices that take different doses offline both write `pillsLeft` from the same value, and last writer wins.

A Task's parent is one typed union in code, in storage, over MCP, and over the Task REST routes. The `tasks` row stores it as one JSON `parent` cell, such as `{"kind":"project","projectId":"p1"}` or `{"kind":"medicine","medicineId":"m1","role":"restock"}`; a loose Task has none. One cell merges as a unit, so two offline moves cannot combine one device's kind with the other's id. A parent that no longer exists, or a cell that does not parse, reads as no parent.

A Task that came from a Recording stores the Recording's id in a `recordingId` cell. The Recording row is not touched, so the link from a Recording to its Tasks is computed by scanning `tasks`. A `recordingId` whose Recording is deleted or invalid reads as null and the cell stays; clients that predate the cell leave it alone, because they write only the cells they change.

The sync URL carries the store format, `/api/task-sync?schema=3` (`TASK_SYNC_SCHEMA`). The server answers any other format with 426, so an app that writes an older store format works offline on its own rows and syncs again once it updates.

Android also owns a durable native notification store, used by alarm receivers without React. Each source, such as `medicines`, installs its own schedule there. A notification Taken first settles the dose natively and writes a receipt. Import maps the receipts to Doses, applies them with replay markers in `medicineReceipts`, waits for SQLite persistence, acknowledges the receipts, and then installs a schedule whose settled dates come from the shared store. Each install keeps native settlement only for receipts not yet acknowledged, so a winning Undo controls the result and a Taken that arrives during an import stays silent until its own import. In-app Taken uses this same path. Before ordinary sign-out, the store quiesces and receipts import before the existing sync checkpoint and workspace deletion. Explicit discard or account erasure removes native state along with the local workspace. Guest binding retains the database identity and its native receipt ownership. The native store lives outside Android backup, and a workspace that turns reminders on takes over a store another workspace left behind, unless that store still holds settle receipts the other workspace has not imported.

Native delivery state and reminder enablement are device-local implementation state; Medicine and Dose remain the two product models. Product behavior lives in [`Medicine and Dose`](entities/medicine.md), and Android delivery in the [notification module](../apps/agent-mobile/modules/zero-notifications/README.md).

## Recording storage

The same TinyBase workspace synchronizes `recordings`, one row per voice note keyed by a random id: `{ startedAt, timeZone, durationMs, source, device }`. These facts are written once, when the recording is saved, and never change, so devices never conflict. One more cell, `handledAt` (an ISO time), is set and removed only by agents over MCP (`recordings_mark_handled`) so a job that works through new Recordings can skip the ones it already handled; if two writers race, the later write wins, and no device shows it. Deleting a Recording removes its row with `delRow`, which needs no tombstone row because a Recording has no children; the deletion stamp syncs like any other change. The audio is not synchronized: it stays on the phone that recorded it, as AAC in `documents/recordings/<id>.m4a`, and `device` names that phone. That phone deletes the file when it sees the row's deletion stamp, when the workspace opens and whenever a deletion arrives. A row that only disappears from memory, as a reload can make it, has no stamp and keeps its audio. Sign-out and account deletion leave the files in place.

A Recording's transcript is one JSON cell on its row, `transcript`: `{ text, verbatim, title, model, transcribedAt }`, written once by `TaskDO` and never by a client, so it never conflicts. A transcript with text always has a non-empty one-line `title`; a silent note's is `""`, and a transcript stored before titles existed reads as `""`. The phone that holds the audio posts it to `POST /api/recordings/{id}/transcript` (multipart field `audio`, at most 25 MB). The route returns a stored transcript (200) without transcribing again. Otherwise it hands the audio to the account's `TaskDO` and answers 202 at once, so the phone can sleep right after the upload; transcribing a long note takes up to 40 seconds, longer than a backgrounded phone keeps a request open or `waitUntil` runs. `TaskDO` keeps the audio in its key-value storage in 1 MiB chunks (`transcription-job:<id>`, `transcription-audio:<id>:<n>`) and transcribes it from its alarm, which may run 15 minutes. The audio may arrive before the row has synced: the queue then waits for the row on the same schedule as a failed attempt, which retries after 30 seconds, 2 minutes, 10 minutes and 1 hour. After that it gives up, and reports to PostHog unless the row never arrived. The audio is deleted once the transcript is stored, the row is deleted, or the queue gives up. While an upload is in flight the phone runs a foreground service with a "Sending voice note" notification (`modules/background-upload`), so Android does not freeze the app when the user leaves it; Android refuses to start that service from the background, and the upload then runs unprotected. The phone retries a failed upload when the app returns to the foreground or the sync reconnects, and still retries a 404 from an older server after 2, 5 and 15 seconds; after a give-up it sends the audio again the next time the app starts. The queue lives in `apps/zero-api/src/transcription/queue.ts`. Transcription sits behind three ports in `apps/zero-api/src/transcription`: `SpeechToText` (OpenAI `gpt-transcribe`, with the workspace's Project titles as keywords), `Cleanup` (OpenAI `gpt-6-luna`) and `Titler` (OpenAI `gpt-6-luna`, run on the stored text after cleanup), so any of them can be swapped for another provider by writing one adapter.

## Prompt storage

The same TinyBase workspace synchronizes `prompts`, one row per Prompt keyed by its id: `{ title, text, suggestions, createdAt, seenAt, answer }`. `PromptModel` in `@zero/agent-core` owns the rows; the MCP tools and the replica go through it. An agent writes `title`, `text` and `suggestions` (a JSON array of up to 6 strings) once, and they never change. The phone writes `seenAt` when the user first opens the Prompt, and `answer` as one JSON cell, `{ text, answeredAt }`, so the text and its time always merge together. Two phones that answer differently while offline converge by last writer wins, and the losing answer is gone; an agent that read it in between sees the answer change.

Only agents write `handled`, over MCP (`prompts_mark_handled`), as one JSON cell `{ at, answer }` that copies the answer the agent handled (`null` before any answer). A Prompt is handled while that copy equals its current `answer`, so an answer that syncs in after the mark, from any device, makes it unhandled without anyone clearing the cell, and the copy reports what changed. Comparing answers instead of times keeps this correct when a phone's clock is off. If two agents race, the later mark wins. No device shows the mark.

Deleting a Prompt removes its row with `delRow`. An answer written offline after the delete recreates only its `answer` cell; that row has no title, does not decode, and stays hidden.

`prompts_wait` runs inside `TaskDO` and listens to the Prompt's row on the same store that client sync merges into, so an answer that syncs in ends the wait at once.

The user's comments live on the same row, one cell per comment named `comment:<id>`, each a JSON value `{ quote, text, createdAt }`. One cell per comment lets comments written on two devices merge, and `delRow` takes them with the Prompt; a comment written offline after the delete leaves a row with no title, which stays hidden. `quote` is the passage the user picked, as the app showed it: the text of a tapped block or of selected words with whitespace collapsed, at most 300 characters. The model refuses new comments and removals once the Prompt has an answer.

`text` is Markdown. The phone renders it in a WebView (an Expo DOM component) with `markdown-it` and `DOMPurify`.

## Shopping item storage

The same TinyBase workspace synchronizes `shoppingItems`, one row per item keyed by a random id: `{ text, createdAt, sortKey, boughtAt }`. Each field is its own cell, so buying an item on one device and editing or moving it on another both survive the merge. `ShoppingListModel` in `@zero/agent-core` owns the rows; the replica, both clients and the MCP tools go through it.

Order uses the Task rule: a fractional `sortKey`, with rows that have none after the keyed ones, by `createdAt`. A new item takes a key after the last open item. `move(id, toIndex)` takes a position in the open list and mints the key itself, so neither the clients nor agents handle keys; when a neighbour has no key, or two items share one after a concurrent move, it rekeys the open list in its new order. Buying sets `boughtAt` and keeps the row, so Undo deletes that one cell and the item returns to its place. Items are never deleted.

## Recurring Task transitions

A recurring completion is an in-place state transition, not a completed-row
removal. Task stores versioned `recurrence` JSON and a `recurrenceDate` cursor;
`showUpDate` can differ after a one-off postpone. The canonical model calls
`@zeroapps/recurrence.advance`, updates both dates when another occurrence
exists, and sets `completedAt` only when the inclusive end is exhausted.

The canonical model plans and applies completion locally with the user's
`completedOn` date, and the complete TinyBase metadata survives restart. The
same model accepts an occurrence's prior `recurrenceDate` as `scheduledOn` for a
typed TaskDO write and advances only when it still matches the stored cursor. A
repeated or stale write returns current state without advancing again.

Recurring Undo carries the full pre-completion Task snapshot. It conditionally
restores that snapshot only while the server cursor still matches the expected
post-completion cursor. The revive path covers an exhausted series whose row was
reconciled out of the open working set; an in-place update covers an ordinary
advance whose row remained open.

## Replica durability

The current TinyBase workspace is durable local user state, not a disposable
cache. It retains complete merge metadata so offline changes can converge after
restart once it is bound. Recovery projection excludes invalid synchronized
rows from accepted views while retaining their raw intent until the user
chooses a safe repair.
