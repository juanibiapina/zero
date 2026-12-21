# MCP server (todo workspace for local agents)

`zero-api` serves a remote MCP server at `https://zero.juanibiapina.dev/mcp`. An
MCP client such as pi signs in as a Zero user, reads and changes that user's
Tasks (and what they wait for), Projects, Waiting conditions, and Shopping list items, reads their
Medicines with their Doses and Intakes and their Recordings with transcripts,
and asks them questions as Prompts, which they answer in the mobile app.
Writes land in the user's `TaskDO`, so they reach mobile and web through the
normal sync. A Task can wait for another Task, a Project, or a Waiting
condition: `tasks_add_blocker` and `tasks_remove_blocker` change that, and
`tasks_list` reports each Task's `blockers` and whether it is `blocked`.

## Connect pi

Add the server to `~/.pi/agent/mcp.json`:

```json
{
  "mcpServers": {
    "zero": {
      "url": "https://zero.juanibiapina.dev/mcp",
      "oauth": { "clientRegistration": "cimd" },
      "description": "Zero todo workspace: Tasks with their blockers, Projects, Waiting conditions, Shopping list, Medicines, Recordings, Prompts"
    }
  }
}
```

Then run `pi mcp login zero`, sign in to Zero in the browser, and check the
connection with `pi mcp list`. Tools appear as `mcp__zero__<tool>`.

For the local Worker (`pnpm run dev` in `apps/zero-api`), point a second entry
at `http://localhost:8790/mcp`. Start the Worker with
`pnpm run dev --local-upstream localhost:8790` so the advertised resource URL is
`localhost` instead of the production route host; pi rejects a mismatch.

## Authentication

The server is an OAuth protected resource backed by the agent Clerk instance's
OAuth server.

- `POST /mcp` without a valid token returns 401 with
  `WWW-Authenticate: Bearer resource_metadata=…/.well-known/oauth-protected-resource/mcp`.
  The metadata names the Clerk instance as the authorization server.
- Clerk verifies the bearer as an `oauth_token`. Its user ID keys `TaskDO`, the
  same key the web and mobile apps use.
- Clients identify with a Client ID Metadata Document (CIMD); pi's is
  `https://pi.dev/oauth/client.json`. Clerk issues refresh tokens
  (`offline_access` is always granted), so pi signs in once.
- Under `ENVIRONMENT=test` the bearer token is trusted as the user ID, matching
  the `/api/*` test bypass.

Clerk settings (Dashboard → Configure → OAuth applications → Settings), on both
the production and development instances:

| Setting | Value |
|---|---|
| Publish CIMD support | on |
| Client admission | Any compatible CIMD client |
| Publish DCR support | off |
| Require PKCE | on |
| Access token format | JWT |

Open admission lets any CIMD client start a sign-in; the user's Clerk sign-in
and consent remain the gate. Switch to "Pre-registered and previously connected
clients" to require each client to be added in the dashboard first.

The Worker verifies the token and forwards each `POST` to the user's `TaskDO`,
which builds a fresh stateless MCP server for it. Running the server there
keeps its CPU out of the Worker request, whose CPU limit is the tight one;
Durable Object CPU has its own. `GET` and
`DELETE` on `/mcp` return 405. `zero-api` owns `/mcp*` and
`/.well-known/*` through zone routes on `zero.juanibiapina.dev`, so the web app's
Worker (`zero-web`) and its SPA fallback never answer them.

## Operation catalog

Tools are generated from `todoOperations` in `@zero/agent-core/operations`
(`packages/agent-core/src/operations/`). Each operation declares its name,
description, kind (`read`, `write`, `destructive`), and zod input schema, and
runs against the TinyBase store through `TodoModel`, `MedicineModel`,
`ShoppingListModel`, and `RecordingModel`. The MCP
route has no per-tool code; adding an operation to the catalog adds a tool.

- `tasks_list` lists every Task not completed by default. With
  `view: "home"` it returns the Tasks on the user's Home for the user's today,
  using the same `homeTasks` rule as the apps.
- `runTodoOperation` validates input, mints IDs that the caller omits, and
  returns `{ ok: true, changed, value }` or `{ ok: false, error }`. Model
  conflicts such as `missing-project` or `cycle` come back by name and reach the
  client as tool errors.
- `TaskDO.runOperation` rejects writes on an erased account and saves only when
  an operation changed the store.
- `kind` sets the MCP annotations: `read` is read-only, `destructive` sets
  `destructiveHint`.
- `TaskDO` resolves the user's today from the `UserDO` timezone (UTC when
  unset). `tasks_complete` defaults `completedOn` to it.
- An operation's `run` may be async. `prompts_wait` is: it holds the call open
  until the user answers or deletes the Prompt, for at most 50 seconds, under
  pi's default 60-second tool timeout. The agent calls it again to keep
  waiting. Nothing notifies the user of a new Prompt; they see it when they
  open the app.
- `prompts_mark_handled` sets or clears a Prompt's handled mark, so an agent
  that works through answers skips the ones it already acted on;
  `prompts_list` with `handled: false` lists the rest. The mark holds only for
  the answer it was set on: when the answer changes, the Prompt reads as not
  handled, with `changedAfterHandling` naming the answer that was handled.
- The Prompt tools return the user's `comments` next to the `answer`.

### Left out on purpose

- **Task reorder** needs fractional sort keys that only list UIs produce.
  `shopping_move` avoids this: it takes a position in the list and the model
  mints the key.
- **Undo** carries UI snapshots taken before a change.
- **Recovery repair** is a user decision on Home; `recoveries_list` reports the
  rows.
- **Medicine writes** (create, edit, delete). Android sets medicine alarms only
  when the app's JavaScript sees a change: on a sync while the app is open, on
  foreground, or after an in-app edit. A write while the app is in the
  background or closed leaves the old alarms in place, and a dose time that
  passes before the app opens is skipped. Writes return once a server push can
  wake the app.
- **Supply writes** (count, restock). A Task reports its `parent`: null, a
  Project (`{ kind: "project", projectId }`), or a Medicine
  (`{ kind: "medicine", medicineId, role }`). Agents can set only a Project
  parent, and completing a restock Task over MCP completes it without adding
  pills.
- **Intakes** of as-needed Medicines change the pill count, so they stay a
  user action in the app, like supply writes.
- **Dose confirmation** belongs to the Android receipt flow
  (see [`storage.md`](storage.md), Medicine and Dose storage).
- **Project icon suggestion** is a UI helper.
- **Recording deletion** also deletes the audio on the phone that holds it.
  Agents read Recordings: `recordings_list` gives each transcript's title and text,
  `recordings_get` adds the verbatim words, and both list the Tasks that refer
  to the Recording. Agents link a Task to its Recording with `recordingId` on
  `tasks_create` or `tasks_update`. The one Recording write is
  `recordings_mark_handled`, which sets or clears `handledAt`;
  `recordings_list` with `handled: false` lists the ones not handled yet.
- **Transcription** is requested by the phone that holds the audio; a
  Recording without a transcript reads as `pending`.
